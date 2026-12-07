import assert from 'node:assert/strict';
import { execFile, fork } from 'node:child_process';
import { createHash, randomBytes, randomUUID, sign } from 'node:crypto';
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { requestProofBytes } from '@geops/api-contracts';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';
import { createPool } from '../src/db/pool.ts';
import { assessSoakCoverage } from './spec06-w6-soak-coverage.mjs';

const exec = promisify(execFile);
const captureSeconds = 60;
const syncSeconds = 300;
const workerBudget = { scanLimit: 100, jobLimit: 1 };
const revision = process.env.GEOPS_W6_R3_REVISION || undefined;
const w7Run = process.env.GEOPS_W7_A_R1_RUN || undefined;
const r5Run = w7Run ?? (process.env.GEOPS_W6_R5_RUN || undefined);
const r5Gate = Boolean(r5Run && process.env.GEOPS_W6_R5_GATE === '1');
const r4Run = r5Run ?? (process.env.GEOPS_W6_R4_RUN || undefined);
assert.ok(!r4Run || /^[a-z0-9-]{1,64}$/.test(r4Run));
assert.ok(
  revision === undefined ||
    [
      'baseline',
      'candidate',
      'candidate-admission',
      'candidate-smoke',
      'candidate-soak',
      'candidate-scale',
    ].includes(revision),
);
const directory = w7Run
  ? 'output/spec06-w7-a-r1'
  : r5Run
  ? 'output/spec06-w6-r5'
  : r4Run
    ? 'output/spec06-w6-r4'
    : revision
      ? 'output/spec06-w6-r3'
      : 'output/spec06-w6-r2';
const script = (name) => fileURLToPath(new URL(name, import.meta.url));

function child(file, role) {
  const processHandle = fork(script(file), [], {
    execArgv: ['--import', 'tsx'],
    env: { ...process.env, GEOPS_W6_R2_ROLE: role },
  });
  const closed = new Promise((resolve) =>
    processHandle.once('close', (code) => resolve(code ?? 1)),
  );
  const inbox = new Map();
  const waiters = new Map();
  processHandle.on('message', (message) => {
    const waiter = waiters.get(message.type);
    if (waiter) waiter(message.value);
    else inbox.set(message.type, message.value);
  });
  async function receive(type) {
    if (inbox.has(type)) {
      const value = inbox.get(type);
      inbox.delete(type);
      return value;
    }
    const timer = new AbortController();
    try {
      return await Promise.race([
        new Promise((resolve) => waiters.set(type, resolve)),
        closed.then((code) => {
          throw new Error(`${role} exited: ${code}`);
        }),
        sleep(90_000, null, { signal: timer.signal }).then(() => {
          throw new Error(`${role} did not respond to ${type}`);
        }),
      ]);
    } finally {
      timer.abort();
      waiters.delete(type);
    }
  }
  async function send(type) {
    await new Promise((resolve, reject) => {
      processHandle.send({ type }, (error) => (error ? reject(error) : resolve()));
    });
  }
  return {
    ready: () => receive('ready'),
    async sample() {
      await send('sample');
      return receive('sample');
    },
    async close() {
      if (processHandle.connected) await send('stop').catch(() => {});
      const timer = new AbortController();
      try {
        return await Promise.race([
          closed,
          sleep(30_000, null, { signal: timer.signal }).then(() => {
            processHandle.kill();
            return closed;
          }),
        ]);
      } finally {
        timer.abort();
      }
    },
  };
}

function usage(pool) {
  return {
    cpu: process.cpuUsage(),
    rss_mib: process.memoryUsage().rss / 1048576,
    pool_waiting: pool.waitingCount,
    pool_connections: pool.totalCount,
    pool_active: pool.totalCount - pool.idleCount,
  };
}

export function kindOf(error) {
  if (error.message === 'timeout exceeded when trying to connect') return 'pool_acquire_timeout';
  if (error.message === 'Connection terminated due to connection timeout')
    return 'pool_connection_timeout';
  if (error.message === 'Query read timeout') return 'query_read_timeout';
  if (error.code === '57014' && error.message === 'canceling statement due to statement timeout') {
    return 'postgres_statement_timeout';
  }
  if (typeof error.code === 'string' && /^[a-zA-Z0-9_]{1,64}$/.test(error.code)) return error.code;
  if (
    error.message.startsWith('Connection terminated') ||
    error.message === 'Client has encountered a connection error and is not queryable'
  ) {
    return 'connection_lost';
  }
  return 'unclassified';
}

export async function serveCapacity(app, pool, persistence, ingestPool) {
  const errors = [];
  if (revision || r4Run) {
    app.addHook('onError', (request, _reply, error, done) => {
      const kind = kindOf(error);
      // Retain correlation and application frames, never query text, arguments or driver messages.
      errors.push({
        route: request.routeOptions.url,
        kind,
        ...(r4Run
          ? {
              id: request.id,
              cause: error.cause instanceof Error ? kindOf(error.cause) : undefined,
              frames: error.stack
                ?.split('\n')
                .slice(1, 8)
                .map((line) =>
                  line.trim().replaceAll(process.cwd(), '<lab>').replaceAll('\\', '/'),
                ),
            }
          : {}),
      });
      done();
    });
  }
  const origin = await app.listen({ host: '127.0.0.1', port: 0 });
  await new Promise((resolve) => {
    process.on('disconnect', resolve);
    process.on('message', ({ type }) => {
      if (type === 'stop') resolve();
      if (type === 'sample')
        process.send({
          type,
          value: {
            ...usage(pool),
            ...(ingestPool ? { ingest_pool: usage(ingestPool) } : {}),
            requests: persistence.splice(0),
            errors: errors.splice(0),
          },
        });
    });
    process.send({ type: 'ready', value: origin });
  });
  if (process.connected) process.disconnect();
}

async function serveWorker() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
  assert.equal(process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION, 'lab');
  assert.equal(url.hostname, '127.0.0.1');
  assert.match(url.pathname, /^\/geops_verify_[0-9]+$/);
  const pool = createPool(url.toString(), { max: 2, query_timeout: 15_000 });
  const worker = new CommercialExtraWorker(pool, undefined, 60);
  const ticks = [];
  const stop = new AbortController();
  process.on('disconnect', () => stop.abort());
  process.on('message', ({ type }) => {
    if (type === 'stop') stop.abort();
    if (type === 'sample')
      process.send({ type, value: { ...usage(pool), ticks: ticks.splice(0) } });
  });
  process.send({ type: 'ready' });
  try {
    while (!stop.signal.aborted) {
      const at = new Date().toISOString();
      try {
        ticks.push({ at, ...(await worker.tick(workerBudget)) });
      } catch (error) {
        // Match the lab worker CLI's transient connection recovery policy.
        if (
          !/^(08[0-9A-Z]{3}|57P0[123]|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE)$/.test(
            error.code ?? '',
          ) &&
          !/^(Connection terminated|Query read timeout|timeout exceeded when trying to connect|Client has encountered a connection error)/i.test(
            error.message,
          )
        )
          throw error;
        ticks.push({ at, transient_database_error: error.code ?? 'query_timeout' });
      }
      await sleep(5000, null, { signal: stop.signal });
    }
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
  } finally {
    await pool.end();
    if (process.connected) process.disconnect();
  }
}

function percentiles(values) {
  const sample = values.filter(Number.isFinite).sort((a, b) => a - b);
  const rank = (p) => sample[Math.ceil(sample.length * p) - 1] ?? null;
  return {
    n: sample.length,
    p50: rank(0.5),
    p95: sample.length >= 20 ? rank(0.95) : null,
    p99: sample.length >= 100 ? rank(0.99) : null,
    max: sample.at(-1) ?? null,
  };
}

export function positions(row, start, first, count, moving = false) {
  return Array.from({ length: count }, (_, index) => {
    const seconds = first + index * captureSeconds;
    const offset = seconds * 1000;
    return {
      event_id: randomUUID(),
      client_session_id: row.client_session,
      assignment_version: 1,
      captured_at: new Date(start.getTime() + offset).toISOString(),
      latitude: 19,
      longitude: -114.999 + (moving ? ((seconds - 3600) / captureSeconds) * 0.0007 : 0),
      accuracy_m: 5,
      boot_id: row.boot,
      capture_anchor_id: row.anchor,
      anchor_elapsed_realtime_ms: 0,
      elapsed_realtime_ms: offset,
    };
  });
}

export function encode(row, events, version) {
  assert.ok(events.length <= 100);
  const ids = events.map((event) => event.event_id);
  // Java UUID.nameUUIDFromBytes, used by both mobile mixed transports.
  const bytes = createHash('md5')
    .update(`${version === 3 ? 'OFFLINE' : 'MIXED'}:${ids.join(',')}`)
    .digest();
  bytes[6] = (bytes[6] & 15) | 48;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  const batchId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const body = JSON.stringify({
    schema_version: version,
    batch_id: batchId,
    device_id: row.device,
    installation_id: row.installation,
    client_session_id: row.client_session,
    events: events.map((payload) => ({ kind: 'POSITION', payload })),
  });
  assert.ok(Buffer.byteLength(body) <= 256 * 1024);
  return { body, batchId, ids };
}

const sha = (value) => createHash('sha256').update(value).digest('base64url');
export async function post(origin, row, packet, version) {
  const path = `/v${version}/device/gps/batches`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('base64url');
  const proof = requestProofBytes({
    method: 'POST',
    absolutePath: path,
    bodySha256: sha(packet.body),
    tokenSha256: sha(row.token),
    timestamp,
    nonce,
    keyId: row.key,
  });
  const headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${row.token}`,
    'x-geops-key-id': row.key,
    'x-geops-timestamp': timestamp,
    'x-geops-nonce': nonce,
    'x-geops-signature': sign('sha256', proof, row.privateKey).toString('base64url'),
  };
  const at = performance.now();
  try {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers,
      body: packet.body,
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.text();
    const ack = JSON.parse(body);
    return {
      status: response.status,
      ack_ms: performance.now() - at,
      ack,
      response_bytes: Buffer.byteLength(body),
      retryAfter: response.headers.get('retry-after'),
    };
  } catch (error) {
    return {
      status: error.name === 'TimeoutError' ? 'timeout' : 'transport_error',
      ack_ms: performance.now() - at,
    };
  }
}

export function assertAck(response, packet, original, repeated = []) {
  const { ack } = response;
  assert.equal(
    response.status,
    200,
    `GPS ${response.status} ${ack?.error?.code ?? ack?.code ?? ''}`,
  );
  assert.equal(ack.batch_id, packet.batchId);
  assert.equal(ack.processing, 'complete');
  assert.ok(Number.isFinite(Date.parse(ack.persisted_at)));
  assert.equal(ack.session_mappings.length, 0);
  assert.deepEqual(
    [...ack.accepted_event_ids, ...ack.duplicate_event_ids].sort(),
    [...packet.ids].sort(),
  );
  assert.deepEqual([...ack.duplicate_event_ids].sort(), [...repeated].sort());
  assert.equal(ack.accepted_event_ids.length, packet.ids.length - repeated.length);
  if (original) assert.deepEqual(ack, original);
  return ack;
}

async function mapRead(origin, cookie, row, start, end, plans, firstPoll) {
  const items = [];
  const query = new URLSearchParams({ from: start.toISOString(), to: end.toISOString() });
  const headers = { cookie, 'x-geops-access-reason': 'Synthetic W6-R2 capacity' };
  async function read(endpoint, pathname) {
    const began = performance.now();
    try {
      const response = await fetch(origin + pathname, {
        headers,
        signal: AbortSignal.timeout(35_000),
      });
      const raw = await response.text();
      items.push({
        endpoint,
        ms: performance.now() - began,
        status: response.status,
        bytes: Buffer.byteLength(raw),
      });
      const parsed = JSON.parse(raw);
      if (r4Run && !response.ok) {
        items.at(-1).id = response.headers.get('x-request-id');
        items.at(-1).code = parsed.error?.code;
        items.at(-1).retry_after = response.headers.get('retry-after');
      }
      return response.ok ? parsed : null;
    } catch (error) {
      items.push({
        endpoint,
        ms: performance.now() - began,
        status: error.name === 'TimeoutError' ? 'timeout' : 'transport_error',
      });
      return null;
    }
  }
  async function catalog() {
    let cursor;
    let count = 0;
    for (let page = 0; page < Math.ceil(plans.sites / 500) + 1; page++) {
      const query = new URLSearchParams({ limit: '500' });
      if (cursor) query.set('cursor', cursor);
      const result = await read('catalog', `/v1/admin/catalog-map/sites?${query}`);
      if (!result) return;
      count += result.items.length;
      cursor = result.next_cursor;
      if (!cursor) break;
    }
    assert.equal(count, plans.sites, 'Full catalog read by supervisor');
  }
  const week = new Date(start.getTime() - 6 * 86400_000).toISOString().slice(0, 10);
  await Promise.all([
    read('preview', `/v1/admin/devices/${row.device}/locations/preview?${query}`),
    read('commercial', `/v1/admin/commercial-extra-visits?device_id=${row.device}&${query}`),
    read(
      'compliance',
      `/v1/admin/compliance?from=${week}&to=${start.toISOString().slice(0, 10)}&limit=100`,
    ),
    ...(firstPoll ? [catalog()] : []),
    ...(r5Gate && firstPoll
      ? [
          read('client_capabilities', '/v1/admin/client-capabilities'),
          read('gps_capabilities', '/v1/admin/gps-capabilities'),
          read('devices', '/v1/admin/gps-devices'),
          read('original', `/v1/admin/devices/${row.device}/locations?${query}&limit=25`),
        ]
      : []),
  ]);
  return items;
}

function regularOffers(rows, plan, virtualStart) {
  const interval = plan.sync_s ?? syncSeconds;
  return rows.flatMap((row, index) => {
    const offset = plan.jitter_s
      ? createHash('sha256').update(row.device).digest().readUInt32BE() % plan.jitter_s
      : plan.mode === 'distributed'
        ? Math.floor((index * interval) / rows.length)
        : 0;
    const defersFix = index % 5 === 0 && offset + interval < plan.seconds;
    return Array.from({ length: Math.ceil(plan.seconds / interval) }, (_, cycle) => {
      const due = cycle * interval + offset;
      const first = virtualStart + due - interval;
      const late = virtualStart + offset - interval + 2 * captureSeconds;
      const captures = Array.from(
        { length: interval / captureSeconds },
        (_, i) => first + i * captureSeconds,
      ).filter((capture) => !(cycle === 0 && defersFix && capture === late));
      if (cycle === 1 && index % 5 === 0) captures.unshift(late);
      return {
        row,
        due,
        captures,
        reconnect: false,
        replay: cycle === 0 && index === 0,
        overlap: cycle === 1 && index === 0,
      };
    }).filter((entry) => entry.due < plan.seconds);
  });
}

export async function reconcile(database, offered, acknowledged, devices, { hasCommercialScan = true, onlyOffered = false } = {}) {
  const ids = devices.map((row) => row.device);
  const stored = (
    await database.query(
      `SELECT event_id,device_id,captured_at,time_evidence,${hasCommercialScan ? 'commercial_scan_at IS NOT NULL' : 'false'} AS scanned
       ${r5Run ? ',ST_X(geom::geometry) AS longitude,ST_Y(geom::geometry) AS latitude,accuracy_m' : ''}
       FROM position_event WHERE device_id=ANY($1::uuid[])${onlyOffered ? ' AND event_id=ANY($2::uuid[])' : ''}`,
      onlyOffered ? [ids, offered.map((event) => event.event_id)] : [ids],
    )
  ).rows;
  const offeredById = new Map(offered.map((event) => [event.event_id, event]));
  assert.equal(offeredById.size, offered.length);
  const acknowledgedIds = new Set(acknowledged.map((event) => event.event_id));
  assert.equal(acknowledgedIds.size, acknowledged.length);
  let durableWithoutAck = 0;
  for (const row of stored) {
    const event = offeredById.get(row.event_id);
    assert.equal(row.device_id, event?.device, 'same device and event identity');
    assert.equal(row.captured_at.toISOString(), event.captured_at, 'capture time unchanged');
    if (r5Run) {
      assert.equal(row.longitude, event.longitude, 'longitude unchanged');
      assert.equal(row.latitude, event.latitude, 'latitude unchanged');
      assert.equal(Number(row.accuracy_m), event.accuracy_m, 'accuracy unchanged');
    }
    assert.equal(
      row.time_evidence,
      event.version === 3 ? 'DEVICE_CLOCK_OFFLINE_V2' : 'SERVER_ANCHORED_V1',
    );
    offeredById.delete(row.event_id);
    if (!acknowledgedIds.delete(row.event_id)) durableWithoutAck++;
  }
  assert.equal(acknowledgedIds.size, 0, 'all acknowledged positions are durable');
  return {
    persisted: stored.length,
    unscanned: stored.filter((row) => !row.scanned).length,
    durableWithoutAck,
    unpersistedOffered: offeredById.size,
  };
}

export async function checkDurableReceipts(database, acknowledgements) {
  const { rows } = await database.query(
    `SELECT device_id,batch_id,persisted_at,accepted_event_ids,duplicate_event_ids,session_mappings
     FROM gps_mixed_batch_receipt WHERE batch_id=ANY($1::uuid[])`,
    [[...acknowledgements.keys()]],
  );
  assert.equal(
    rows.length,
    acknowledgements.size,
    'one durable receipt for every acknowledged batch',
  );
  for (const row of rows) {
    const { device, ack } = acknowledgements.get(row.batch_id);
    assert.equal(row.device_id, device);
    assert.equal(row.persisted_at.toISOString(), ack.persisted_at);
    assert.deepEqual(row.accepted_event_ids, ack.accepted_event_ids);
    assert.deepEqual(row.duplicate_event_ids, ack.duplicate_event_ids);
    assert.deepEqual(row.session_mappings, ack.session_mappings);
  }
  return rows.length;
}

async function replayLostReceipts({ database, devices, origin, start }) {
  const acknowledged = [];
  const packets = [0, 1, 2].flatMap((cycle) =>
    devices.map((row) => {
      const events = positions(row, start, 2700 + cycle * syncSeconds, 5);
      return {
        row,
        packet: encode(row, events, 3),
        events: events.map((event) => ({ ...event, device: row.device, version: 3 })),
      };
    }),
  );
  assert.equal(packets.length, 75);
  const offered = packets.flatMap(({ events }) => events);
  const durable = async ({ row, packet }) => {
    const { rows } = await database.query(
      `SELECT accepted_event_ids,duplicate_event_ids,session_mappings,persisted_at
       FROM gps_mixed_batch_receipt WHERE device_id=$1 AND batch_id=$2`,
      [row.device, packet.batchId],
    );
    assert.ok(rows.length <= 1);
    return rows[0];
  };
  const sendAndCheck = async (entry, previous) => {
    const ack = assertAck(await post(origin, entry.row, entry.packet, 3), entry.packet);
    const receipt = await durable(entry);
    assert.ok(receipt);
    assert.deepEqual(ack.accepted_event_ids, receipt.accepted_event_ids);
    assert.deepEqual(ack.duplicate_event_ids, receipt.duplicate_event_ids);
    assert.deepEqual(ack.session_mappings, receipt.session_mappings);
    assert.equal(ack.persisted_at, receipt.persisted_at.toISOString());
    if (previous) assert.deepEqual(receipt, previous);
    acknowledged.push(...entry.events);
  };
  for (let index = 0; index < 71; index += 5) {
    await Promise.all(
      packets.slice(index, Math.min(index + 5, 71)).map((entry) => sendAndCheck(entry)),
    );
  }

  // The gateway consumes a successful upstream response, then closes the client socket.
  // A separate pair of packets fails at the gateway before reaching the API.
  let inbound = 0;
  let gatewayError;
  const gateway = createServer(async (request, reply) => {
    const forward = inbound++ < 2;
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      if (forward) {
        const headers = { ...request.headers };
        delete headers.host;
        delete headers.connection;
        const upstream = await fetch(origin + request.url, {
          method: 'POST',
          headers,
          body: Buffer.concat(chunks),
          signal: AbortSignal.timeout(15_000),
        });
        assert.equal(upstream.status, 200);
        await upstream.arrayBuffer();
        reply.destroy();
      } else {
        reply.writeHead(503, { 'content-type': 'application/json' }).end('{}');
      }
    } catch (error) {
      gatewayError = error;
      reply.destroy();
    }
  });
  await new Promise((resolve, reject) => {
    gateway.once('error', reject);
    gateway.listen(0, '127.0.0.1', resolve);
  });
  const pending = packets.slice(71);
  try {
    for (const [index, entry] of pending.entries()) {
      const result = await post(
        `http://127.0.0.1:${gateway.address().port}`,
        entry.row,
        entry.packet,
        3,
      );
      if (gatewayError) throw gatewayError;
      assert.equal(result.status, index < 2 ? 'transport_error' : 503);
    }
  } finally {
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
  assert.equal(inbound, 4);
  const before = await reconcile(database, offered, acknowledged, devices);
  assert.deepEqual(
    [acknowledged.length, before.persisted, before.durableWithoutAck, before.unpersistedOffered],
    [355, 365, 10, 10],
  );
  const receipts = await Promise.all(pending.map(durable));
  assert.deepEqual(receipts.map(Boolean), [true, true, false, false]);
  const started = performance.now();
  for (const [index, entry] of pending.entries()) await sendAndCheck(entry, receipts[index]);
  const after = await reconcile(database, offered, acknowledged, devices);
  assert.deepEqual(
    [acknowledged.length, after.persisted, after.durableWithoutAck, after.unpersistedOffered],
    [375, 375, 0, 0],
  );
  return {
    scenario: 'replay-lost-receipts',
    before: { acknowledged: 355, ...before },
    after: { acknowledged: 375, ...after },
    recovered_via_same_receipt: 10,
    recovered_via_first_commit: 10,
    receipt_and_position_identity_checked: true,
    duplicate_rows: 0,
    retry_ms: performance.now() - started,
  };
}

export async function runR4VisualTraffic({ database, devices, start, directories }) {
  const { ready, stop, report } = directories;
  const origin = 'http://127.0.0.1:3500';
  const deadline = Date.now() + 900_000;
  const offers = [];
  const acknowledged = [];
  const acknowledgements = new Map();
  const results = [];
  let fixtureCheckpointMs;
  if (r5Run && process.env.GEOPS_W6_R5_VISUAL_SETTLED === '1') {
    const before = performance.now();
    await database.query('CHECKPOINT');
    fixtureCheckpointMs = performance.now() - before;
  }
  const base = Date.now() + (r5Run ? 8000 : 20000);
  await writeFile(ready, new Date(base).toISOString());
  for (let cycle = 0; Date.now() < deadline; cycle++) {
    const due = base + cycle * syncSeconds * 1000;
    while (Date.now() < due) {
      if (
        await access(stop).then(
          () => true,
          () => false,
        )
      )
        break;
      await sleep(Math.min(250, Math.max(0, due - Date.now())));
    }
    if (
      await access(stop).then(
        () => true,
        () => false,
      )
    )
      break;
    await Promise.all(
      devices.map(async (row) => {
        const events = positions(row, start, 3300 + cycle * syncSeconds, 5);
        const packet = encode(row, events, 3);
        const items = events.map((event) => ({ ...event, device: row.device, version: 3 }));
        offers.push(...items);
        const started = new Date().toISOString();
        for (let index = 0; index < 3; index++) {
          const response = await post(origin, row, packet, 3);
          results.push({
            started,
            finished: new Date().toISOString(),
            status: response.status,
            ms: response.ack_ms,
          });
          if (response.status === 200) {
            const ack = assertAck(response, packet);
            if (r5Run) acknowledgements.set(packet.batchId, { device: row.device, ack });
            acknowledged.push(...items);
            return;
          }
          await sleep(2000 * 2 ** index);
        }
      }),
    );
  }
  const state = await reconcile(database, offers, acknowledged, devices);
  const receipts = r5Run ? await checkDurableReceipts(database, acknowledgements) : undefined;
  await writeFile(
    report,
    JSON.stringify(
      {
        devices: devices.length,
        cadence_s: syncSeconds,
        capture_s: captureSeconds,
        fixture_checkpoint_ms: fixtureCheckpointMs,
        offered: offers.length,
        acknowledged: acknowledged.length,
        durable_receipts: receipts,
        ...state,
        results,
      },
      null,
      2,
    ),
  );
}

async function commercialState(database, devices) {
  return (
    await database.query(
      `SELECT a.id AS agent, j.state, j.attempts,
      EXISTS(SELECT 1 FROM commercial_extra_visit_current c
        JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id
        WHERE c.agent_id=a.id AND e.status='COMPLETED' AND e.credited_s>=600) AS verified
     FROM agent a LEFT JOIN commercial_extra_visit_job j ON j.agent_id=a.id
     WHERE a.id=ANY($1::uuid[])`,
      [devices.map((row) => row.agent)],
    )
  ).rows;
}

async function runPhase(context, plan) {
  const { database, start, end, trackSources, api, origin, cookie, sampleDatabase } = context;
  const rows = context.devices.slice(0, plan.count);
  const offers = plan.outage
    ? context.devices.slice(0, Math.max(25, plan.count + 3)).map((row, i) => ({
        row,
        due: 3 + (i < plan.count ? 0 : i * 0.12),
        reconnect: i < plan.count,
        replay: i === 0,
        captures: Array.from(
          { length: i < plan.count ? plan.outage : 5 },
          (_, slot) => 3600 - ((i < plan.count ? plan.outage : 5) - slot) * captureSeconds,
        ),
      }))
    : regularOffers(rows, plan, 3600);
  const worker = plan.active ? child('spec06-w6-r2-capacity.mjs', 'worker') : null;
  try {
    await worker?.ready();
  } catch (error) {
    await worker?.close();
    throw error;
  }
  const resources = [];
  const apiRequests = [];
  const apiErrors = [];
  const workerTicks = [];
  const requestSamples = [];
  const previousEvent = new Map();
  const offeredEvents = [];
  const expected = [];
  const acknowledgements = new Map();
  const pending = [];
  let recovery;
  const maps = [];
  const attempts = [];
  const faults = [];
  const stop = new AbortController();
  const dbSize = async () =>
    (await database.query('SELECT pg_database_size(current_database())::float AS bytes')).rows[0]
      .bytes;
  const initialDatabaseBytes = revision || r4Run ? await dbSize() : null;
  const at = performance.now();
  const wall = Date.now();
  const phaseStart = new Date(wall).toISOString();
  let nextCheckpoint = 0;
  const sample = async () => {
    const [db, apiSample, workerSample, docker] = await Promise.all([
      sampleDatabase(),
      api.sample(),
      worker?.sample().catch((error) => {
        faults.push(error.message);
        return null;
      }),
      samplePostgis(),
    ]);
    apiRequests.push(...apiSample.requests);
    apiErrors.push(...apiSample.errors);
    if (workerSample) workerTicks.push(...workerSample.ticks);
    const { requests: _requests, errors: _errors, ...apiUsage } = apiSample;
    const { ticks: _ticks, ...workerUsage } = workerSample ?? {};
    resources.push({
      seconds: (performance.now() - at) / 1000,
      api: apiUsage,
      postgres: docker,
      worker: workerSample ? workerUsage : null,
      database_connections: db.connections,
      ...(r4Run
        ? {
            active_connections: db.active_connections,
            oldest_transaction_s: db.oldest_transaction_s,
            oldest_active_query_s: db.oldest_active_query_s,
            oldest_lock_wait_s: db.oldest_lock_wait_s,
            waiting_on_lock: db.waiting_on_lock,
            postgres_counters: db.counters,
          }
        : {}),
      active_pg_waits: db.active_pg_waits,
      queue: db.queue,
    });
    const seconds = resources.at(-1).seconds;
    if (r4Run && plan.scenario === 'stability' && seconds >= nextCheckpoint) {
      nextCheckpoint += 300;
      const path = `${directory}/${r4Run}-progress.json`;
      await writeFile(
        `${path}.tmp`,
        JSON.stringify(
          {
            started_at: phaseStart,
            observed_seconds: seconds,
            planned_seconds: plan.seconds,
            offered: offeredEvents.length,
            acknowledged: expected.length,
            ...(r5Run ? { ack_p95_ms: percentiles(requestSamples.map((row) => row.ack_ms)).p95 } : {}),
            http_failures: attempts.filter((attempt) => attempt.status !== 200).length,
            map_failures: maps.filter((entry) => entry.status !== 200).length,
          },
          null,
          2,
        ),
      );
      await rename(`${path}.tmp`, path);
    }
  };
  let samplePromise;
  const drainLimit =
    plan.scenario === 'audit' ? 30 : plan.count === 100 ? 720 : plan.count === 50 ? 330 : 240;
  let drainSeconds = 0;
  let drained = false;
  let commercial = [];
  const measuredUntil = plan.seconds * 1000;
  async function sendWithRetry(row, packet, version, deliberateReplay = false) {
    let result;
    for (let retry = 0; retry < 6; retry++) {
      result = await post(origin, row, packet, version);
      attempts.push({
        version,
        first: retry === 0,
        status: result.status,
        ack_ms: result.ack_ms,
        deliberate_replay: deliberateReplay,
        body_bytes: Buffer.byteLength(packet.body),
        response_bytes: result.response_bytes ?? 0,
      });
      if (result.status === 200 || retry === 5) break;
      if (!(typeof result.status === 'string' || result.status === 429 || result.status >= 500))
        break;
      const retryAfter = Number(result.retryAfter);
      const backoff =
        result.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(3600, retryAfter) * 1000
          : 2000 * 2 ** (retry + Number(deliberateReplay));
      await sleep(backoff);
    }
    return result;
  }

  async function sendOffer(offer) {
    const due = at + offer.due * 1000;
    await sleep(Math.max(0, due - performance.now()));
    const version = plan.scenario === 'smoke' && offer.row.i % 2 !== 0 ? 2 : 3;
    const moving = revision === 'candidate-scale' && offer.row.i % 2 === 1;
    const events = offer.captures.flatMap((capture) =>
      positions(offer.row, start, capture, 1, moving),
    );
    const identities = events.map((event) => ({ ...event, device: offer.row.device, version }));
    offeredEvents.push(...identities);
    const priorEvent = offer.overlap ? previousEvent.get(offer.row.device) : null;
    const repeated = priorEvent ? [priorEvent.event_id] : [];
    const packet = encode(offer.row, priorEvent ? [priorEvent, ...events] : events, version);
    const schedulerQueueMs = Math.max(0, performance.now() - due);
    const result = await sendWithRetry(offer.row, packet, version);
    let ack;
    try {
      ack = assertAck(result, packet, null, repeated);
    } catch (error) {
      if (
        r4Run &&
        plan.scenario !== 'audit' &&
        (typeof result.status === 'string' || result.status === 429 || result.status >= 500)
      ) {
        pending.push({ offer, packet, repeated, version, identities, due, schedulerQueueMs });
      }
      throw error;
    }
    previousEvent.set(offer.row.device, events.at(-1));
    if (r5Run) acknowledgements.set(packet.batchId, { device: offer.row.device, ack });
    expected.push(...identities);
    const firstAck = performance.now();
    const sample = {
      batch: packet.batchId,
      version,
      positions: events.length,
      repeated_events: repeated.length,
      reconnect: offer.reconnect,
      generator_queue_ms: schedulerQueueMs,
      ack_ms: result.ack_ms,
      offered_to_complete_ms: firstAck - due,
      completed_at_s: (firstAck - at) / 1000,
      replay_verified: offer.replay ? false : null,
    };
    requestSamples.push(sample);
    if (offer.replay) {
      // Keep the committed receipt and retry the same events after a lost ACK.
      await sleep(2000);
      const replay = await sendWithRetry(offer.row, packet, version, true);
      assertAck(replay, packet, ack);
      const finalAck = performance.now();
      sample.replay_verified = true;
      sample.offered_to_complete_ms = finalAck - due;
      sample.completed_at_s = (finalAck - at) / 1000;
    }
  }
  async function readMaps() {
    for (let poll = 0; poll * 60 < plan.seconds; poll++) {
      await sleep(Math.max(0, at + poll * 60_000 - performance.now()));
      const results = await Promise.all(
        Array.from({ length: plan.supervisors }, (_, index) =>
          mapRead(
            origin,
            Array.isArray(cookie) ? cookie[index % cookie.length] : cookie,
            index === 0 ? trackSources[0] : rows[index],
            start,
            end,
            plan,
            poll === 0,
          ),
        ),
      );
      maps.push(...results.flat());
    }
  }
  try {
    samplePromise = (async () => {
      while (!stop.signal.aborted) {
        await sample();
        await sleep(15_000, null, { signal: stop.signal });
      }
    })().catch((error) => {
      if (error.name !== 'AbortError') faults.push(error.message);
    });
    const outcomes = await Promise.allSettled([...offers.map(sendOffer), readMaps()]);
    for (const outcome of outcomes)
      if (outcome.status === 'rejected') faults.push(outcome.reason.message);
    await sleep(Math.max(0, at + measuredUntil - performance.now()));
    if (pending.length) {
      const before = await reconcile(database, offeredEvents, expected, context.devices);
      const recoveredAt = performance.now();
      const acknowledgedBefore = expected.length;
      for (let index = 0; index < pending.length; index += 3) {
        await Promise.all(
          pending.slice(index, index + 3).map(async (item) => {
            const result = await sendWithRetry(item.offer.row, item.packet, item.version);
            try {
              const ack = assertAck(result, item.packet, null, item.repeated);
              if (r5Run)
                acknowledgements.set(item.packet.batchId, { device: item.offer.row.device, ack });
              expected.push(...item.identities);
              const completed = performance.now();
              requestSamples.push({
                batch: item.packet.batchId,
                version: item.version,
                positions: item.identities.length,
                repeated_events: item.repeated.length,
                reconnect: item.offer.reconnect,
                generator_queue_ms: item.schedulerQueueMs,
                ack_ms: result.ack_ms,
                offered_to_complete_ms: completed - item.due,
                completed_at_s: (completed - at) / 1000,
                replay_verified: item.offer.replay ? false : null,
                post_window_recovery: true,
              });
            } catch (error) {
              faults.push(error.message);
            }
          }),
        );
      }
      recovery = {
        before,
        positions: expected.length - acknowledgedBefore,
        elapsed_ms: performance.now() - recoveredAt,
      };
    }
    if (plan.active && offeredEvents.length > 0) {
      const drainStart = performance.now();
      const affected = context.devices.slice(
        0,
        plan.outage ? Math.max(25, plan.count + 3) : plan.count,
      );
      do {
        commercial = await commercialState(database, affected);
        const counts = await reconcile(database, offeredEvents, expected, context.devices).catch(
          (error) => {
            faults.push(error.message);
            return null;
          },
        );
        if (!counts) break;
        drained = counts.unscanned === 0 && commercial.every((row) => row.state === 'DONE');
        if (!drained) await sleep(5000);
      } while (!drained && performance.now() - drainStart < drainLimit * 1000);
      drainSeconds = (performance.now() - drainStart) / 1000;
    }
  } finally {
    stop.abort();
    try {
      await samplePromise;
      await sample();
    } finally {
      const exit = await worker?.close();
      if (exit != null && exit !== 0) faults.push(`worker_exit_${exit}`);
    }
  }
  let reconciled;
  let durableReceipts;
  try {
    reconciled = await reconcile(database, offeredEvents, expected, context.devices);
    if (r5Run) durableReceipts = await checkDurableReceipts(database, acknowledgements);
  } catch (error) {
    faults.push(error.message);
    reconciled = undefined;
  }
  const initial = resources[0];
  const last = resources.at(-1);
  const elapsed = last.seconds - initial.seconds;
  const coverage =
    plan.scenario === 'stability'
      ? assessSoakCoverage(
          plan.seconds,
          last.seconds,
          resources.map((sample) => ({ elapsed_s: sample.seconds })),
        )
      : undefined;
  const cores = (key) => {
    const first = initial[key]?.cpu;
    const end = last[key]?.cpu;
    return first && end && elapsed > 0
      ? (end.user + end.system - first.user - first.system) / (elapsed * 1e6)
      : null;
  };
  const nominal = requestSamples.filter((entry) => !entry.reconnect);
  const recovered = requestSamples.filter((entry) => entry.reconnect);
  const byEndpoint = Object.fromEntries(
    ['catalog', 'preview', 'commercial', 'compliance'].map((endpoint) => [
      endpoint,
      percentiles(maps.filter((entry) => entry.endpoint === endpoint).map((entry) => entry.ms)),
    ]),
  );
  return {
    ...plan,
    movement: revision === 'candidate-scale' ? 'stationary and moving' : 'stationary',
    phase_started_utc: phaseStart,
    ...(coverage ? { continuous_observation: coverage } : {}),
    wall_monotonic_delta_s: Math.abs(Date.now() - wall - (performance.now() - at)) / 1000,
    largest_resource_gap_s: Math.max(
      initial.seconds,
      ...resources.slice(1).map((entry, index) => entry.seconds - resources[index].seconds),
    ),
    offered_batches: offers.length,
    offered_positions: offers.reduce((total, offer) => total + offer.captures.length, 0),
    accepted: expected.length,
    ...(r5Run ? { durable_receipts: durableReceipts } : {}),
    persisted: reconciled?.persisted,
    durable_without_ack: reconciled?.durableWithoutAck,
    unpersisted_offered: reconciled?.unpersistedOffered,
    persist_backlog: reconciled?.unscanned,
    errors: [
      ...faults,
      ...workerTicks
        .filter((tick) => tick.transient_database_error)
        .map((tick) => `worker_${tick.transient_database_error}`),
      ...attempts.filter((entry) => entry.status !== 200).map((entry) => `gps_${entry.status}`),
      ...maps
        .filter((entry) => entry.status !== 200)
        .map((entry) => `${entry.endpoint}_${entry.status}`),
    ],
    delivery_integrity: Boolean(
      reconciled &&
        expected.length === offers.reduce((total, offer) => total + offer.captures.length, 0),
    ),
    effective_retries: attempts.filter((entry) => !entry.first && !entry.deliberate_replay).length,
    replay_retries: attempts.filter((entry) => !entry.first && entry.deliberate_replay).length,
    intentional_receipt_replays: requestSamples.filter((entry) => entry.replay_verified).length,
    duplicates_reported_on_repacked_batch: requestSamples.reduce(
      (total, entry) => total + entry.repeated_events,
      0,
    ),
    during_window_positions_per_s:
      requestSamples
        .filter((entry) => entry.completed_at_s <= plan.seconds)
        .reduce((total, entry) => total + entry.positions, 0) / plan.seconds,
    requests_per_s: offers.length / plan.seconds,
    ack_ms: percentiles(requestSamples.map((entry) => entry.ack_ms)),
    ...(r4Run
      ? {
          all_attempts_ms: percentiles(attempts.map((entry) => entry.ack_ms)),
          first_attempt_ms: percentiles(
            attempts.filter((entry) => entry.first).map((entry) => entry.ack_ms),
          ),
          failed_attempt_ms: percentiles(
            attempts.filter((entry) => entry.status !== 200).map((entry) => entry.ack_ms),
          ),
          undelivered_batches: offers.length - requestSamples.length,
          ...(recovery ? { post_window_recovery: recovery } : {}),
        }
      : {}),
    reconnect_ack_ms: plan.outage
      ? percentiles(requestSamples.filter((entry) => entry.reconnect).map((entry) => entry.ack_ms))
      : null,
    control_ack_ms: percentiles(nominal.map((entry) => entry.ack_ms)),
    generator_queue_ms: percentiles(requestSamples.map((entry) => entry.generator_queue_ms)),
    offered_to_complete_ms: percentiles(
      requestSamples.map((entry) => entry.offered_to_complete_ms),
    ),
    api_ms: percentiles(apiRequests.map((entry) => entry.api_ms)),
    pool_ms: percentiles(apiRequests.map((entry) => entry.pg_pool_ms)),
    sql_ms: percentiles(apiRequests.map((entry) => entry.sql_ms)),
    commit_ms: percentiles(apiRequests.map((entry) => entry.commit_ms)),
    cartography_ms: byEndpoint,
    api_cpu_cores: cores('api'),
    worker_cpu_cores: cores('worker'),
    recovery_s:
      plan.outage &&
      recovered.length === plan.count &&
      recovered.every((entry) => entry.replay_verified !== false)
        ? Math.max(...recovered.map((entry) => entry.offered_to_complete_ms)) / 1000
        : null,
    outage_expected_positions: plan.outage ? plan.count * plan.outage : null,
    outage_positions_committed: plan.outage
      ? recovered.reduce((total, entry) => total + entry.positions, 0)
      : null,
    control_position_count: plan.outage
      ? nominal.reduce((total, entry) => total + entry.positions, 0)
      : null,
    drained,
    drain_s: drainSeconds,
    commercial,
    workerTicks,
    resources,
    requestSamples,
    apiRequests,
    apiErrors,
    database_bytes_growth: revision || r4Run ? (await dbSize()) - initialDatabaseBytes : null,
    attempts,
    maps,
  };
}

async function samplePostgis() {
  const container = process.env.GEOPS_W6_R2_CONTAINER;
  assert.match(container ?? '', /^geops-spec06-w6-load-[0-9]+$/);
  try {
    const { stdout } = await exec(
      'docker',
      ['stats', '--no-stream', '--format', '{{json .}}', container],
      { timeout: 12_000 },
    );
    const sample = JSON.parse(stdout);
    return { cpu: sample.CPUPerc, memory: sample.MemUsage, io: sample.BlockIO };
  } catch (error) {
    return { sampled: false, code: String(error.code ?? 'sample_error') };
  }
}

function plansFor(mode, selection) {
  const nominalSeconds = process.env.GEOPS_W1_SAMPLE_SECONDS === undefined
    ? 900
    : Number(process.env.GEOPS_W1_SAMPLE_SECONDS);
  assert.ok(Number.isInteger(nominalSeconds) && nominalSeconds >= 300 && nominalSeconds <= 900,
    'W1 nominal sample must retain at least one 300 s transmission cycle');
  const all = [];
  for (const order of [
    ['distributed', false],
    ['distributed', true],
    ['synchronized', true],
    ['synchronized', false],
  ]) {
    all.push({
      scenario: 'nominal',
      count: 25,
      supervisors: 3,
      sites: 650,
      seconds: nominalSeconds,
      mode: order[0],
      active: order[1],
    });
  }
  for (const [scenario, count, sites] of [
    ['growth', 50, 2000],
    ['stress', 100, 5000],
  ])
    for (const mode of ['distributed', 'synchronized'])
      all.push({ scenario, count, sites, supervisors: 5, seconds: 600, mode, active: true });
  const reconnections = [5, 10, 25].flatMap((count) =>
    (r4Run ? [5, 15, 30, 60] : [5, 15, 30]).map((outage) => ({
      scenario: 'reconnection',
      mode: 'synchronized',
      active: true,
      seconds: 20,
      count,
      outage,
      supervisors: 3,
      sites: 650,
    })),
  );
  if (mode === 'smoke') return [{ ...reconnections[0], scenario: 'smoke', outage: 15, seconds: 9 }];
  if (r5Run && mode === 'recheck' && selection === 'r5-screen') {
    return all
      .filter((plan) => plan.count === 25 && plan.mode === 'synchronized' && !plan.active)
      .map((plan) => ({ ...plan, scenario: 'audit', seconds: 24 }));
  }
  if (r5Run && mode === 'recheck' && selection === 'r5-nominal') {
    return all.filter((plan) => plan.scenario === 'nominal' && !plan.active);
  }
  if (r4Run && mode === 'recheck' && selection === 'r4-audit') {
    return all
      .filter((plan) => plan.count === 25 && plan.mode === 'synchronized')
      .map((plan) => ({
        ...plan,
        scenario: 'audit',
        seconds: 24,
      }));
  }
  if (mode === 'continuous') {
    if (r5Run) {
      const synchronized = all.find((entry) => entry.mode === 'synchronized' && !entry.active);
      return [
        { ...synchronized, scenario: 'audit', seconds: 24 },
        { ...synchronized, scenario: 'stability', seconds: 7200 },
      ];
    }
    const distributed = all.find((entry) => entry.mode === 'distributed' && entry.active);
    return [{ ...distributed, scenario: 'stability', seconds: 7200 }];
  }
  if (mode === 'nominal') return all.filter((entry) => entry.scenario === 'nominal');
  if (mode === 'growth-stress') return all.filter((entry) => entry.scenario !== 'nominal');
  if (mode === 'reconnection') return reconnections;
  if (mode === 'recheck') {
    const keys = selection.split(',');
    const scaledRecon = [50, 100].map((count) => ({
      ...reconnections[2],
      count,
      supervisors: 5,
      sites: count === 50 ? 2000 : 5000,
    }));
    const inactiveScale = all
      .filter((phase) => phase.scenario !== 'nominal')
      .map((phase) => ({ ...phase, active: false }));
    const inactiveRecon = [...reconnections, ...scaledRecon].map((phase) => ({
      ...phase,
      active: false,
    }));
    const jitter = [0, 30, 60, 120].map((jitter_s) => ({
      scenario: 'jitter',
      mode: 'synchronized',
      active: true,
      seconds: 150,
      sync_s: 600,
      jitter_s,
      count: 25,
      supervisors: 3,
      sites: 650,
    }));
    const phases = new Map(
      [...reconnections, ...scaledRecon, ...inactiveRecon, ...all, ...inactiveScale, ...jitter].map(
        (phase) => {
          if (phase.outage)
            return [
              `reconnection-${phase.count}-${phase.outage}${phase.active ? '' : '-off'}`,
              phase,
            ];
          if (phase.jitter_s !== undefined) return [`jitter-25-${phase.jitter_s}`, phase];
          return [
            `${phase.scenario}-${phase.count}-${phase.mode}-${phase.active ? 'on' : 'off'}`,
            phase,
          ];
        },
      ),
    );
    assert.ok(
      keys.every((key) => phases.has(key)),
      'Use exact capacity case names',
    );
    assert.equal(new Set(keys).size, keys.length, 'Capacity case selection has duplicates');
    if (r4Run) return keys.map((key) => phases.get(key));
    return [...phases]
      .filter(([key]) => keys.includes(key))
      .map(([, phase]) => phase)
      .sort((left, right) => left.sites - right.sites);
  }
  assert.ok(mode === 'all' || mode === 'remaining');
  return [
    ...all.filter(
      (entry) => entry.scenario === 'nominal' && (mode === 'all' || entry.mode === 'synchronized'),
    ),
    ...reconnections,
    ...all.filter((entry) => entry.scenario !== 'nominal'),
  ];
}

export async function runCapacity(context) {
  const mode = process.env.GEOPS_W6_R2_PLAN ?? 'all';
  const selection = process.env.GEOPS_W6_R2_CASES ?? '';
  const r4Receipts =
    r4Run &&
    mode === 'recheck' &&
    ['r4-receipts', 'r4-qualification', 'r5-qualification'].includes(selection);
  const plans =
    selection === 'r4-receipts' && r4Receipts
      ? []
      : plansFor(
          mode,
          selection === 'r5-qualification' && r5Run
            ? 'r5-screen'
            : selection === 'r4-qualification' && r4Receipts
              ? 'r4-audit'
              : selection,
        );
  const api = child('spec06-w6-gps-load.mjs', 'api');
  const data = {
    mode,
    ...(revision ? { revision } : {}),
    ...(r4Run ? { run: r4Run } : {}),
    ...(r5Run ? { restore_gate: r5Gate } : {}),
    capture_s: captureSeconds,
    sync_s: syncSeconds,
    worker: { ...workerBudget, debounce_s: 60, tick_s: 5 },
    transport:
      'Signed v3 API (v2 fallback in smoke), synthetic captures, 300 s regular cadence. Tagged jitter phases offer one burst of 600 s batches.',
    started_utc: new Date().toISOString(),
    phases: [],
    complete: false,
  };
  await mkdir(directory, { recursive: true });
  const path = `${directory}/${r4Run ?? revision ?? mode}.json`;
  async function save() {
    await writeFile(`${path}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
    await rename(`${path}.tmp`, path);
  }
  try {
    const origin = await api.ready();
    if (r4Receipts) {
      const devices = await context.createCohort(0, 25);
      data.phases.push(await replayLostReceipts({ ...context, devices, origin }));
      await save();
      console.log('W6-R4 replay: 355 observed ACK → 375 confirmed durable positions');
    }
    const cookies = [];
    const separateSessions = r5Gate || (r4Run && !r4Receipts && !r4Run.startsWith('audit-'));
    const supervisorSessions = separateSessions
      ? Math.max(1, ...plans.map((plan) => plan.supervisors))
      : 1;
    for (let index = 0; index < supervisorSessions; index++) {
      const login = await fetch(`${origin}/v1/admin/auth/sessions`, {
        method: 'POST',
        headers: { origin: 'https://geops.example.invalid', 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'owner@example.invalid',
          password: 'synthetic-password-12345678',
        }),
      });
      assert.equal(login.status, 200);
      cookies.push(login.headers.get('set-cookie').split(';')[0]);
    }
    const cookie = cookies.length > 1 ? cookies : cookies[0];
    if (r4Run) data.supervisor_sessions = cookies.length;
    const initialSites = (
      await context.database.query(
        `SELECT count(*)::int AS n FROM client_site s JOIN client c ON c.id=s.client_id
       WHERE s.tenant_id='synthetic' AND s.state='ACTIVE' AND c.state='ACTIVE'`,
      )
    ).rows[0].n;
    await context.seedTrack();
    if (r5Run) {
      const {
        rows: [durability],
      } = await context.database.query(
        `SELECT current_setting('fsync') AS fsync,
                current_setting('synchronous_commit') AS synchronous_commit,
                current_setting('full_page_writes') AS full_page_writes,
                current_setting('wal_sync_method') AS wal_sync_method`,
      );
      for (const key of ['fsync', 'synchronous_commit', 'full_page_writes'])
        assert.equal(durability[key], 'on');
      data.durability = durability;
    }
    let sites = initialSites;
    for (const [cohort, plan] of plans.entries()) {
      // Reset only ephemeral queue fixtures after recording their last state.
      // Each phase has distinct devices; its GPS and evaluation history stays intact.
      await context.database.query('DELETE FROM commercial_extra_visit_job');
      const devices = await context.createCohort(
        cohort + Number(Boolean(r4Receipts)),
        plan.outage ? Math.max(25, plan.count + 3) : plan.count,
      );
      if (sites !== plan.sites) {
        assert.ok(sites < plan.sites, 'Catalog grows monotonically within each run');
        await context.seedCatalog(plan.sites - initialSites);
        sites = plan.sites;
      }
      if (r5Run && (selection === 'r5-nominal' || plan.scenario === 'stability')) {
        // Finish the synthetic fixture's disk writes before starting the timed workload.
        const before = performance.now();
        await context.database.query('CHECKPOINT');
        plan.fixture_checkpoint_ms = performance.now() - before;
      }
      console.log(
        `W6-R2 ${plan.scenario} ${plan.count} ${plan.mode} worker=${plan.active} started`,
      );
      const phase = await runPhase({ ...context, devices, api, origin, cookie }, plan);
      data.phases.push(phase);
      await save();
      console.log(
        `W6-R2 ${plan.scenario} ${plan.count}: ${phase.accepted}/${phase.offered_positions}, p95 ${phase.ack_ms.p95?.toFixed(1) ?? 'n/a'} ms, errors=${phase.errors.length}, drain=${phase.drained}`,
      );
    }
    data.complete = true;
  } catch (error) {
    data.failure = error.message;
    throw error;
  } finally {
    await api.close();
    data.finished_utc = new Date().toISOString();
    await save();
  }
}

if (process.env.GEOPS_W6_R2_ROLE === 'worker') await serveWorker();

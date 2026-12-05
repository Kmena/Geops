// GPS load against the real PoP, GPS router, service and database. Only synthetic loopback.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { requestProofBytes } from '@geops/api-contracts';
import { createApp } from '../src/app.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { ClientCatalogService } from '../src/client-catalog.ts';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';
import { DeviceSessionService } from '../src/device-identity/session.ts';
import { GpsEventService } from '../src/gps-event-service.ts';
import { GpsPolicyService } from '../src/gps-policy-service.ts';
import { assessSoakCoverage } from './spec06-w6-soak-coverage.mjs';

const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.equal(process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION, 'lab');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.match(url.pathname, /^\/geops_verify_[0-9]+$/);
const rounds = Number(process.env.GEOPS_W6_PAIR_ROUNDS ?? '2');
const soakSeconds = Number(process.env.GEOPS_W6_SOAK_SECONDS ?? '0');
const tuned = process.env.GEOPS_W6_TUNED === '1';
const workerBudget =
  tuned || soakSeconds > 0 ? { scanLimit: 100, jobLimit: 1 } : { scanLimit: 500, jobLimit: 10 };
const targets = (process.env.GEOPS_W6_TARGETS ?? '1,10,25,50,100').split(',').map(Number);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10);
assert.ok(Number.isInteger(soakSeconds) && soakSeconds >= 0 && soakSeconds <= 14400);
assert.ok(targets.length > 0 && targets.every((count) => [1, 10, 25, 50, 100].includes(count)));
const options = (application_name, max) => ({
  connectionString: url.toString(),
  application_name,
  max,
});
const pool = new pg.Pool(options('w6-api', 12));
const queuePool = new pg.Pool(options('w6-worker', 2));
const observer = new pg.Pool(options('w6-observer', 1));
const connectionErrors = [];
for (const connection of [pool, queuePool, observer]) {
  connection.on('error', (error) => {
    connectionErrors.push({
      at: new Date().toISOString(),
      code: typeof error.code === 'string' ? error.code : 'connection_lost',
    });
  });
}
const hash = (value) => createHash('sha256').update(value).digest();
const origin = 'https://geops.example.invalid';
const base = Date.now() - 3 * 3600_000;
const start = new Date(base);
const end = new Date(base + 11 * 3600_000);
const date = start.toISOString().slice(0, 10);
const positionPath = '/v1/device/locations/batches';
const evidence = 'output/spec06-w6';
const tests = [];
const mixed = [];
const series = [];
const soakTelemetry = [];
let soakElapsedSeconds = 0;
let soakFinished = false;
const apiContext = new AsyncLocalStorage();
const measuredQuery = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const meter = apiContext.getStore();
  const stamp = performance.now();
  const result = measuredQuery.apply(this, args);
  if (!meter || typeof result?.then !== 'function') return result;
  return result.finally(() => {
    meter.statements++;
    meter.sql_ms += performance.now() - stamp;
  });
};
const summary = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: sorted[Math.ceil(sorted.length * 0.5) - 1] ?? null,
    p95: sorted.length >= 20 ? sorted[Math.ceil(sorted.length * 0.95) - 1] : null,
    max: sorted.at(-1) ?? null,
  };
};
const policy = new GpsPolicyService(pool);
const persistence = [];
class MeasuredGps extends GpsEventService {
  async ingestPositions(principal, batch, requestId) {
    const meter = { batch: batch.batch_id, statements: 0, sql_ms: 0 };
    const begun = performance.now();
    return apiContext.run(meter, async () => {
      try {
        return await super.ingestPositions(principal, batch, requestId);
      } finally {
        persistence.push({ ...meter, persist_ms: performance.now() - begun });
      }
    });
  }
}
const auth = new AdminAuthService(pool, {
  sessionKey: Buffer.alloc(32, 51),
  csrfKey: Buffer.alloc(32, 52),
  allowedOrigins: [origin],
});
const app = createApp({
  readinessProbe: async () => true,
  logLevel: 'silent',
  adminAuth: auth,
  gpsPolicies: policy,
  gpsEvents: new MeasuredGps(pool, policy, Buffer.alloc(32, 53)),
  deviceSessions: new DeviceSessionService(pool),
  clientCatalog: new ClientCatalogService(pool),
  commercialExtraVisits: new CommercialExtraVisitService(pool),
  secureCookie: false,
});
let server;
let owner;
let deviceRows = [];
let supervisorCookie;
const supervisors = [];
let cumulativeEvents = 0;
const resourceSamples = async () => {
  const db = (
    await observer.query(`SELECT count(*)::int AS connections,
    count(*) FILTER(WHERE wait_event_type='Lock')::int AS waiting_on_lock,
    coalesce(max(extract(epoch FROM now()-query_start)) FILTER(WHERE wait_event_type='Lock'),0)::float AS oldest_lock_wait_s
    FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`)
  ).rows[0];
  const queue = (
    await observer.query(`SELECT state,count(*)::int AS jobs,
    coalesce(max(extract(epoch FROM now()-last_queued_at)),0)::float AS oldest_s
    FROM commercial_extra_visit_job GROUP BY state ORDER BY state`)
  ).rows;
  return { rss_mib: process.memoryUsage().rss / 1048576, ...db, queue };
};
async function fixtures() {
  owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const dateFrom = new Date(base - 86400_000),
    dateTo = new Date(base + 86400_000);
  const policyId = randomUUID();
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      "INSERT INTO gps_policy(id,name,state,current_revision,draft_config,created_by) VALUES($1,'Synthetic W6 GPS','ACTIVE',1,'{}',$2)",
      [policyId, owner],
    );
    await db.query(
      `INSERT INTO gps_policy_revision(policy_id,revision,days_iso,start_local,end_local,time_zone,capture_interval_s,sync_interval_s,heartbeat_missing_after_s,valid_from,valid_until,created_by,reason)
      VALUES($1,1,ARRAY[1,2,3,4,5,6,7],'00:00','23:59','UTC',60,300,900,$2,$3,$4,'Synthetic W6 GPS load')`,
      [policyId, dateFrom, dateTo, owner],
    );
    deviceRows = Array.from({ length: 100 }, (_, i) => {
      const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
      const token = randomBytes(32).toString('base64url');
      return {
        i,
        device: randomUUID(),
        agent: randomUUID(),
        binding: randomUUID(),
        installation: randomUUID(),
        key: randomUUID(),
        token,
        token_hash: hash(token).toString('hex'),
        privateKey: pair.privateKey,
        spki: spki.toString('hex'),
        fingerprint: hash(spki).toString('hex'),
        schedule: randomUUID(),
        session: randomUUID(),
        client_session: randomUUID(),
        boot: randomUUID(),
        anchor: randomUUID(),
        start_event: randomUUID(),
        eventOffset: 0,
      };
    });
    await db.query(
      `CREATE TEMP TABLE w6_devices ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset($1::jsonb)
      AS d(i int,device uuid,agent uuid,binding uuid,installation uuid,key uuid,token_hash text,spki text,
      fingerprint text,schedule uuid,session uuid,client_session uuid,boot uuid,anchor uuid,start_event uuid)`,
      [JSON.stringify(deviceRows.map(({ privateKey, token, ...row }) => row))],
    );
    await db.query(
      "INSERT INTO geops_device(id,status,display_label) SELECT device,'ACTIVE','W6 synthetic '||i FROM w6_devices",
    );
    await db.query(
      "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) SELECT device,'synthetic',$1,'GEOPS_ENROLLMENT' FROM w6_devices",
      [owner],
    );
    await db.query(
      "INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) SELECT agent,'synthetic','W6LOAD'||i,'Synthetic W6 '||i,$1,$1 FROM w6_devices",
      [owner],
    );
    await db.query(
      "INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) SELECT binding,device,'fake','synthetic','w6-'||i,'ACTIVE' FROM w6_devices",
    );
    await db.query(
      "INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status) SELECT key,device,decode(spki,'hex'),decode(fingerprint,'hex'),'ACTIVE' FROM w6_devices",
    );
    await db.query(
      "INSERT INTO device_session(id,geops_device_id,key_id,token_hash,issued_at,expires_at) SELECT gen_random_uuid(),device,key,decode(token_hash,'hex'),now()-interval '1 minute',now()+interval '6 hours' FROM w6_devices",
    );
    await db.query(
      "INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) SELECT installation,device,$1,binding,'synthetic' FROM w6_devices",
      [dateFrom],
    );
    await db.query(
      `INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id)
      SELECT anchor,device,installation,1,$1,$2,binding,'synthetic' FROM w6_devices`,
      [start, end],
    );
    await db.query(
      `INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,local_date,start_at,end_at,state)
      SELECT schedule,device,$1,1,1,$2,$3,$4,'SCHEDULED' FROM w6_devices`,
      [policyId, date, start, end],
    );
    await db.query(
      `INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
      SELECT session,device,installation,client_session,schedule,1,$1,start_event,'OPEN','DEVICE_REPORTED','synthetic',binding,boot,anchor FROM w6_devices`,
      [start],
    );
    await db.query(
      `INSERT INTO gps_session_event(device_id,event_id,installation_id,client_session_id,session_id,type,occurred_at,assignment_version,capture_anchor_id,
      boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,payload_digest,tenant_id,mdm_binding_id,scheduled_session_id,time_evidence)
      SELECT device,start_event,installation,client_session,session,'STARTED',$1,1,anchor,boot,0,0,
      decode(repeat('aa',32),'hex'),'synthetic',binding,schedule,'SERVER_ANCHORED_V1' FROM w6_devices`,
      [start],
    );
    await db.query(
      `INSERT INTO agent_device_link(id,tenant_id,agent_id,device_id,valid_from,state,created_by,create_reason)
      SELECT gen_random_uuid(),'synthetic',agent,device,$2,'ACTIVE',$1,'Synthetic W6 load link' FROM w6_devices`,
      [owner, dateFrom],
    );
    await db.query(
      `INSERT INTO commercial_workday_window(id,tenant_id,agent_id,local_date,time_zone,starts_at,ends_at,reason,created_by)
      SELECT gen_random_uuid(),'synthetic',agent,$1,'UTC',$2,$3,'Synthetic W6 load workday',$4 FROM w6_devices`,
      [date, start, end, owner],
    );
    await db.query(
      'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
    );
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function send(row, events) {
  const batch = randomUUID();
  const payload = JSON.stringify({
    schema_version: 1,
    batch_id: batch,
    device_id: row.device,
    installation_id: row.installation,
    events,
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('base64url');
  const proof = requestProofBytes({
    method: 'POST',
    absolutePath: positionPath,
    bodySha256: hash(payload).toString('base64url'),
    tokenSha256: hash(row.token).toString('base64url'),
    timestamp,
    nonce,
    keyId: row.key,
  });
  const stamp = performance.now();
  const response = await fetch(server + positionPath, {
    method: 'POST',
    body: payload,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${row.token}`,
      'x-geops-key-id': row.key,
      'x-geops-timestamp': timestamp,
      'x-geops-nonce': nonce,
      'x-geops-signature': sign('sha256', proof, row.privateKey).toString('base64url'),
    },
    signal: AbortSignal.timeout(120000),
  });
  const ack = await response.json();
  const ackMs = performance.now() - stamp;
  assert.equal(response.status, 200, `GPS response ${response.status} ${ack.code ?? ''}`);
  assert.equal(ack.batch_id, batch);
  assert.equal(ack.processing, 'complete');
  assert.ok(Number.isFinite(Date.parse(ack.persisted_at)));
  assert.deepEqual(
    [...ack.accepted_event_ids, ...ack.duplicate_event_ids].sort(),
    events.map((event) => event.event_id).sort(),
  );
  return { ackMs, ack };
}

async function supervisor(row, cookie) {
  const from = start.toISOString(),
    to = new Date(start.getTime() + 4 * 3600_000).toISOString();
  const query = new URLSearchParams({ from, to });
  const routes = [
    `/v1/admin/devices/${row.device}/locations/preview?${query}`,
    '/v1/admin/catalog-map/sites?limit=100',
    `/v1/admin/commercial-extra-visits?device_id=${row.device}&${query}`,
  ];
  return Promise.all(
    routes.map(async (path) => {
      const at = performance.now();
      const res = await fetch(server + path, {
        headers: { cookie, 'x-geops-access-reason': 'Synthetic W6 mixed load' },
        signal: AbortSignal.timeout(120000),
      });
      const raw = await res.text();
      assert.equal(res.status, 200, `mixed load ${res.status}: ${path.split('?')[0]}`);
      return {
        endpoint: path.split('?')[0].replace(row.device, ':device'),
        ms: performance.now() - at,
        bytes: Buffer.byteLength(raw),
      };
    }),
  );
}

async function load(
  count,
  active,
  { supervisorCount = 0, debounce = 1, externalWorker = false } = {},
) {
  const devices = deviceRows.slice(0, count);
  const ids = devices.map((row) => row.device);
  await pool.query(
    "DELETE FROM gps_event_request_quota WHERE device_id=ANY($1::uuid[]) AND kind='POSITION'",
    [ids],
  );
  const prior = Number(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM position_event WHERE device_id=ANY($1::uuid[])',
        [ids],
      )
    ).rows[0].n,
  );
  const resource = [];
  const ticks = [];
  const cpuBefore = process.cpuUsage();
  const worker = new CommercialExtraWorker(queuePool, undefined, debounce);
  let running = true;
  const begun = performance.now();
  const background = async () => {
    while (running) {
      if (active && !externalWorker) {
        const tickAt = performance.now();
        ticks.push({
          ...(await worker.tick(workerBudget)),
          duration_ms: performance.now() - tickAt,
        });
      }
      resource.push(await resourceSamples());
      await sleep(1000);
    }
  };
  const backgroundResult = background().then(
    () => null,
    (error) => error,
  );
  const requests = [];
  const ackIds = [];
  const duplicates = [];
  const delay = [];
  const positions = devices.map((row) =>
    Array.from({ length: 11 }, (_, index) => {
      // The prolonged synthetic stream adds a minute of capture history per
      // 65-second cycle. Short load pairs deliberately drain a larger backlog.
      const captureStepMs = externalWorker ? 5_000 : 60_000;
      const millis = 1000 + (row.eventOffset + index) * captureStepMs;
      return {
        event_id: randomUUID(),
        client_session_id: row.client_session,
        assignment_version: 1,
        captured_at: new Date(start.getTime() + millis).toISOString(),
        latitude: 15.2,
        longitude: -90.1,
        accuracy_m: 5,
        boot_id: row.boot,
        capture_anchor_id: row.anchor,
        anchor_elapsed_realtime_ms: 0,
        elapsed_realtime_ms: millis,
      };
    }),
  );
  const commercial = [];
  let elapsed = 0;
  try {
    const groups = [
      [0, 1, 2, 3],
      [5, 6, 7, 8],
      [9, 10, 4],
      [0, 4],
    ];
    for (const [round, group] of groups.entries()) {
      const due = begun + [0, 1000, 3000, 4000][round];
      await sleep(Math.max(0, due - performance.now()));
      const wave = await Promise.allSettled([
        ...devices.map(async (row, index) => {
          const events = group.map((offset) => positions[index][offset]);
          const { ackMs, ack } = await send(row, events);
          requests.push(ackMs);
          assert.equal(ack.accepted_event_ids.length, round === 3 ? 0 : events.length);
          assert.equal(ack.duplicate_event_ids.length, round === 3 ? events.length : 0);
          ackIds.push(...ack.accepted_event_ids);
          duplicates.push(...ack.duplicate_event_ids);
          delay.push(
            ...events.map((event) => Date.parse(ack.persisted_at) - Date.parse(event.captured_at)),
          );
        }),
        ...Array.from({ length: supervisorCount }, async (_, i) => {
          commercial.push(
            ...(await supervisor(supervisors[i] ?? devices[i % devices.length], supervisorCookie)),
          );
        }),
      ]);
      const errors = wave.filter((result) => result.status === 'rejected');
      if (errors.length)
        throw new AggregateError(
          errors.map((item) => item.reason),
          `GPS wave failed: ${errors.length}`,
        );
    }
    elapsed = performance.now() - begun;
  } finally {
    running = false;
    await backgroundResult;
  }
  const backgroundError = await backgroundResult;
  if (backgroundError) throw backgroundError;
  for (const row of devices) row.eventOffset += 12;
  cumulativeEvents += ackIds.length;
  const persisted = (
    await pool.query(
      'SELECT count(*)::int AS n FROM position_event WHERE event_id=ANY($1::uuid[])',
      [ackIds],
    )
  ).rows[0].n;
  assert.equal(persisted, ackIds.length);
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM position_event WHERE device_id=ANY($1::uuid[])',
        [ids],
      )
    ).rows[0].n - prior,
    ackIds.length,
  );
  const timings = persistence.splice(0);
  const cpu = process.cpuUsage(cpuBefore);
  return {
    count,
    active,
    supervisorCount,
    debounce,
    requests: requests.length,
    accepted: ackIds.length,
    duplicates: duplicates.length,
    errors: 0,
    ack_ms: summary(requests),
    transaction_ms: summary(timings.map((item) => item.persist_ms)),
    capture_to_persist_ms: summary(delay),
    positions_per_s: ackIds.length / (elapsed / 1000),
    api_sql: timings.reduce(
      (total, item) => ({
        statements: total.statements + item.statements,
        ms: total.ms + item.sql_ms,
      }),
      { statements: 0, ms: 0 },
    ),
    node_cpu_ms: (cpu.user + cpu.system) / 1000,
    elapsed_ms: elapsed,
    resource,
    ticks,
    commercial,
  };
}

async function resetComparison() {
  // Only W6 benchmark devices and jobs. Reset before the next side of a pair.
  const ids = deviceRows.map((row) => row.device);
  const agents = deviceRows.map((row) => row.agent);
  await pool.query('DELETE FROM position_event WHERE device_id=ANY($1::uuid[])', [ids]);
  await pool.query('DELETE FROM commercial_extra_visit_job WHERE agent_id=ANY($1::uuid[])', [
    agents,
  ]);
  await pool.query(
    'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
  );
  for (const row of deviceRows) row.eventOffset = 0;
}

async function seedMixedCatalog(sites) {
  const client = (
    await pool.query(
      `INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by)
    VALUES(gen_random_uuid(),'synthetic','W6_MIX','W6 mixed load','Synthetic',$1,$1)
    ON CONFLICT (tenant_id,code) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [owner],
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
    SELECT gen_random_uuid(),'synthetic',$1,'MIX-'||i,'Synthetic W6 '||i,'Synthetic',
      ST_SetSRID(ST_MakePoint(-115+(i%100)*0.001,19+(i/100)*0.001),4326)::geography,$2,$2
    FROM generate_series(1,$3::int) i ON CONFLICT (tenant_id,client_id,code) DO NOTHING`,
    [client, owner, sites],
  );
  await pool.query(
    `INSERT INTO client_geofence_revision(tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
    SELECT tenant_id,client_id,id,1,center,100,600,'ACTIVE',$2,'W6 synthetic mixed load'
    FROM client_site WHERE client_id=$1 ON CONFLICT DO NOTHING`,
    [client, owner],
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int AS n FROM client_site WHERE client_id=$1', [client]))
      .rows[0].n,
    sites,
  );
}

async function seedMixedTrack() {
  const source = (
    await pool.query(`SELECT e.device_id FROM gps_effective_session e JOIN geops_device d
    ON d.id=e.device_id WHERE d.display_label='R2 synthetic device' LIMIT 1`)
  ).rows[0].device_id;
  const points = await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,
    accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id,commercial_scan_at)
    SELECT e.device_id,gen_random_uuid(),e.id,e.assignment_version,$2::timestamptz+i*interval '50 milliseconds',
    now(),e.start_anchor_id,e.start_boot_id,0,i*50,
    ST_SetSRID(ST_MakePoint(-90.15+i*0.0000004,15.2),4326)::geography,5,
    decode(repeat('aa',32),'hex'),'DEVICE_REPORTED',e.tenant_id,e.mdm_binding_id,e.installation_id,now()
    FROM gps_effective_session e CROSS JOIN generate_series(0,99999) i WHERE e.device_id=$1`,
    [source, start],
  );
  assert.equal(points.rowCount, 100000);
  supervisors.push({ device: source });
}

async function save() {
  await mkdir(evidence, { recursive: true });
  await writeFile(
    `${evidence}/${soakSeconds > 0 ? 'soak' : tuned ? 'gps-load-tuned' : 'gps-load'}.json`,
    `${JSON.stringify(
      {
        transport: 'HTTP loopback, signed canonical v1 batches',
        pair_rounds: rounds,
        worker_budget: workerBudget,
        soak_target_s: soakSeconds,
        soak_elapsed_s: soakElapsedSeconds,
        soak_finished: soakFinished,
        soak_coverage: {
          worker: assessSoakCoverage(soakSeconds, soakElapsedSeconds, soakTelemetry),
          gps: assessSoakCoverage(soakSeconds, soakElapsedSeconds, series),
        },
        comparisons: tests,
        mixed,
        soak: series,
        soak_telemetry: soakTelemetry,
        connection_errors: connectionErrors,
        cumulativeEvents,
        samples_note:
          'p95 shown from n>=20. Same four waves per pair. Short comparisons use a 1 s worker debounce to create overlap. Resource samples combine API, load generator and worker Node CPU.',
      },
      null,
      2,
    )}\n`,
  );
}

try {
  await fixtures();
  server = await app.listen({ host: '127.0.0.1', port: 0 });
  const login = await fetch(`${server}/v1/admin/auth/sessions`, {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@example.invalid',
      password: 'synthetic-password-12345678',
    }),
    headers: { origin, 'content-type': 'application/json' },
  });
  assert.equal(login.status, 200);
  supervisorCookie = login.headers.get('set-cookie').split(';')[0];
  if (soakSeconds === 0) {
    for (const count of targets) {
      for (let repeat = 0; repeat < rounds; repeat++) {
        const sides = {};
        for (const active of repeat % 2 === 0 ? [false, true] : [true, false]) {
          await resetComparison();
          sides[active ? 'on' : 'off'] = await load(count, active);
        }
        tests.push({ count, repeat, ...sides });
        await save();
        console.log(
          `W6 ACK ${count} devices pair ${repeat + 1}: ${sides.off.ack_ms.p95 ?? 'small sample'} / ${sides.on.ack_ms.p95 ?? 'small sample'} ms p95`,
        );
      }
    }
    if (targets.includes(100)) {
      await seedMixedTrack();
      for (const [sites, count, supervisorCount] of [
        [650, 10, 2],
        [2000, 50, 4],
        [5000, 100, 5],
      ]) {
        await seedMixedCatalog(sites);
        mixed.push({
          sites,
          track_positions: 100000,
          ...(await load(count, true, { supervisorCount })),
        });
        await save();
        console.log(`W6 mixed: ${sites} sites, ${count} devices, ${supervisorCount} supervisors`);
      }
    }
  } else {
    // Production-like consolidation interval. Keep one capture stream per device
    // per cycle and maintain at least a minute between cycle starts.
    await seedMixedTrack();
    await seedMixedCatalog(650);
    const began = Date.now();
    const count = 10;
    const worker = new CommercialExtraWorker(queuePool, undefined, 60);
    let running = true;
    const background = (async () => {
      while (running) {
        const at = Date.now();
        const cpu = process.cpuUsage();
        const tick = await worker.tick(workerBudget);
        const used = process.cpuUsage(cpu);
        soakTelemetry.push({
          elapsed_s: (at - began) / 1000,
          node_cpu_ms: (used.user + used.system) / 1000,
          ...tick,
          ...(await resourceSamples()),
        });
        await sleep(5000);
      }
    })().then(
      () => null,
      (error) => {
        running = false;
        return error;
      },
    );
    try {
      while (running && Date.now() - began < soakSeconds * 1000) {
        const cycle = Date.now();
        const result = await load(count, true, {
          supervisorCount: 2,
          debounce: 60,
          externalWorker: true,
        });
        soakElapsedSeconds = (Date.now() - began) / 1000;
        series.push({ ...result, elapsed_s: soakElapsedSeconds });
        await save();
        console.log(`W6 soak: ${Math.round(soakElapsedSeconds)} s, ${cumulativeEvents} accepted`);
        const remaining = soakSeconds * 1000 - (Date.now() - began);
        if (remaining > 0)
          await sleep(Math.min(remaining, Math.max(0, 65000 - (Date.now() - cycle))));
      }
    } finally {
      running = false;
      await background;
      soakElapsedSeconds = (Date.now() - began) / 1000;
    }
    const failure = await background;
    if (failure) throw failure;
    soakFinished =
      assessSoakCoverage(soakSeconds, soakElapsedSeconds, soakTelemetry).complete &&
      assessSoakCoverage(soakSeconds, soakElapsedSeconds, series).complete;
    await save();
    if (!soakFinished) throw new Error('Continuous soak duration could not be verified');
  }
} finally {
  pg.Client.prototype.query = measuredQuery;
  await app.close();
  await Promise.all([pool.end(), queuePool.end(), observer.end()]);
}

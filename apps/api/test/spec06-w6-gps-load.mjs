// GPS load against the real PoP, GPS router, service and database. Only synthetic loopback.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Agent, request } from 'node:http';
import { monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks';
import { mkdir, mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { runCapacity, runR4VisualTraffic, serveCapacity } from './spec06-w6-r2-capacity.mjs';
import { createApiPool, createPool } from '../src/db/pool.ts';
import { ComplianceDashboardService } from '../src/compliance-dashboard.ts';
import { GpsAdministrationService } from '../src/gps-administration.ts';
import { gateAllowsTraffic, writeGate } from '../src/db/restore-gate.ts';
import { runRecoveryPhase } from './spec06-w7-a-r1-gps.mjs';

const url = new URL(process.env.DATABASE_URL ?? '');
const imageSmoke = process.env.GEOPS_W6_R1_IMAGE_LOOPBACK;
const recoveryPhase = process.env.GEOPS_W7_A_R1_PHASE;
if (recoveryPhase) assert.ok(['active', 'candidate', 'bridge', 'reinstalled'].includes(recoveryPhase));
if (imageSmoke) assert.match(imageSmoke, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.equal(process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION, 'lab');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.match(
  url.pathname,
  imageSmoke || recoveryPhase ? /^\/geops_verify_[0-9]+_restore$/ : /^\/geops_verify_[0-9]+$/,
);
const rounds = Number(process.env.GEOPS_W6_PAIR_ROUNDS ?? '2');
const soakSeconds = Number(process.env.GEOPS_W6_SOAK_SECONDS ?? '0');
const tuned = process.env.GEOPS_W6_TUNED === '1';
const capacity = process.env.GEOPS_W6_R2 === '1';
const capacityApi = capacity && process.env.GEOPS_W6_R2_ROLE === 'api';
const r4Run =
  process.env.GEOPS_W7_A_R1_RUN ?? process.env.GEOPS_W6_R5_RUN ?? process.env.GEOPS_W6_R4_RUN;
const r5Gate = capacityApi && process.env.GEOPS_W6_R5_GATE === '1';
const split = capacityApi && r4Run === 'candidate-pool-split';
const r1 = process.env.GEOPS_W6_R1 === '1' || capacity;
const slotMs = Number(process.env.GEOPS_W6_R1_SLOT_MS ?? '50');
assert.ok(Number.isInteger(slotMs) && slotMs >= 10 && slotMs <= 5000);
const httpPool = new Agent({ keepAlive: true, maxSockets: 128, maxFreeSockets: 128 });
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
const pool = capacityApi
  ? r4Run && !r4Run.startsWith('audit-')
    ? createApiPool(url.toString(), split ? 2 : 5)
    : createPool(url.toString())
  : new pg.Pool(options('w6-api', 12));
const queuePool = new pg.Pool(options('w6-worker', 2));
const observer = new pg.Pool(options('w6-observer', 1));
const ingestPool = split ? createApiPool(url.toString(), 3) : pool;
const connectionErrors = [];
const runFailures = [];
for (const connection of [pool, queuePool, observer]) {
  connection.on('error', (error) => {
    connectionErrors.push({
      at: new Date().toISOString(),
      code: typeof error.code === 'string' ? error.code : 'connection_lost',
    });
  });
}
const hash = (value) => createHash('sha256').update(value).digest();
const origin = imageSmoke ? 'http://127.0.0.1:3501' : 'https://geops.example.invalid';
const today = new Date();
const base = capacity
  ? Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1, 12)
  : Date.now() - 3 * 3600_000;
const start = new Date(base);
const end = new Date(base + 11 * 3600_000);
const date = start.toISOString().slice(0, 10);
const positionPath = '/v1/device/locations/batches';
const evidence = r1 ? 'output/spec06-w6-r1' : 'output/spec06-w6';
const tests = [];
const mixed = [];
const series = [];
const soakTelemetry = [];
let soakElapsedSeconds = 0;
let soakFinished = false;
let soakStart = null;
const apiContext = new AsyncLocalStorage();
const measuredQuery = pg.Client.prototype.query;
const requestsByResponse = new WeakMap();
const eventLoop = monitorEventLoopDelay({ resolution: 10 });
let gcMs = 0;
const gc = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) gcMs += entry.duration;
});
if (r1) {
  eventLoop.enable();
  gc.observe({ entryTypes: ['gc'] });
}
for (const connection of new Set([pool, ingestPool])) {
  const poolConnect = connection.connect.bind(connection);
  connection.connect = (callback) => {
    const meter = apiContext.getStore();
    if (!r1) return poolConnect(callback);
    if (!meter) {
      if (r4Run && typeof callback === 'function') {
        return poolConnect((...args) => apiContext.run(undefined, () => callback(...args)));
      }
      return poolConnect(callback);
    }
    const stamp = performance.now();
    const acquired = () => {
      meter.pg_pool_ms += performance.now() - stamp;
    };
    if (typeof callback === 'function') {
      return poolConnect((error, client, release) => {
        acquired();
        apiContext.run(meter, () => callback(error, client, release));
      });
    }
    return poolConnect().finally(acquired);
  };
}
function sqlKind(value) {
  const sql = typeof value === 'string' ? value : (value?.text ?? '');
  if (/^COMMIT\b/i.test(sql)) return 'commit';
  const table = sql.match(/\b(?:FROM|INTO|UPDATE)\s+([a-z_]+)\b/i)?.[1];
  return table ?? 'other';
}
pg.Client.prototype.query = function (...args) {
  const meter = apiContext.getStore();
  const stamp = performance.now();
  const record = () => {
    const elapsed = performance.now() - stamp;
    meter.statements++;
    meter.sql_ms += elapsed;
    if (r1) {
      const kind = sqlKind(args[0]);
      meter.sql[kind] ??= { count: 0, total_ms: 0, max_ms: 0 };
      const bucket = meter.sql[kind];
      bucket.count++;
      bucket.total_ms += elapsed;
      bucket.max_ms = Math.max(bucket.max_ms, elapsed);
      if (kind === 'commit') meter.commit_ms += elapsed;
    }
  };
  if (r1 && meter && typeof args.at(-1) === 'function') {
    const callback = args.at(-1);
    args[args.length - 1] = function (...values) {
      record();
      return callback.apply(this, values);
    };
    return measuredQuery.apply(this, args);
  }
  const result = measuredQuery.apply(this, args);
  if (!meter || typeof result?.then !== 'function') return result;
  return result.finally(record);
};
const summary = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: sorted[Math.ceil(sorted.length * 0.5) - 1] ?? null,
    p95: sorted.length >= 20 ? sorted[Math.ceil(sorted.length * 0.95) - 1] : null,
    p99: sorted.length >= 100 ? sorted[Math.ceil(sorted.length * 0.99) - 1] : null,
    max: sorted.at(-1) ?? null,
  };
};
const policy = new GpsPolicyService(pool);
const persistence = [];
class MeasuredGps extends GpsEventService {
  async ingestMixed(...args) {
    const meter = apiContext.getStore();
    const begun = performance.now();
    try {
      return await super.ingestMixed(...args);
    } finally {
      if (meter) meter.persist_ms = performance.now() - begun;
    }
  }

  async checkQuota(...args) {
    const meter = apiContext.getStore();
    const begun = performance.now();
    try {
      return await super.checkQuota(...args);
    } finally {
      if (r1 && meter) meter.quota_ms = performance.now() - begun;
    }
  }

  async ingestPositions(principal, batch, requestId) {
    const requestMeter = apiContext.getStore();
    if (r1 && requestMeter) {
      const begun = performance.now();
      try {
        return await super.ingestPositions(principal, batch, requestId);
      } finally {
        requestMeter.persist_ms = performance.now() - begun;
      }
    }
    const meter = {
      batch: batch.batch_id,
      statements: 0,
      sql_ms: 0,
      sql: {},
      pg_pool_ms: 0,
      commit_ms: 0,
    };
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
class MeasuredSessions extends DeviceSessionService {
  async verifyRequest(...args) {
    const meter = apiContext.getStore();
    const begun = performance.now();
    try {
      return await super.verifyRequest(...args);
    } finally {
      if (r1 && meter) meter.auth_ms = performance.now() - begun;
    }
  }
}
const auth = new AdminAuthService(pool, {
  sessionKey: Buffer.alloc(32, 51),
  csrfKey: Buffer.alloc(32, 52),
  allowedOrigins: [origin],
});
let gateDirectory;
let restoreGate;
if (r5Gate) {
  gateDirectory = await mkdtemp(join(tmpdir(), 'geops-spec06-r5-gate-'));
  const filename = join(gateDirectory, 'security-gate.json');
  const epoch = randomUUID();
  await pool.query('INSERT INTO security_epoch(singleton,epoch) VALUES(true,$1)', [epoch]);
  await writeGate(filename, { version: 1, phase: 'open', epoch });
  restoreGate = () => gateAllowsTraffic(pool, filename);
}
const app = createApp({
  readinessProbe: async () => true,
  ...(restoreGate
    ? { restoreGate, gpsAdministration: new GpsAdministrationService(pool, policy) }
    : {}),
  logLevel: 'silent',
  adminAuth: auth,
  gpsPolicies: policy,
  gpsEvents: new MeasuredGps(pool, policy, Buffer.alloc(32, 53)),
  deviceSessions: new MeasuredSessions(pool),
  ...(split
    ? {
        gpsMixedIngest: {
          events: new MeasuredGps(
            ingestPool,
            new GpsPolicyService(ingestPool),
            Buffer.alloc(32, 53),
          ),
          sessions: new MeasuredSessions(ingestPool),
        },
      }
    : {}),
  clientCatalog: new ClientCatalogService(pool),
  commercialExtraVisits: new CommercialExtraVisitService(pool),
  ...(capacity ? { complianceDashboard: new ComplianceDashboardService(pool) } : {}),
  secureCookie: false,
});
if (r1) {
  app.addHook('onRequest', (incoming, _reply, done) => {
    const gps =
      incoming.method === 'POST' &&
      (incoming.url === positionPath ||
        (capacity && /^\/v[23]\/device\/gps\/batches$/.test(incoming.url)));
    const map = r4Run && incoming.method === 'GET' && incoming.url.startsWith('/v1/admin/');
    if (!gps && !map) return done();
    const meter = {
      started: performance.now(),
      statements: 0,
      sql_ms: 0,
      sql: {},
      pg_pool_ms: 0,
      commit_ms: 0,
      auth_ms: 0,
      quota_ms: 0,
      persist_ms: 0,
      serialize_ms: 0,
      ...(capacity ? { batch: null } : {}),
      ...(r4Run ? { id: incoming.id, route: incoming.routeOptions.url, gps } : {}),
    };
    requestsByResponse.set(incoming, meter);
    done();
  });
  app.addHook('preHandler', (incoming, _reply, done) => {
    const meter = requestsByResponse.get(incoming);
    if (capacity && meter) meter.batch = incoming.body?.batch_id ?? null;
    if (meter) apiContext.run(meter, done);
    else done();
  });
  app.addHook('onError', (incoming, _reply, error, done) => {
    if (requestsByResponse.has(incoming) && _reply.statusCode >= 500)
      process.stderr.write(`W6-R1 API error ${error.name} ${error.code ?? ''}\n`);
    done();
  });
  app.addHook('preSerialization', (incoming, _reply, payload, done) => {
    const meter = requestsByResponse.get(incoming);
    if (meter) meter.serialize_at = performance.now();
    done(null, payload);
  });
  app.addHook('onSend', (incoming, _reply, payload, done) => {
    const meter = requestsByResponse.get(incoming);
    if (meter?.serialize_at) meter.serialize_ms = performance.now() - meter.serialize_at;
    done(null, payload);
  });
  app.addHook('onResponse', (incoming, _reply, done) => {
    const meter = requestsByResponse.get(incoming);
    if (meter)
      persistence.push({
        ...meter,
        ...(r4Run ? { status: _reply.statusCode } : {}),
        api_ms: performance.now() - meter.started,
      });
    done();
  });
}
let server;
let owner;
let deviceRows = [];
let supervisorCookie;
const supervisors = [];
let cumulativeEvents = 0;
async function dbCounters() {
  const row = (
    await observer.query(`
    SELECT d.blks_read,d.blks_hit,d.tup_inserted,d.tup_updated,d.tup_deleted,
      pg_wal_lsn_diff(pg_current_wal_insert_lsn(),'0/0') AS wal_bytes
      ${
        r4Run
          ? `,(SELECT coalesce(sum(write_time),0) FROM pg_stat_io WHERE object='wal') AS wal_write_ms,
        (SELECT coalesce(sum(fsync_time),0) FROM pg_stat_io WHERE object='wal') AS wal_sync_ms,
        (SELECT coalesce(sum(write_time),0) FROM pg_stat_io WHERE object<>'wal') AS relation_write_ms,
        (SELECT coalesce(sum(fsync_time),0) FROM pg_stat_io WHERE object<>'wal') AS relation_sync_ms,
        (SELECT coalesce(sum(fsyncs),0) FROM pg_stat_io WHERE object='wal') AS wal_sync_operations`
          : ''
      }
    FROM pg_stat_database d WHERE d.datname=current_database()`)
  ).rows[0];
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)]));
}
const resourceSamples = async () => {
  const db = (
    await observer.query(`WITH activity AS (
      SELECT state,wait_event_type,wait_event,query_start,xact_start FROM pg_stat_activity
      WHERE datname=current_database() AND pid<>pg_backend_pid()
    ), waits AS (
      SELECT wait_event_type,wait_event,count(*)::int AS connections
      FROM activity WHERE wait_event_type IS NOT NULL AND state='active' GROUP BY 1,2
    )
    SELECT count(*)::int AS connections,
      count(*) FILTER(WHERE state='active')::int AS active_connections,
      count(*) FILTER(WHERE wait_event_type='Lock')::int AS waiting_on_lock,
      coalesce(max(extract(epoch FROM now()-query_start)) FILTER(WHERE wait_event_type='Lock'),0)::float AS oldest_lock_wait_s,
      coalesce(max(extract(epoch FROM now()-query_start)) FILTER(WHERE state='active'),0)::float AS oldest_active_query_s,
      coalesce(max(extract(epoch FROM now()-xact_start)),0)::float AS oldest_transaction_s,
      coalesce((SELECT jsonb_agg(waits ORDER BY wait_event_type,wait_event) FROM waits),'[]'::jsonb) AS active_pg_waits
    FROM activity`)
  ).rows[0];
  const queue = (
    await observer.query(`SELECT state,count(*)::int AS jobs,
    coalesce(max(extract(epoch FROM now()-last_queued_at)),0)::float AS oldest_s
    FROM commercial_extra_visit_job GROUP BY state ORDER BY state`)
  ).rows;
  return {
    rss_mib: process.memoryUsage().rss / 1048576,
    ...db,
    queue,
    api_pool_waiting: pool.waitingCount,
    api_pool_total: pool.totalCount,
    worker_pool_total: queuePool.totalCount,
    ...(r4Run ? { counters: await dbCounters() } : {}),
  };
};
async function fixtures({ cohort, size = 100, includeCommercial = true } = {}) {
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
    deviceRows = Array.from({ length: size }, (_, i) => {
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
        policy_assignment: randomUUID(),
        eventOffset: 0,
      };
    });
    await db.query(
      `CREATE TEMP TABLE w6_devices ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset($1::jsonb)
      AS d(i int,device uuid,agent uuid,binding uuid,installation uuid,key uuid,token_hash text,spki text,
      fingerprint text,schedule uuid,session uuid,client_session uuid,boot uuid,anchor uuid,start_event uuid,policy_assignment uuid)`,
      [JSON.stringify(deviceRows.map(({ privateKey, token, ...row }) => row))],
    );
    await db.query(
      "INSERT INTO geops_device(id,status,display_label) SELECT device,'ACTIVE',$1::text||i FROM w6_devices",
      [capacity ? `W6-R2 cohort ${cohort} device ` : 'W6 synthetic '],
    );
    await db.query(
      "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) SELECT device,'synthetic',$1,'GEOPS_ENROLLMENT' FROM w6_devices",
      [owner],
    );
    await db.query(
      "INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) SELECT agent,'synthetic',$2::text||i,'Synthetic W6 '||i,$1,$1 FROM w6_devices",
      [owner, capacity ? `W6R2-${cohort}-` : 'W6LOAD'],
    );
    await db.query(
      "INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) SELECT binding,device,'fake','synthetic',$1::text||i,'ACTIVE' FROM w6_devices",
      [capacity ? `w6-r2-${cohort}-` : 'w6-'],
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
    if (capacity) {
      await db.query(
        `INSERT INTO gps_policy_assignment(id,policy_id,revision,scope_type,device_id,valid_from,valid_until)
         SELECT policy_assignment,$1,1,'DEVICE',device,$2,$3 FROM w6_devices`,
        [policyId, start, end],
      );
      await db.query(
        `INSERT INTO gps_effective_assignment(id,device_id,policy_id,revision,source_assignment_id,
         effective_range,assignment_version)
         SELECT gen_random_uuid(),device,$1,1,policy_assignment,tstzrange($2,$3,'[)'),1 FROM w6_devices`,
        [policyId, start, end],
      );
      await db.query(
        `UPDATE gps_policy_delivery d SET contract_version=2,policy_id=$1,policy_revision=1,
          assignment_start=$2,authorized_until=$3
         FROM w6_devices f WHERE d.capture_anchor_id=f.anchor`,
        [policyId, start, end],
      );
    }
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
    if (includeCommercial) {
      await db.query(
        `INSERT INTO commercial_workday_window(id,tenant_id,agent_id,local_date,time_zone,starts_at,ends_at,reason,created_by)
      SELECT gen_random_uuid(),'synthetic',agent,$1,'UTC',$2,$3,'Synthetic W6 load workday',$4 FROM w6_devices`,
        [date, start, end, owner],
      );
      await db.query(
        'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
      );
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

function sendHttp(payload, headers) {
  const started = performance.now();
  const transport = { socket_queue_ms: 0, connect_ms: 0, reused_socket: false };
  return new Promise((resolve, reject) => {
    const outgoing = request(
      server + positionPath,
      {
        method: 'POST',
        headers,
        agent: httpPool,
        signal: AbortSignal.timeout(120000),
      },
      (incoming) => {
        transport.response_headers_ms = performance.now() - started;
        const chunks = [];
        incoming.on('data', (chunk) => chunks.push(chunk));
        incoming.on('error', reject);
        incoming.on('end', () => {
          transport.body_ms = performance.now() - started - transport.response_headers_ms;
          resolve({
            status: incoming.statusCode,
            json: () => JSON.parse(Buffer.concat(chunks)),
            transport,
          });
        });
      },
    );
    outgoing.on('socket', (socket) => {
      transport.socket_queue_ms = performance.now() - started;
      transport.reused_socket = outgoing.reusedSocket;
      if (socket.connecting) {
        const assigned = performance.now();
        socket.once('connect', () => {
          transport.connect_ms = performance.now() - assigned;
        });
      }
    });
    outgoing.on('error', reject);
    outgoing.end(payload);
  });
}

async function send(row, events, due = performance.now()) {
  const dispatched = performance.now();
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
  const headers = {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
    authorization: `Bearer ${row.token}`,
    'x-geops-key-id': row.key,
    'x-geops-timestamp': timestamp,
    'x-geops-nonce': nonce,
    'x-geops-signature': sign('sha256', proof, row.privateKey).toString('base64url'),
  };
  const stamp = performance.now();
  const response = r1
    ? await sendHttp(payload, headers)
    : await fetch(server + positionPath, {
        method: 'POST',
        body: payload,
        headers,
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
  return {
    ackMs,
    ack,
    generator_queue_ms: Math.max(0, dispatched - due),
    preparation_ms: stamp - dispatched,
    offered_to_ack_ms: performance.now() - due,
    ...response.transport,
  };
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
  { supervisorCount = 0, debounce = 1, externalWorker = false, scenario = 'paced' } = {},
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
  const gcBefore = gcMs;
  eventLoop.reset();
  const pgBefore = r1 ? await dbCounters() : null;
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
  const transport = [];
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
  let offered = null;
  let elapsed = 0;
  try {
    const groups = [
      [0, 1, 2, 3],
      [5, 6, 7, 8],
      [9, 10, 4],
      [0, 4],
    ];
    async function gps(row, index, round, group, due) {
      const events = group.map((offset) => positions[index][offset]);
      const outcome = await send(row, events, due);
      const { ackMs, ack, ...metrics } = outcome;
      requests.push(ackMs);
      transport.push(metrics);
      assert.equal(ack.accepted_event_ids.length, round === 3 ? 0 : events.length);
      assert.equal(ack.duplicate_event_ids.length, round === 3 ? events.length : 0);
      ackIds.push(...ack.accepted_event_ids);
      duplicates.push(...ack.duplicate_event_ids);
      delay.push(
        ...events.map((event) => Date.parse(ack.persisted_at) - Date.parse(event.captured_at)),
      );
    }
    async function readMaps() {
      await Promise.all(
        Array.from({ length: supervisorCount }, async (_, i) => {
          commercial.push(
            ...(await supervisor(supervisors[i] ?? devices[i % devices.length], supervisorCookie)),
          );
        }),
      );
    }
    if (r1 && !externalWorker) {
      const offers = [];
      for (const [round, group] of groups.entries()) {
        const waveOffset = round * Math.max(500, count * slotMs);
        for (const [index, row] of devices.entries()) {
          const delayMs = scenario === 'burst' && round === 2 ? 0 : index * slotMs;
          offers.push({ row, index, round, group, offset: waveOffset + delayMs });
        }
      }
      const offerWindowMs = offers.at(-1).offset + slotMs;
      const positionsOffered = offers.reduce((total, offer) => total + offer.group.length, 0);
      offered = {
        duration_ms: offerWindowMs,
        requests: offers.length,
        positions_including_replays: positionsOffered,
        requests_per_s: (offers.length * 1000) / offerWindowMs,
        positions_per_s: (positionsOffered * 1000) / offerWindowMs,
      };
      const perDevice = new Map();
      const maps = groups.map(async (_, round) => {
        await sleep(Math.max(0, begun + round * Math.max(500, count * slotMs) - performance.now()));
        await readMaps();
      });
      const scheduled = offers.map(async ({ row, index, round, group, offset }) => {
        const due = begun + offset;
        await sleep(Math.max(0, due - performance.now()));
        const last = perDevice.get(row.device);
        const sent = (last ?? Promise.resolve()).then(() => gps(row, index, round, group, due));
        perDevice.set(row.device, sent);
        await sent;
      });
      const outcomes = await Promise.allSettled([...scheduled, ...maps]);
      const errors = outcomes.filter((result) => result.status === 'rejected');
      if (errors.length)
        throw new AggregateError(
          errors.map((item) => item.reason),
          'R1 scheduled requests failed',
        );
    } else
      for (const [round, group] of groups.entries()) {
        const due = begun + [0, 1000, 3000, 4000][round];
        await sleep(Math.max(0, due - performance.now()));
        const wave = await Promise.allSettled([
          ...devices.map(async (row, index) => {
            await gps(row, index, round, group, due);
          }),
          ...Array.from({ length: supervisorCount }, async (_, i) => {
            commercial.push(
              ...(await supervisor(
                supervisors[i] ?? devices[i % devices.length],
                supervisorCookie,
              )),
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
  const profile = r1
    ? {
        api: Object.fromEntries(
          [
            'api_ms',
            'auth_ms',
            'quota_ms',
            'pg_pool_ms',
            'sql_ms',
            'commit_ms',
            'serialize_ms',
            'statements',
          ].map((key) => [key, summary(timings.map((item) => item[key]).filter(Number.isFinite))]),
        ),
        transport: Object.fromEntries(
          [
            'generator_queue_ms',
            'preparation_ms',
            'offered_to_ack_ms',
            'socket_queue_ms',
            'connect_ms',
            'response_headers_ms',
            'body_ms',
          ].map((key) => [
            key,
            summary(transport.map((item) => item[key]).filter(Number.isFinite)),
          ]),
        ),
        reused_http_sockets: transport.filter((item) => item.reused_socket).length,
        sql: timings.reduce((total, item) => {
          for (const [kind, value] of Object.entries(item.sql)) {
            total[kind] ??= { count: 0, total_ms: 0, max_ms: 0 };
            const bucket = total[kind];
            bucket.count += value.count;
            bucket.total_ms += value.total_ms;
            bucket.max_ms = Math.max(bucket.max_ms, value.max_ms);
          }
          return total;
        }, {}),
        event_loop_p95_ms: eventLoop.percentile(95) / 1e6,
        gc_ms: gcMs - gcBefore,
        postgres_delta: Object.fromEntries(
          Object.entries(await dbCounters()).map(([key, value]) => [key, value - pgBefore[key]]),
        ),
      }
    : undefined;
  return {
    count,
    scenario,
    active,
    supervisorCount,
    debounce,
    requests: requests.length,
    accepted_persisted: persisted,
    requests_per_s: requests.length / (elapsed / 1000),
    offered_paced_slot_ms: r1 && !externalWorker ? slotMs : null,
    offered,
    profile,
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
    SELECT e.device_id,gen_random_uuid(),e.id,e.assignment_version,$2::timestamptz+i*$4::int*interval '1 millisecond',
    now(),e.start_anchor_id,e.start_boot_id,0,i*$4::int,
    ST_SetSRID(ST_MakePoint(-90.15+i*0.0000004,15.2),4326)::geography,5,
    decode(repeat('aa',32),'hex'),'DEVICE_REPORTED',e.tenant_id,e.mdm_binding_id,e.installation_id,now()
    FROM gps_effective_session e CROSS JOIN generate_series(0,$3::int-1) i WHERE e.device_id=$1`,
    [source, start, capacity ? 480 : 100000, capacity ? 60000 : 50],
  );
  assert.equal(points.rowCount, capacity ? 480 : 100000);
  supervisors.push({ device: source });
}

async function save() {
  await mkdir(evidence, { recursive: true });
  await writeFile(
    `${evidence}/${soakSeconds > 0 ? 'soak' : r1 ? 'benchmark' : tuned ? 'gps-load-tuned' : 'gps-load'}.json`,
    `${JSON.stringify(
      {
        transport: 'HTTP loopback, signed canonical v1 batches',
        scheduled_open_loop: r1 && soakSeconds === 0,
        http_max_sockets: r1 ? httpPool.maxSockets : null,
        pair_rounds: rounds,
        worker_budget: workerBudget,
        soak_target_s: soakSeconds,
        soak_elapsed_s: soakElapsedSeconds,
        soak_clock: soakStart,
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
        run_failures: runFailures,
        cumulativeEvents,
        samples_note:
          'p95 shown from n>=20. Same four waves per pair. Short comparisons use a 1 s worker debounce to create overlap. Resource samples combine API, load generator and worker Node CPU.',
      },
      null,
      2,
    )}\n`,
  );
}

async function runLegacy() {
  await fixtures();
  server = imageSmoke ?? (await app.listen({ host: '127.0.0.1', port: 0 }));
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
  if (imageSmoke) {
    const result = await load(1, false);
    assert.equal(result.accepted_persisted, 11);
    assert.equal(result.duplicates, 2);
    console.log(JSON.stringify(result));
  } else if (r1 && soakSeconds === 0) {
    const runMixed = process.env.GEOPS_W6_R1_MIXED === '1';
    if (runMixed) {
      await seedMixedTrack();
      await seedMixedCatalog(5000);
    }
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
          `R1 A/B ${count} pair ${repeat + 1} ACK p95 ${sides.off.ack_ms.p95}/${sides.on.ack_ms.p95} ms`,
        );
        if (runMixed)
          for (const scenario of ['paced', 'burst']) {
            await resetComparison();
            const result = await load(count, true, { supervisorCount: 5, scenario });
            mixed.push({ sites: 5000, track_positions: 100000, repeat, ...result });
            await save();
            console.log(`R1 ${scenario} ${count} ACK p95 ${result.ack_ms.p95} ms`);
          }
      }
    }
  } else if (soakSeconds === 0) {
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
    const monotonicStart = performance.now();
    soakStart = {
      utc: new Date(began).toISOString(),
      monotonic_start_ms: monotonicStart,
      monotonic_elapsed_s: 0,
      max_clock_difference_s: 0,
    };
    const elapsed = () => {
      const wall = (Date.now() - began) / 1000;
      soakStart.monotonic_elapsed_s = (performance.now() - monotonicStart) / 1000;
      soakStart.max_clock_difference_s = Math.max(
        soakStart.max_clock_difference_s,
        Math.abs(wall - soakStart.monotonic_elapsed_s),
      );
      return wall;
    };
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
        soakElapsedSeconds = elapsed();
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
      soakElapsedSeconds = elapsed();
    }
    const failure = await background;
    if (failure) throw failure;
    soakFinished =
      assessSoakCoverage(soakSeconds, soakElapsedSeconds, soakTelemetry).complete &&
      assessSoakCoverage(soakSeconds, soakElapsedSeconds, series).complete &&
      soakStart.monotonic_elapsed_s >= soakSeconds &&
      soakStart.max_clock_difference_s < 5;
    await save();
    if (!soakFinished) throw new Error('Continuous soak duration could not be verified');
  }
}

try {
  if (recoveryPhase) {
    assert.ok(capacity && !capacityApi && process.env.GEOPS_W7_A_R1_RUN === 'recovery-lab');
    await runRecoveryPhase({
      database: pool,
      phase: recoveryPhase,
      start,
      async seed() {
        await fixtures({ cohort: 0, size: 1, includeCommercial: false });
        return deviceRows[0];
      },
    });
  } else if (capacity && r4Run === 'visual' && process.env.GEOPS_W6_R4_VISUAL_DIR) {
    const directory = process.env.GEOPS_W6_R4_VISUAL_DIR;
    await fixtures({ cohort: 0, size: 25 });
    await runR4VisualTraffic({
      database: pool,
      devices: deviceRows,
      start,
      directories: {
        ready: `${directory}/load.ready`,
        stop: `${directory}/load.stop`,
        report: `${directory}/load.json`,
      },
    });
  } else if (capacityApi) {
    await serveCapacity(app, pool, persistence, split ? ingestPool : undefined);
  } else if (capacity) {
    await runCapacity({
      database: pool,
      async createCohort(cohort, size) {
        await fixtures({ cohort, size });
        return deviceRows;
      },
      start,
      end,
      seedCatalog: seedMixedCatalog,
      seedTrack: seedMixedTrack,
      trackSources: supervisors,
      sampleDatabase: resourceSamples,
    });
  } else {
    await runLegacy();
  }
} catch (error) {
  if (r1 && !imageSmoke && !capacity) {
    runFailures.push({
      at: new Date().toISOString(),
      type: error?.name ?? 'Error',
      code: typeof error?.code === 'string' ? error.code : null,
      failed_requests: error instanceof AggregateError ? error.errors.length : null,
    });
    await save();
  }
  throw error;
} finally {
  httpPool.destroy();
  gc.disconnect();
  eventLoop.disable();
  pg.Client.prototype.query = measuredQuery;
  await app.close();
  await Promise.all(
    [...new Set([pool, queuePool, observer, ingestPool])].map((connection) => connection.end()),
  );
  if (gateDirectory) {
    await rm(join(gateDirectory, 'security-gate.json'), { force: true });
    await rmdir(gateDirectory);
  }
}

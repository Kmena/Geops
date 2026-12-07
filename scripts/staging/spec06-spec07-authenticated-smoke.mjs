// Operator-run synthetic device probe against the installed staging API.
// Creates only namespaced synthetic rows; never alters existing devices or GPS data.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import pg from 'pg';
import { requestProofBytes } from './packages/api-contracts/dist/index.js';

const url = process.env.DATABASE_URL;
assert.equal(new URL(url).pathname, '/geops_dev');
const pool = new pg.Pool({ connectionString: url, max: 2 });
const hash = (data) => createHash('sha256').update(data).digest();
const b64 = (data) => hash(data).toString('base64url');
const ids = Object.fromEntries(
  ['device', 'agent', 'binding', 'installation', 'key', 'session', 'client', 'boot',
    'anchor', 'startEvent', 'policy', 'assignment', 'schedule'].map((name) => [name, randomUUID()]),
);
const token = randomBytes(32).toString('base64url');
const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
const now = Date.now();
const start = new Date(now - 10 * 60_000).toISOString();
const capture = new Date(now - 30_000).toISOString();
const end = new Date(now + 30 * 60_000).toISOString();
const day = start.slice(0, 10);
let inserted = false;
let tenant;

function nameUuid(value) {
  const bytes = createHash('md5').update(value).digest();
  bytes[6] = (bytes[6] & 15) | 48;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function assertReplay(first, repeated) {
  const summary = {
    first_keys: Object.keys(first).sort(), repeated_keys: Object.keys(repeated).sort(),
    batch_same: repeated.batch_id === first.batch_id,
    persisted_same: repeated.persisted_at === first.persisted_at,
    accepted_same: JSON.stringify(repeated.accepted_event_ids) === JSON.stringify(first.accepted_event_ids),
    duplicate_same: JSON.stringify(repeated.duplicate_event_ids) === JSON.stringify(first.duplicate_event_ids),
    diagnostic_same: repeated.diagnostic_ack?.snapshot_id === first.diagnostic_ack?.snapshot_id,
  };
  assert.ok(summary.batch_same && summary.persisted_same && summary.accepted_same &&
    summary.duplicate_same && summary.diagnostic_same,
  `Replay receipt changed: ${JSON.stringify(summary)}`);
}

async function post(path, payload, expected = 200) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('base64url');
  const proof = requestProofBytes({
    method: 'POST', absolutePath: path, bodySha256: b64(body), tokenSha256: b64(token),
    timestamp, nonce, keyId: ids.key,
  });
  const response = await fetch(`http://127.0.0.1:3500${path}`, {
    method: 'POST', body, signal: AbortSignal.timeout(15_000),
    headers: {
      'content-type': 'application/json', authorization: `Bearer ${token}`,
      'x-geops-key-id': ids.key, 'x-geops-timestamp': timestamp,
      'x-geops-nonce': nonce,
      'x-geops-signature': sign('sha256', proof, pair.privateKey).toString('base64url'),
    },
  });
  const result = await response.json();
  assert.equal(response.status, expected,
    `${path} HTTP ${response.status} code=${result?.code ?? result?.error?.code ?? 'unknown'} invalid_count=${result?.invalid_event_ids?.length ?? 0}`);
  return result;
}

try {
  const ledger = (await pool.query(
    "SELECT version||'|'||checksum AS row FROM geops_schema_migrations ORDER BY version",
  )).rows.map((row) => row.row);
  assert.equal(ledger.length, 46);
  assert.equal(hash(ledger.join('\n')).toString('hex'),
    'a82c1f0e9652a9de6bebf1fb7c81f36fb3b3d95a640d207897f98c19b2a89112');
  const tenants = (await pool.query('SELECT tenant_id FROM geops_operating_tenant')).rows;
  assert.equal(tenants.length, 1);
  tenant = tenants[0].tenant_id;
  const admins = (await pool.query('SELECT id FROM admin_user LIMIT 1')).rows;
  assert.equal(admins.length, 1);
  const admin = admins[0].id;
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("INSERT INTO gps_policy(id,name,state,current_revision,draft_config,created_by) VALUES($1,'SPEC06-07 staging synthetic','ACTIVE',1,'{}',$2)", [ids.policy, admin]);
    await db.query(`INSERT INTO gps_policy_revision(policy_id,revision,days_iso,start_local,end_local,time_zone,capture_interval_s,sync_interval_s,heartbeat_missing_after_s,valid_from,valid_until,created_by,reason)
      VALUES($1,1,ARRAY[1,2,3,4,5,6,7],'00:00','23:59','UTC',60,300,900,$2,$3,$4,'SPEC06-07 staging synthetic')`,
      [ids.policy, new Date(now - 3600_000), new Date(now + 3600_000), admin]);
    await db.query("INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','SPEC06-07 staging synthetic')", [ids.device]);
    await db.query("INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,$2,$3,'GEOPS_ENROLLMENT')", [ids.device, tenant, admin]);
    await db.query("INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) VALUES($1,$2,$3,'SPEC06-07 staging synthetic',$4,$4)",
      [ids.agent, tenant, `SPEC0706-${ids.device.slice(0, 8).toUpperCase()}`, admin]);
    await db.query("INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) VALUES($1,$2,'fake',$3,$4,'ACTIVE')",
      [ids.binding, ids.device, tenant, `spec07-synthetic-${ids.device}`]);
    await db.query("INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status) VALUES($1,$2,$3,$4,'ACTIVE')",
      [ids.key, ids.device, spki, hash(spki)]);
    await db.query('INSERT INTO device_session(id,geops_device_id,key_id,token_hash,issued_at,expires_at) VALUES($1,$2,$3,$4,$5,$6)',
      [randomUUID(), ids.device, ids.key, hash(token), start, end]);
    await db.query('INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) VALUES($1,$2,$3,$4,$5)',
      [ids.installation, ids.device, start, ids.binding, tenant]);
    await db.query('INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id) VALUES($1,$2,$3,1,$4,$5,$6,$7)',
      [ids.anchor, ids.device, ids.installation, start, end, ids.binding, tenant]);
    await db.query("INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,local_date,start_at,end_at,state) VALUES($1,$2,$3,1,1,$4,$5,$6,'SCHEDULED')",
      [ids.schedule, ids.device, ids.policy, day, start, end]);
    await db.query("INSERT INTO gps_policy_assignment(id,policy_id,revision,scope_type,device_id,valid_from,valid_until) VALUES($1,$2,1,'DEVICE',$3,$4,$5)",
      [ids.assignment, ids.policy, ids.device, start, end]);
    await db.query("INSERT INTO gps_effective_assignment(id,device_id,policy_id,revision,source_assignment_id,effective_range,assignment_version) VALUES($1,$2,$3,1,$4,tstzrange($5,$6,'[)'),1)",
      [randomUUID(), ids.device, ids.policy, ids.assignment, start, end]);
    await db.query('UPDATE gps_policy_delivery SET contract_version=2,policy_id=$2,policy_revision=1,assignment_start=$3,authorized_until=$4 WHERE capture_anchor_id=$1',
      [ids.anchor, ids.policy, start, end]);
    await db.query(`INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
      VALUES($1,$2,$3,$4,$5,1,$6,$7,'OPEN','DEVICE_REPORTED',$8,$9,$10,$11)`,
      [ids.session, ids.device, ids.installation, ids.client, ids.schedule, start,
        ids.startEvent, tenant, ids.binding, ids.boot, ids.anchor]);
    await db.query(`INSERT INTO gps_session_event(device_id,event_id,installation_id,client_session_id,session_id,type,occurred_at,assignment_version,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,payload_digest,tenant_id,mdm_binding_id,scheduled_session_id,time_evidence)
      VALUES($1,$2,$3,$4,$5,'STARTED',$6,1,$7,$8,0,0,decode(repeat('aa',32),'hex'),$9,$10,$11,'SERVER_ANCHORED_V1')`,
      [ids.device, ids.startEvent, ids.installation, ids.client, ids.session, start,
        ids.anchor, ids.boot, tenant, ids.binding, ids.schedule]);
    await db.query("INSERT INTO agent_device_link(id,tenant_id,agent_id,device_id,valid_from,state,created_by,create_reason) VALUES($1,$2,$3,$4,$5,'ACTIVE',$6,'SPEC06-07 staging synthetic')",
      [randomUUID(), tenant, ids.agent, ids.device, start, admin]);
    await db.query('COMMIT');
    inserted = true;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }

  const location = (eventId, ms) => ({
    event_id: eventId, client_session_id: ids.client, assignment_version: 1,
    captured_at: new Date(Date.parse(start) + ms).toISOString(),
    latitude: 19, longitude: -114.999, accuracy_m: 5, boot_id: ids.boot,
    capture_anchor_id: ids.anchor, anchor_elapsed_realtime_ms: 0,
    elapsed_realtime_ms: ms,
  });
  const first = location(randomUUID(), 60_000);
  const v3ids = [first.event_id];
  const v3 = {
    schema_version: 3, batch_id: nameUuid(`OFFLINE:${v3ids.join(',')}`),
    device_id: ids.device, installation_id: ids.installation,
    client_session_id: ids.client, events: [{ kind: 'POSITION', payload: first }],
  };
  const a3 = await post('/v3/device/gps/batches', v3);
  assert.deepEqual(a3.accepted_event_ids, v3ids);
  assert.deepEqual(await post('/v3/device/gps/batches', v3), a3);

  const second = location(randomUUID(), 180_000);
  const entries = (event) => [[0, [event.event_id, event.captured_at, event.latitude,
    event.longitude, event.accuracy_m, event.boot_id,
    event.anchor_elapsed_realtime_ms, event.elapsed_realtime_ms, event.capture_anchor_id]]];
  const common = { schema_version: 4, device_id: ids.device,
    installation_id: ids.installation, client_session_id: ids.client,
    assignment_version: 1 };
  const v4 = { ...common, batch_id: randomUUID(), entries: entries(second) };
  const a4 = await post('/v4/device/gps/batches', v4);
  assert.deepEqual(a4.accepted_event_ids, [second.event_id]);
  assertReplay(a4, await post('/v4/device/gps/batches', v4));

  const diagnostic = (sequence) => ({
    schema_version: 1, installation_id: ids.installation, boot_id: ids.boot,
    sequence, observed_at: capture, app_version: '1.0.8-staging-synthetic',
    manufacturer: 'Synthetic', model: 'staging-probe', android_release: '15', android_api: 35,
    permissions: { fine: 'GRANTED', coarse: 'GRANTED', background: 'GRANTED', notifications: 'GRANTED' },
    execution: { location_enabled: true, gps_provider_enabled: true, battery_exempt: true,
      power_save: false, background_restricted: false, data_saver: 'DISABLED', internet: 'VALIDATED' },
    gps: { service: 'RUNNING_OBSERVED', last_callback_at: capture,
      last_capture_at: capture, last_ack_at: capture, pending_positions: 0,
      upload_auth_blocked: false, capture_interval_s: 60, sync_interval_s: 300,
      policy_revision: 1, tracking_mode: 'CONTINUOUS' },
    signal_kind: 'ALIVE', errors: [],
  });
  const aa = await post('/v1/device/diagnostics/snapshots', diagnostic(1), 201);
  assert.ok(aa.snapshot_id);
  const third = location(randomUUID(), 300_000);
  const combined = { ...common, batch_id: randomUUID(), entries: entries(third),
    diagnostic_snapshot: diagnostic(2) };
  const ac = await post('/v4/device/gps/batches', combined);
  assert.deepEqual(ac.accepted_event_ids, [third.event_id]);
  assert.ok(ac.diagnostic_ack?.snapshot_id);
  assertReplay(ac, await post('/v4/device/gps/batches', combined));

  const rows = await pool.query(`SELECT event_id,captured_at FROM position_event
    WHERE device_id=$1 ORDER BY captured_at`, [ids.device]);
  assert.deepEqual(rows.rows.map((row) => row.event_id),
    [first.event_id, second.event_id, third.event_id]);
  assert.deepEqual(rows.rows.map((row) => row.captured_at.toISOString()),
    [first.captured_at, second.captured_at, third.captured_at]);
  const receipts = await pool.query('SELECT count(*)::int AS n FROM gps_mixed_batch_receipt WHERE device_id=$1', [ids.device]);
  assert.equal(receipts.rows[0].n, 3);
  console.log(JSON.stringify({ result: 'AUTHENTICATED_STAGING_PASS',
    v3: true, v4_gps: true, v4_alive: true, v4_combined: true,
    replay_idempotent: true, original_ids_timestamps: true,
    positions: rows.rows.length, receipts: receipts.rows[0].n, synthetic_only: true }));
} catch (error) {
  console.error(JSON.stringify({ result: 'AUTHENTICATED_STAGING_FAIL',
    fixture_committed: inserted, code: error.code ?? 'CHECK_FAILED',
    message: String(error.message).slice(0, 180) }));
  process.exitCode = 1;
} finally {
  await pool.end();
}

// Destructive fixtures are allowed only in the explicitly named disposable database.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { requestProofBytes } from '@geops/api-contracts';
import { createApp } from '../src/app.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { DeviceSessionService } from '../src/device-identity/session.ts';
import { GpsDeviceConfigService } from '../src/gps-device-config.ts';
import { GpsEventService } from '../src/gps-event-service.ts';
import { GpsPolicyService } from '../src/gps-policy-service.ts';
import { DeviceDiagnosticsService } from '../src/device-diagnostics-service.ts';
import { MdmPolicyService } from '../src/mdm/policy-service.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+(?:_restore)?$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable DB required');
const pool = new pg.Pool({ connectionString: url, max: 10 });
assert.match(
  (await pool.query('SELECT current_database() AS name')).rows[0].name,
  /^geops_verify_[0-9]+(?:_restore)?$/,
);
await pool.query('TRUNCATE admin_user, geops_device, audit_event CASCADE');
const auth = new AdminAuthService(pool, {
  sessionKey: Buffer.alloc(32, 31),
  csrfKey: Buffer.alloc(32, 32),
  allowedOrigins: ['https://geops.example.invalid'],
});
let proofTime;
const sessions = new DeviceSessionService(pool, () => proofTime ?? new Date());
const policies = new GpsPolicyService(pool);
const config = new GpsDeviceConfigService(pool);
const eventClock = { at: Date.now() };
const events = new GpsEventService(
  pool,
  policies,
  Buffer.alloc(32, 33),
  () => new Date(eventClock.at),
);
const diagnostics = new DeviceDiagnosticsService(pool);
const app = createApp({
  readinessProbe: async () => true,
  logLevel: 'silent',
  adminAuth: auth,
  deviceSessions: sessions,
  gpsPolicies: policies,
  gpsDeviceConfig: config,
  gpsEvents: events,
  deviceDiagnostics: diagnostics,
  mdmPolicies: new MdmPolicyService(pool, diagnostics),
  secureCookie: false,
});
let checks = 0;
function check(condition, label) {
  assert.ok(condition, label);
  checks++;
}
const sha = (value) => createHash('sha256').update(value).digest();
const DAY = 86_400_000;
const iso = (offset = 0) => new Date(Date.now() + offset).toISOString();
const clock = (offset) => iso(offset * 60_000).slice(11, 16);
const at = (serverTime, offset) => new Date(Date.parse(serverTime) + offset).toISOString();
function javaNameUuid(value) {
  const bytes = createHash('md5').update(value).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x30;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

try {
  const adminId = await auth.bootstrap('events@example.invalid', 'synthetic-password-12345678');
  for (const permission of [
    'gps.policy.read',
    'gps.policy.write',
    'gps.policy.assign',
    'gps.policy.activate',
    'gps.session.read',
    'gps.location.read',
    'mdm.diagnostics.view',
    'mdm.policies.view',
  ])
    await pool.query(
      'INSERT INTO admin_permission(admin_id,permission,granted_by,reason) VALUES($1,$2,$1,$3)',
      [adminId, permission, 'Synthetic GPS event integration'],
    );
  for (const table of ['gps_data_tenant_access', 'gps_health_tenant_access'])
    await pool.query(
      `INSERT INTO ${table}(admin_id,tenant_id,granted_by,reason) VALUES($1,'tenant-a',$1,$2)`,
      [adminId, 'Synthetic integrated Wave 6 lab'],
    );
  const login = await app.inject({
    method: 'POST',
    url: '/v1/admin/auth/sessions',
    headers: { origin: 'https://geops.example.invalid' },
    payload: { email: 'events@example.invalid', password: 'synthetic-password-12345678' },
  });
  check(login.statusCode === 200, 'admin login');
  const cookie = login.headers['set-cookie'].split(';')[0],
    csrf = login.json().csrf_token;
  const admin = (method, path, payload, etag) =>
    app.inject({
      method,
      url: path,
      headers: {
        cookie,
        origin: 'https://geops.example.invalid',
        'x-csrf-token': csrf,
        'idempotency-key': randomUUID(),
        ...(etag ? { 'if-match': etag } : {}),
      },
      payload,
    });
  const deviceId = randomUUID(),
    keyId = randomUUID(),
    bindingId = randomUUID();
  const installationId = randomUUID(),
    token = randomBytes(32).toString('base64url');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
  await pool.query(
    "INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','synthetic events device')",
    [deviceId],
  );
  await pool.query(
    "INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) VALUES($1,$2,'fake','tenant-a','synthetic-events-1','ACTIVE')",
    [bindingId, deviceId],
  );
  await pool.query(
    "INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status) VALUES($1,$2,$3,$4,'ACTIVE')",
    [keyId, deviceId, spki, sha(spki)],
  );
  await pool.query(
    'INSERT INTO device_session(id,geops_device_id,key_id,token_hash,issued_at,expires_at) VALUES($1,$2,$3,$4,$5,$6)',
    [randomUUID(), deviceId, keyId, sha(token), iso(-60_000), iso(600_000)],
  );
  await pool.query(
    'INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) VALUES($1,$2,$3,$4,$5)',
    [installationId, deviceId, iso(-60_000), bindingId, 'tenant-a'],
  );
  await pool.query(
    `INSERT INTO gps_device_ownership(device_id,ownership,mdm_state,
    verification_source,evidence_ref,verified_at,valid_until,tracking_authorized,
    authorization_basis,privacy_notice_at,updated_by,change_reason)
    VALUES($1,'PERSONAL_BYOD','NOT_APPLICABLE','ADMIN_EVIDENCE',$2,now(),$3,true,
      'Synthetic GPS event authorization',$4,$5,'Synthetic GPS event authorization')`,
    [deviceId, 'SYNTHETIC-GPS-MIXED-CONSENT', iso(3 * DAY), iso(-DAY), adminId],
  );
  const policy = {
    name: 'Synthetic event policy',
    days_iso: [1, 2, 3, 4, 5, 6, 7],
    start_local: clock(-60),
    end_local: clock(60),
    time_zone: 'UTC',
    capture_interval_s: 60,
    sync_interval_s: 300,
    health_interval_s: 300,
    heartbeat_missing_after_s: 900,
    valid_from: iso(-DAY),
    valid_until: iso(7 * DAY),
  };
  const created = await admin('POST', '/v1/admin/gps-policies', policy);
  check(created.statusCode === 201, 'policy created');
  const policyId = created.json().id;
  const assigned = await admin(
    'PUT',
    `/v1/admin/gps-policies/${policyId}/assignments`,
    {
      assignments: [
        {
          scope_type: 'DEVICE',
          scope_id: deviceId,
          valid_from: iso(-3_600_000),
          valid_until: iso(7 * DAY),
        },
      ],
    },
    created.headers.etag,
  );
  check(assigned.statusCode === 200, 'policy assigned');
  const published = await admin(
    'POST',
    `/v1/admin/gps-policies/${policyId}/publish`,
    { reason: 'Synthetic event approval' },
    assigned.headers.etag,
  );
  check(published.statusCode === 200, 'policy published');

  async function device(method, path, payload, nonce = randomBytes(16).toString('base64url')) {
    const body = payload === undefined ? '' : JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const bytes = requestProofBytes({
      method,
      absolutePath: path,
      bodySha256: sha(body).toString('base64url'),
      tokenSha256: sha(token).toString('base64url'),
      timestamp,
      nonce,
      keyId,
    });
    return app.inject({
      method,
      url: path,
      headers: {
        authorization: `Bearer ${token}`,
        'x-geops-key-id': keyId,
        'x-geops-timestamp': timestamp,
        'x-geops-nonce': nonce,
        'x-geops-signature': sign('sha256', bytes, pair.privateKey).toString('base64url'),
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { payload: body }),
    });
  }
  proofTime = new Date();
  try {
    const route = '/v3/device/gps/batches';
    const rejectedNonce = randomBytes(16).toString('base64url');
    for (let index = 0; index < 6; index++)
      assert.equal((await device('POST', route, {})).statusCode, 422);
    const limited = await device('POST', route, {}, rejectedNonce);
    check(
      limited.statusCode === 429 && Number(limited.headers['retry-after']) > 0,
      'the seventh authenticated mixed batch preserves the existing quota',
    );
    check(
      (await device('POST', route, {}, rejectedNonce)).statusCode === 409,
      'the nonce remains spent when the quota rejected ingestion',
    );
    const accounting = (
      await pool.query(
        `SELECT (SELECT request_count FROM gps_event_request_quota WHERE device_id=$1 AND kind='SESSION') AS quota,
        (SELECT count(*)::int FROM audit_event WHERE device_id=$1 AND action='device.pop.accept') AS proofs,
        (SELECT count(*)::int FROM gps_mixed_batch_receipt WHERE device_id=$1) AS receipts,
        (SELECT count(*)::int FROM position_event WHERE device_id=$1) AS positions`,
        [deviceId],
      )
    ).rows[0];
    check(
      accounting.quota === 6 &&
        accounting.proofs === 7 &&
        accounting.receipts === 0 &&
        accounting.positions === 0,
      'valid proofs are audited once and rejected batches create no GPS evidence or receipt',
    );
  } finally {
    proofTime = undefined;
    await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  }
  const snapshotResponse = await device('GET', '/v1/device/config');
  check(snapshotResponse.statusCode === 200, 'authenticated config');
  const snap = snapshotResponse.json();
  check(
    snap.active && snap.window_instances.length > 0 && snap.installation_id === installationId,
    'canonical snapshot and UTC window',
  );
  const clientId = randomUUID(),
    bootId = randomUUID();
  const scheduledId = snap.window_instances.find(
    (w) =>
      Date.parse(w.start_at) <= Date.parse(snap.server_time) &&
      Date.parse(snap.server_time) < Date.parse(w.end_at),
  )?.scheduled_session_id;
  check(Boolean(scheduledId), 'current scheduled window exists');
  const base = {
    assignment_version: snap.assignment_version,
    boot_id: bootId,
    capture_anchor_id: snap.capture_anchor_id,
    anchor_elapsed_realtime_ms: 1000,
  };
  const start = {
    event_id: randomUUID(),
    client_session_id: clientId,
    scheduled_session_id: scheduledId,
    type: 'STARTED',
    occurred_at: at(snap.server_time, 1000),
    ...base,
    elapsed_realtime_ms: 2000,
    reason_code: null,
  };
  const missed = {
    event_id: randomUUID(),
    type: 'MISSED_START',
    occurred_at: snap.server_time,
    assignment_version: snap.assignment_version,
    boot_id: bootId,
    elapsed_realtime_ms: 1000,
    reason_code: 'FGS_START_BLOCKED',
  };
  const point = {
    event_id: randomUUID(),
    client_session_id: clientId,
    assignment_version: snap.assignment_version,
    captured_at: at(snap.server_time, 2000),
    latitude: 14.61,
    longitude: -90.52,
    accuracy_m: 8.5,
    boot_id: bootId,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 3000,
    capture_anchor_id: snap.capture_anchor_id,
  };
  const path = '/v2/device/gps/batches';
  const mixed = (clientId, items, batchId = randomUUID()) => ({
    schema_version: 2,
    batch_id: batchId,
    device_id: deviceId,
    installation_id: installationId,
    client_session_id: clientId,
    events: items.map(([kind, payload]) => ({ kind, payload })),
  });
  const first = mixed(clientId, [
    ['SESSION', start],
    ['POSITION', point],
  ]);
  check(
    (await app.inject({ method: 'POST', url: path, payload: first })).statusCode === 401,
    'v2 requires authenticated device',
  );
  const accepted = await device('POST', path, first);
  if (accepted.statusCode !== 200) console.error('v2-first', accepted.statusCode, accepted.payload);
  check(accepted.statusCode === 200, 'STARTED and first position committed together');
  check(
    new Set(accepted.json().accepted_event_ids).size === 2 &&
      accepted.json().accepted_event_ids.includes(start.event_id) &&
      accepted.json().accepted_event_ids.includes(point.event_id),
    'exact combined ACK',
  );
  check(
    accepted.json().session_mappings[0]?.client_session_id === clientId,
    'canonical session mapping returned',
  );
  check(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_effective_session WHERE client_session_id=$1',
        [clientId],
      )
    ).rows[0].n === 1,
    'one canonical session',
  );
  check(
    (
      await pool.query('SELECT count(*)::int AS n FROM position_event WHERE event_id=$1', [
        point.event_id,
      ])
    ).rows[0].n === 1,
    'first point linked and persisted',
  );
  const byodRestartClient = randomUUID();
  const byodRestartStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: byodRestartClient,
    occurred_at: at(snap.server_time, 3000),
    elapsed_realtime_ms: 4000,
  };
  const byodRestartPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: byodRestartClient,
    captured_at: at(snap.server_time, 4000),
    elapsed_realtime_ms: 5000,
  };
  const byodOverlap = await device(
    'POST',
    path,
    mixed(byodRestartClient, [
      ['SESSION', byodRestartStart],
      ['POSITION', byodRestartPoint],
    ]),
  );
  check(
    byodOverlap.statusCode === 409 && byodOverlap.json().code === 'session_already_open',
    'BYOD still rejects a second STARTED inside the same open window',
  );
  check(
    (
      await pool.query('SELECT 1 FROM position_event WHERE event_id=$1', [
        byodRestartPoint.event_id,
      ])
    ).rowCount === 0,
    'BYOD overlap does not persist the attempted position',
  );
  // The same technical installation also sends SPEC-05 diagnostics; the admin
  // workspace must project the ingested snapshot and its timeline entry.
  const observed = new Date().toISOString();
  const diagnostic = {
    schema_version: 1,
    installation_id: installationId,
    boot_id: bootId,
    sequence: 1,
    observed_at: observed,
    app_version: '1.0.3-spec05-wave4',
    manufacturer: 'Motorola',
    model: 'lab model',
    android_release: '15',
    android_api: 35,
    permissions: {
      fine: 'GRANTED',
      coarse: 'GRANTED',
      background: 'GRANTED',
      notifications: 'GRANTED',
    },
    execution: {
      location_enabled: true,
      gps_provider_enabled: true,
      battery_exempt: true,
      power_save: false,
      background_restricted: false,
      data_saver: 'DISABLED',
      internet: 'VALIDATED',
    },
    gps: {
      service: 'RUNNING_OBSERVED',
      last_callback_at: observed,
      last_capture_at: point.captured_at,
      last_ack_at: observed,
      pending_positions: 0,
      upload_auth_blocked: false,
      capture_interval_s: 60,
      sync_interval_s: 300,
      policy_revision: 1,
      tracking_mode: 'CONTINUOUS',
    },
    errors: [],
  };
  const diagnosticAck = await device('POST', '/v1/device/diagnostics/snapshots', diagnostic);
  check(diagnosticAck.statusCode === 201, 'same technical identity ingests diagnostic');
  const readDiagnostic = await admin('GET', `/v1/admin/mdm/devices/${deviceId}/diagnostics`);
  check(
    readDiagnostic.statusCode === 200 &&
      readDiagnostic.json().payload?.installation_id === installationId,
    'admin reads diagnostic from same installation',
  );
  const workspace = await admin('GET', `/v1/admin/mdm/workspace/devices?ids=${deviceId}`);
  check(
    workspace.statusCode === 200 && workspace.json().items?.length === 1,
    'Wave 5 workspace projects ingested diagnostic',
  );
  const timeline = await admin('GET', `/v1/admin/mdm/workspace/devices/${deviceId}/timeline`);
  check(
    timeline.statusCode === 200 &&
      timeline.json().items?.some((item) => item.type === 'DIAGNOSTIC'),
    'admin timeline records diagnostic',
  );
  const lostAckRetry = await device('POST', path, first);
  check(
    lostAckRetry.statusCode === 200 &&
      lostAckRetry.json().persisted_at === accepted.json().persisted_at,
    'lost ACK retry returns original receipt',
  );
  check(
    (
      await device('POST', path, {
        ...first,
        events: [
          ['SESSION', start],
          ['POSITION', { ...point, latitude: 14.62 }],
        ].map(([kind, payload]) => ({ kind, payload })),
      })
    ).statusCode === 409,
    'same batch ID cannot change its signed payload digest',
  );
  const duplicate = await device(
    'POST',
    path,
    mixed(clientId, [
      ['SESSION', start],
      ['POSITION', point],
    ]),
  );
  check(
    duplicate.statusCode === 200 && duplicate.json().duplicate_event_ids.length === 2,
    'new batch with original IDs is deduplicated',
  );
  const orphanId = randomUUID();
  const orphanPoint = { ...point, event_id: randomUUID(), client_session_id: orphanId };
  const pending = await device('POST', path, mixed(orphanId, [['POSITION', orphanPoint]]));
  check(
    pending.statusCode === 202 && pending.json().pending_event_ids[0] === orphanPoint.event_id,
    'missing STARTED is pending without ACK',
  );
  check(
    (await pool.query('SELECT 1 FROM position_event WHERE event_id=$1', [orphanPoint.event_id]))
      .rowCount === 0,
    'orphan point not persisted',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const stalePoint = { ...orphanPoint, event_id: randomUUID(), captured_at: iso(-91 * DAY) };
  check(
    (await device('POST', path, mixed(orphanId, [['POSITION', stalePoint]]))).statusCode === 422,
    'unknown session cannot turn a stale event into a permanent 202',
  );
  const futurePoint = { ...orphanPoint, event_id: randomUUID(), captured_at: iso(60_000) };
  check(
    (await device('POST', path, mixed(orphanId, [['POSITION', futurePoint]]))).statusCode === 422,
    'unknown session cannot turn a future event into a permanent 202',
  );
  const foreignAnchor = { ...orphanPoint, event_id: randomUUID(), capture_anchor_id: randomUUID() };
  check(
    (await device('POST', path, mixed(orphanId, [['POSITION', foreignAnchor]]))).statusCode === 422,
    'unknown session still validates its policy anchor',
  );
  check(
    (await device('POST', path, { ...first, batch_id: randomUUID(), device_id: randomUUID() }))
      .statusCode === 403,
    'body device cannot override PoP principal',
  );
  check(
    (
      await device('POST', path, {
        ...first,
        batch_id: randomUUID(),
        installation_id: randomUUID(),
      })
    ).statusCode === 403,
    'foreign installation cannot ingest v2',
  );
  await pool.query('UPDATE gps_device_installation SET retired_at=now() WHERE installation_id=$1', [
    installationId,
  ]);
  check(
    (await device('POST', path, { ...first, batch_id: randomUUID() })).statusCode === 403,
    'retired installation cannot recover an old ACK through v2',
  );
  await pool.query('UPDATE gps_device_installation SET retired_at=NULL WHERE installation_id=$1', [
    installationId,
  ]);
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  await pool.query("UPDATE mdm_binding SET state='REVOKED' WHERE id=$1", [bindingId]);
  check(
    (await device('POST', path, { ...first, batch_id: randomUUID() })).statusCode === 403,
    'revoked MDM binding cannot ingest through v2',
  );
  await pool.query("UPDATE mdm_binding SET state='ACTIVE' WHERE id=$1", [bindingId]);
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  check(
    (
      await device(
        'POST',
        path,
        mixed(clientId, [
          ['SESSION', start],
          ['POSITION', orphanPoint],
        ]),
      )
    ).statusCode === 422,
    'mixed local sessions rejected atomically',
  );
  const stop = {
    ...start,
    event_id: randomUUID(),
    type: 'STOPPED',
    occurred_at: at(snap.server_time, 3000),
    elapsed_realtime_ms: 4000,
    reason_code: 'WINDOW_END',
  };
  const v1Stop = {
    schema_version: 1,
    batch_id: randomUUID(),
    device_id: deviceId,
    installation_id: installationId,
    events: [stop],
  };
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const stopResponse = await device('POST', '/v1/device/gps-session-events/batches', v1Stop);
  if (stopResponse.statusCode !== 200)
    console.error('v1-stop', stopResponse.statusCode, stopResponse.payload);
  check(stopResponse.statusCode === 200, 'v1 session endpoint remains compatible');
  const wrongWindowClient = randomUUID();
  const wrongWindowStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: wrongWindowClient,
    scheduled_session_id: randomUUID(),
    occurred_at: at(snap.server_time, 4000),
    elapsed_realtime_ms: 5000,
  };
  const wrongWindowPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: wrongWindowClient,
    captured_at: at(snap.server_time, 5000),
    elapsed_realtime_ms: 6000,
  };
  check(
    (
      await device(
        'POST',
        path,
        mixed(wrongWindowClient, [
          ['SESSION', wrongWindowStart],
          ['POSITION', wrongWindowPoint],
        ]),
      )
    ).statusCode === 422,
    'wrong scheduled window rejects the entire v2 transaction',
  );
  check(
    (
      await pool.query('SELECT 1 FROM gps_effective_session WHERE client_session_id=$1', [
        wrongWindowClient,
      ])
    ).rowCount === 0,
    'wrong-window STARTED leaves no session',
  );
  const badClient = randomUUID();
  const badStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: badClient,
    occurred_at: at(snap.server_time, 4000),
    elapsed_realtime_ms: 5000,
  };
  const badPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: badClient,
    session_id: randomUUID(),
    captured_at: at(snap.server_time, 5000),
    elapsed_realtime_ms: 6000,
  };
  const rolledBack = await device(
    'POST',
    path,
    mixed(badClient, [
      ['SESSION', badStart],
      ['POSITION', badPoint],
    ]),
  );
  check(
    rolledBack.statusCode === 422 &&
      rolledBack.json().invalid_event_ids.includes(badPoint.event_id),
    'invalid canonical link rolls back combined batch',
  );
  check(
    (
      await pool.query('SELECT 1 FROM gps_effective_session WHERE client_session_id=$1', [
        badClient,
      ])
    ).rowCount === 0,
    'rollback removes started session',
  );
  check(
    (await pool.query('SELECT 1 FROM gps_mixed_batch_receipt WHERE batch_id=$1', [first.batch_id]))
      .rowCount === 1,
    'receipt exists only for committed batch',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const legacyClient = randomUUID();
  const legacyStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: legacyClient,
    occurred_at: at(snap.server_time, 7000),
    elapsed_realtime_ms: 8000,
  };
  const legacyPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: legacyClient,
    captured_at: at(snap.server_time, 8000),
    elapsed_realtime_ms: 9000,
  };
  const legacyV1Point = {
    schema_version: 1,
    batch_id: randomUUID(),
    device_id: deviceId,
    installation_id: installationId,
    events: [legacyPoint],
  };
  check(
    (await device('POST', '/v1/device/locations/batches', legacyV1Point)).statusCode === 202,
    'existing v1 buffer waits for STARTED',
  );
  check(
    (
      await device(
        'POST',
        path,
        mixed(legacyClient, [
          ['SESSION', legacyStart],
          ['POSITION', legacyPoint],
        ]),
      )
    ).statusCode === 200,
    'v2 reconciles a pending v1 position in one commit',
  );
  const legacyReplayed = await device('POST', '/v1/device/locations/batches', legacyV1Point);
  check(
    legacyReplayed.statusCode === 200 &&
      legacyReplayed.json().duplicate_event_ids.includes(legacyPoint.event_id),
    'v1 buffer replay receives exact duplicate ACK after v2 reconciliation',
  );
  const legacyStop = {
    ...legacyStart,
    event_id: randomUUID(),
    type: 'STOPPED',
    occurred_at: at(snap.server_time, 9000),
    elapsed_realtime_ms: 10000,
    reason_code: 'WINDOW_END',
  };
  check(
    (
      await device('POST', '/v1/device/gps-session-events/batches', {
        ...v1Stop,
        batch_id: randomUUID(),
        events: [legacyStop],
      })
    ).statusCode === 200,
    'reconciled legacy session closes before the next session',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const faultClient = randomUUID();
  const faultStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: faultClient,
    occurred_at: at(snap.server_time, 10000),
    elapsed_realtime_ms: 11000,
  };
  const faultPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: faultClient,
    captured_at: at(snap.server_time, 11000),
    elapsed_realtime_ms: 12000,
  };
  const faultBatch = mixed(faultClient, [
    ['SESSION', faultStart],
    ['POSITION', faultPoint],
  ]);
  await pool.query(`CREATE FUNCTION gps_test_fail_v2_position() RETURNS trigger
    LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_position_failure'; END $$`);
  await pool.query(`CREATE TRIGGER gps_test_fail_v2_position BEFORE INSERT ON position_event
    FOR EACH ROW EXECUTE FUNCTION gps_test_fail_v2_position()`);
  let faultResponse;
  try {
    faultResponse = await device('POST', path, faultBatch);
  } finally {
    await pool.query('DROP TRIGGER gps_test_fail_v2_position ON position_event');
    await pool.query('DROP FUNCTION gps_test_fail_v2_position()');
  }
  check(faultResponse.statusCode >= 500, 'database position failure reaches a sanitized 5xx');
  check(
    (
      await pool.query('SELECT 1 FROM gps_effective_session WHERE client_session_id=$1', [
        faultClient,
      ])
    ).rowCount === 0,
    'database failure rolls back STARTED',
  );
  check(
    (
      await pool.query('SELECT 1 FROM gps_mixed_batch_receipt WHERE batch_id=$1', [
        faultBatch.batch_id,
      ])
    ).rowCount === 0,
    'database failure leaves no ACK receipt',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const concurrentClient = randomUUID();
  const concurrentStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: concurrentClient,
    occurred_at: at(snap.server_time, 10000),
    elapsed_realtime_ms: 11000,
  };
  const concurrentPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: concurrentClient,
    captured_at: at(snap.server_time, 11000),
    elapsed_realtime_ms: 12000,
  };
  const concurrentBatch = mixed(concurrentClient, [
    ['POSITION', concurrentPoint],
    ['SESSION', concurrentStart],
  ]);
  const concurrent = await Promise.all([
    device('POST', path, concurrentBatch),
    device('POST', path, concurrentBatch),
  ]);
  check(
    concurrent.every((response) => response.statusCode === 200),
    'concurrent identical batches both ACK',
  );
  check(
    concurrent[0].json().persisted_at === concurrent[1].json().persisted_at,
    'concurrent retry shares receipt',
  );
  check(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_effective_session WHERE client_session_id=$1',
        [concurrentClient],
      )
    ).rows[0].n === 1,
    'concurrency creates one session',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  await pool.query('UPDATE gps_scheduled_session SET start_at=$2 WHERE id=$1', [
    scheduledId,
    at(snap.server_time, -10 * 60_000),
  ]);
  async function historicalWindow(anchorAt, beginAt, endAt) {
    const windowId = randomUUID(),
      anchorId = randomUUID();
    await pool.query(
      `INSERT INTO gps_scheduled_session
      (id,device_id,policy_id,revision,assignment_version,local_date,start_at,end_at,state)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'SCHEDULED')`,
      [
        windowId,
        deviceId,
        snap.policy_id,
        snap.policy_revision,
        snap.assignment_version,
        beginAt.slice(0, 10),
        beginAt,
        endAt,
      ],
    );
    await pool.query(
      `INSERT INTO gps_policy_delivery
      (capture_anchor_id,device_id,installation_id,assignment_version,server_time,
       offline_not_after,health_mdm_binding_id,health_tenant_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        anchorId,
        deviceId,
        installationId,
        snap.assignment_version,
        anchorAt,
        endAt,
        bindingId,
        'tenant-a',
      ],
    );
    return { windowId, anchorId };
  }
  const oldAnchorAt = at(snap.server_time, -30 * 60_000);
  const oldStartAt = at(snap.server_time, -25 * 60_000);
  const oldPointAt = at(snap.server_time, -24 * 60_000);
  const oldWindow = await historicalWindow(
    oldAnchorAt,
    oldAnchorAt,
    at(snap.server_time, -20 * 60_000),
  );
  const oldClient = randomUUID(),
    oldBoot = randomUUID();
  const oldStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: oldClient,
    scheduled_session_id: oldWindow.windowId,
    occurred_at: oldStartAt,
    boot_id: oldBoot,
    capture_anchor_id: oldWindow.anchorId,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 301000,
  };
  const oldPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: oldClient,
    captured_at: oldPointAt,
    boot_id: oldBoot,
    capture_anchor_id: oldWindow.anchorId,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 361000,
  };
  const delayed = await device(
    'POST',
    path,
    mixed(oldClient, [
      ['SESSION', oldStart],
      ['POSITION', oldPoint],
    ]),
  );
  check(
    delayed.statusCode === 200,
    'delayed older session is reconciled after a newer open session',
  );
  check(
    (
      await pool.query('SELECT state FROM gps_effective_session WHERE client_session_id=$1', [
        oldClient,
      ])
    ).rows[0]?.state === 'UNKNOWN_END',
    'older nonoverlapping session has an explicit unknown end',
  );
  check(
    (
      await pool.query('SELECT count(*)::int AS n FROM position_event WHERE event_id=$1', [
        oldPoint.event_id,
      ])
    ).rows[0].n === 1,
    'older position retains its own canonical session',
  );
  const overlapAnchorAt = at(snap.server_time, -5 * 60_000);
  const overlapWindow = await historicalWindow(
    overlapAnchorAt,
    overlapAnchorAt,
    at(snap.server_time, 30_000),
  );
  const overlapClient = randomUUID(),
    overlapBoot = randomUUID();
  const overlapStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: overlapClient,
    scheduled_session_id: overlapWindow.windowId,
    occurred_at: at(snap.server_time, -2 * 60_000),
    boot_id: overlapBoot,
    capture_anchor_id: overlapWindow.anchorId,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 181000,
  };
  const overlapPoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: overlapClient,
    captured_at: at(snap.server_time, -60_000),
    boot_id: overlapBoot,
    capture_anchor_id: overlapWindow.anchorId,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 241000,
  };
  check(
    (
      await device(
        'POST',
        path,
        mixed(overlapClient, [
          ['SESSION', overlapStart],
          ['POSITION', overlapPoint],
        ]),
      )
    ).statusCode === 409,
    'overlapping older session cannot be reconciled after a newer start',
  );
  check(
    (
      await pool.query('SELECT 1 FROM gps_effective_session WHERE client_session_id=$1', [
        overlapClient,
      ])
    ).rowCount === 0,
    'overlapping conflict leaves no canonical session',
  );
  const offlineResponse = await device('GET', '/v2/device/config');
  check(offlineResponse.statusCode === 200, 'authenticated v2 recurring policy');
  const offline = offlineResponse.json();
  check(
    offline.schema_version === 2 &&
      offline.authorization_until &&
      offline.assignment_start &&
      offline.policy?.exceptions,
    'explicit offline bounds and recurrent policy delivered',
  );
  const offlineClient = randomUUID(),
    offlineBoot = randomUUID();
  const tomorrow = at(offline.server_time, DAY);
  const futureScheduled = await pool.query(
    `SELECT id FROM gps_scheduled_session WHERE device_id=$1 AND assignment_version=$2
       AND start_at<=$3 AND $3<end_at AND state='SCHEDULED'`,
    [deviceId, offline.assignment_version, tomorrow],
  );
  check(
    futureScheduled.rowCount === 1,
    'future offline journey was materialized before revocation',
  );
  const revokedPolicy = await admin(
    'POST',
    `/v1/admin/gps-policies/${policyId}/revoke`,
    { reason: 'Synthetic deferred offline revocation' },
    published.headers.etag,
  );
  check(revokedPolicy.statusCode === 200, 'admin revocation succeeds after v2 delivery');
  check(
    (
      await pool.query('SELECT state FROM gps_scheduled_session WHERE id=$1', [
        futureScheduled.rows[0].id,
      ])
    ).rows[0]?.state === 'CANCELLED',
    'future materialized session remains operationally cancelled',
  );
  eventClock.at = Date.parse(tomorrow) + 10_000;
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const offlineStart = {
    ...start,
    event_id: randomUUID(),
    client_session_id: offlineClient,
    scheduled_session_id: randomUUID(),
    occurred_at: at(tomorrow, 1000),
    assignment_version: offline.assignment_version,
    capture_anchor_id: offline.capture_anchor_id,
    boot_id: offlineBoot,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 2000,
  };
  const offlinePoint = {
    ...point,
    event_id: randomUUID(),
    client_session_id: offlineClient,
    captured_at: at(tomorrow, 2000),
    assignment_version: offline.assignment_version,
    capture_anchor_id: offline.capture_anchor_id,
    boot_id: offlineBoot,
    anchor_elapsed_realtime_ms: 1000,
    elapsed_realtime_ms: 3000,
  };
  const v3Path = '/v3/device/gps/batches';
  const offlineBatch = mixed(offlineClient, [
    ['SESSION', offlineStart],
    ['POSITION', offlinePoint],
  ]);
  offlineBatch.schema_version = 3;
  check(
    (await app.inject({ method: 'POST', url: v3Path, payload: offlineBatch })).statusCode === 401,
    'v3 retains device authentication',
  );
  const offlineAck = await device('POST', v3Path, offlineBatch);
  if (offlineAck.statusCode !== 200)
    console.error('v3-offline', offlineAck.statusCode, offlineAck.payload);
  check(
    offlineAck.statusCode === 200 && offlineAck.json().accepted_event_ids.length === 2,
    'previously delivered offline policy commits STARTED and point after deferred revocation',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const compactPoint = {
    ...offlinePoint,
    event_id: randomUUID(),
    captured_at: at(tomorrow, 3000),
    elapsed_realtime_ms: 4000,
  };
  const compactBatch = {
    schema_version: 4,
    batch_id: randomUUID(),
    device_id: deviceId,
    installation_id: installationId,
    client_session_id: offlineClient,
    assignment_version: offline.assignment_version,
    entries: [
      [
        0,
        [
          compactPoint.event_id,
          compactPoint.captured_at,
          compactPoint.latitude,
          compactPoint.longitude,
          compactPoint.accuracy_m,
          compactPoint.boot_id,
          compactPoint.anchor_elapsed_realtime_ms,
          compactPoint.elapsed_realtime_ms,
          compactPoint.capture_anchor_id,
        ],
      ],
    ],
  };
  const v4Path = '/v4/device/gps/batches';
  check(
    (await app.inject({ method: 'POST', url: v4Path, payload: compactBatch })).statusCode === 401,
    'v4 requires device authentication',
  );
  const compactAck = await device('POST', v4Path, compactBatch);
  if (compactAck.statusCode !== 200)
    console.error('v4-compact', compactAck.statusCode, compactAck.payload);
  check(
    compactAck.statusCode === 200 &&
      compactAck.json().accepted_event_ids[0] === compactPoint.event_id,
    'v4 accepts original offline position ID',
  );
  const combinedAlive = {
    ...diagnostic,
    sequence: 2,
    signal_kind: 'ALIVE',
    gps: { ...diagnostic.gps, provider_recovery_state: 'RECOVERING' },
  };
  const combinedBatch = { ...compactBatch, diagnostic_snapshot: combinedAlive };
  const loopback = await app.listen({ host: '127.0.0.1', port: 0 });
  let measuredHttpRequests = 0;
  async function deviceHttp(method, path, payload) {
    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = randomBytes(16).toString('base64url');
    const proof = requestProofBytes({
      method,
      absolutePath: path,
      bodySha256: sha(body).toString('base64url'),
      tokenSha256: sha(token).toString('base64url'),
      timestamp,
      nonce,
      keyId,
    });
    measuredHttpRequests++;
    const response = await fetch(`${loopback}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'x-geops-key-id': keyId,
        'x-geops-timestamp': timestamp,
        'x-geops-nonce': nonce,
        'x-geops-signature': sign('sha256', proof, pair.privateKey).toString('base64url'),
        'content-type': 'application/json',
      },
      body,
    });
    const text = await response.text();
    return { statusCode: response.status, json: () => JSON.parse(text), payload: text };
  }
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const beforeCombined = measuredHttpRequests;
  const combinedAck = await deviceHttp('POST', v4Path, combinedBatch);
  if (combinedAck.statusCode !== 200 || !combinedAck.json().diagnostic_ack)
    console.error('combined-alive', combinedAck.statusCode, combinedAck.payload);
  check(
    combinedAck.statusCode === 200 &&
      [
        ...combinedAck.json().accepted_event_ids,
        ...combinedAck.json().duplicate_event_ids,
      ].includes(compactPoint.event_id) &&
      combinedAck.json().diagnostic_ack?.snapshot_id,
    'one authenticated v4 request returns independent GPS and Alive receipts',
  );
  check(
    measuredHttpRequests - beforeCombined === 1,
    'combined GPS and Alive use one actual loopback HTTP request',
  );
  check(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM device_diagnostic_snapshot WHERE installation_id=$1 AND sequence=2',
        [installationId],
      )
    ).rows[0].n === 1,
    'combined Alive has one durable diagnostic receipt',
  );
  const combinedReplay = await deviceHttp('POST', v4Path, combinedBatch);
  check(
    combinedReplay.statusCode === 200 &&
      combinedReplay.json().diagnostic_ack?.duplicate === true &&
      combinedReplay.json().persisted_at === combinedAck.json().persisted_at,
    'lost combined response replays both independent receipts idempotently',
  );
  const malformedAlive = await device('POST', v4Path, {
    ...compactBatch,
    diagnostic_snapshot: { ...combinedAlive, sequence: 3, gps: {} },
  });
  check(
    malformedAlive.statusCode === 200 &&
      malformedAlive.json().diagnostic_error === 'invalid_diagnostic' &&
      [
        ...malformedAlive.json().accepted_event_ids,
        ...malformedAlive.json().duplicate_event_ids,
      ].includes(compactPoint.event_id),
    'malformed Alive cannot remove or block an otherwise valid GPS ACK',
  );
  const baselineAlive = { ...combinedAlive, sequence: 3 };
  const beforeSeparate = measuredHttpRequests;
  const baselineGpsAck = await deviceHttp('POST', v4Path, compactBatch);
  const baselineAliveAck = await deviceHttp(
    'POST',
    '/v1/device/diagnostics/snapshots',
    baselineAlive,
  );
  check(
    baselineGpsAck.statusCode === 200 &&
      baselineAliveAck.statusCode === 201 &&
      measuredHttpRequests - beforeSeparate === 2,
    'equivalent separate GPS and Alive require two actual loopback HTTP requests',
  );
  console.log(
    `W4_R2_HTTP separate_requests=2 combined_requests=1 ` +
      `separate_json_bytes=${Buffer.byteLength(JSON.stringify(compactBatch)) + Buffer.byteLength(JSON.stringify(baselineAlive))} ` +
      `combined_json_bytes=${Buffer.byteLength(JSON.stringify(combinedBatch))}`,
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const pendingGpsId = randomUUID();
  const partialCombined = {
    ...compactBatch,
    batch_id: randomUUID(),
    client_session_id: randomUUID(),
    entries: [[0, [pendingGpsId, ...compactBatch.entries[0][1].slice(1)]]],
    diagnostic_snapshot: { ...combinedAlive, sequence: 4 },
  };
  const partialCombinedAck = await deviceHttp('POST', v4Path, partialCombined);
  check(
    partialCombinedAck.statusCode === 202 &&
      partialCombinedAck.json().pending_event_ids.includes(pendingGpsId) &&
      partialCombinedAck.json().diagnostic_ack?.snapshot_id,
    'partial combined response ACKs Alive while retaining pending GPS ID',
  );
  check(
    (
      await pool.query('SELECT count(*)::int AS n FROM position_event WHERE event_id=$1', [
        pendingGpsId,
      ])
    ).rows[0].n === 0,
    'pending GPS has no false persisted row after independent Alive ACK',
  );
  const unauthorizedEvidenceId = randomUUID();
  const unauthorizedEvidence = {
    ...compactBatch,
    batch_id: randomUUID(),
    entries: [[2, [unauthorizedEvidenceId, ...compactBatch.entries[0][1].slice(1)]]],
  };
  const evidenceRejection = await device('POST', v4Path, unauthorizedEvidence);
  check(
    evidenceRejection.statusCode === 422 &&
      evidenceRejection.json().invalid_event_ids.includes(unauthorizedEvidenceId),
    'tag 2 cannot relabel a non-Corporate policy delivery',
  );
  check(
    (
      await pool.query('SELECT 1 FROM gps_compact_commercial_evidence WHERE event_id=$1', [
        unauthorizedEvidenceId,
      ])
    ).rowCount === 0,
    'rejected tag 2 has no commercial row',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const mixedV4 = {
    ...compactBatch,
    batch_id: randomUUID(),
    entries: [
      [
        1,
        {
          event_id: offlineStart.event_id,
          scheduled_session_id: offlineStart.scheduled_session_id,
          type: offlineStart.type,
          occurred_at: offlineStart.occurred_at,
          boot_id: offlineStart.boot_id,
          elapsed_realtime_ms: offlineStart.elapsed_realtime_ms,
          anchor_elapsed_realtime_ms: offlineStart.anchor_elapsed_realtime_ms,
          capture_anchor_id: offlineStart.capture_anchor_id,
          reason_code: offlineStart.reason_code,
        },
      ],
      [
        0,
        [
          offlinePoint.event_id,
          offlinePoint.captured_at,
          offlinePoint.latitude,
          offlinePoint.longitude,
          offlinePoint.accuracy_m,
          offlinePoint.boot_id,
          offlinePoint.anchor_elapsed_realtime_ms,
          offlinePoint.elapsed_realtime_ms,
          offlinePoint.capture_anchor_id,
        ],
      ],
    ],
  };
  const mixedV4Replay = await device('POST', v4Path, mixedV4);
  check(
    mixedV4Replay.statusCode === 200 &&
      mixedV4Replay.json().duplicate_event_ids.includes(offlineStart.event_id) &&
      mixedV4Replay.json().duplicate_event_ids.includes(offlinePoint.event_id),
    'v4 session and position preserve v3 per-event digests',
  );
  const compactStored = (
    await pool.query(
      `SELECT captured_at, ST_Y(geom::geometry) AS latitude,
       ST_X(geom::geometry) AS longitude, accuracy_m, boot_id,
       anchor_elapsed_realtime_ms, elapsed_realtime_ms, capture_anchor_id
     FROM position_event WHERE event_id=$1`,
      [compactPoint.event_id],
    )
  ).rows[0];
  check(
    compactStored &&
      new Date(compactStored.captured_at).toISOString() === compactPoint.captured_at &&
      Number(compactStored.latitude) === compactPoint.latitude &&
      Number(compactStored.longitude) === compactPoint.longitude &&
      Number(compactStored.accuracy_m) === compactPoint.accuracy_m &&
      compactStored.boot_id === compactPoint.boot_id &&
      Number(compactStored.anchor_elapsed_realtime_ms) ===
        compactPoint.anchor_elapsed_realtime_ms &&
      Number(compactStored.elapsed_realtime_ms) === compactPoint.elapsed_realtime_ms &&
      compactStored.capture_anchor_id === compactPoint.capture_anchor_id,
    'v4 persists exact position values used by v3',
  );
  const compactReplay = await device('POST', v4Path, compactBatch);
  check(
    compactReplay.statusCode === 200 &&
      compactReplay.json().persisted_at === compactAck.json().persisted_at,
    'v4 lost ACK retry keeps original receipt',
  );
  check(
    (
      await device('POST', v4Path, {
        ...compactBatch,
        entries: [
          [
            0,
            [
              ...compactBatch.entries[0][1].slice(0, 2),
              14.62,
              ...compactBatch.entries[0][1].slice(3),
            ],
          ],
        ],
      })
    ).statusCode === 409,
    'v4 cannot mutate a signed batch after ACK',
  );
  check(
    (await app.inject({ method: 'POST', url: `${v4Path}?debug=1`, payload: compactBatch }))
      .statusCode === 400,
    'v4 rejects query strings before proof verification',
  );
  check(
    (
      await device('POST', v4Path, {
        ...compactBatch,
        batch_id: randomUUID(),
        device_id: randomUUID(),
      })
    ).statusCode === 403,
    'v4 body cannot override authenticated device identity',
  );
  check(
    (
      await device('POST', v4Path, {
        ...compactBatch,
        batch_id: randomUUID(),
        entries: [
          [
            0,
            [...compactBatch.entries[0][1].slice(0, 2), 91, ...compactBatch.entries[0][1].slice(3)],
          ],
        ],
      })
    ).statusCode === 422,
    'v4 rejects invalid coordinates before persistence',
  );
  check(
    (
      await pool.query('SELECT state FROM gps_scheduled_session WHERE id=$1', [
        futureScheduled.rows[0].id,
      ])
    ).rows[0]?.state === 'CANCELLED',
    'historical ingest never reactivates the cancelled scheduled session',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const replay = await device('POST', v3Path, offlineBatch);
  check(
    replay.statusCode === 200 && replay.json().persisted_at === offlineAck.json().persisted_at,
    'v3 lost ACK retry returns exact receipt',
  );
  check(
    (
      await pool.query('SELECT time_evidence FROM position_event WHERE event_id=$1', [
        offlinePoint.event_id,
      ])
    ).rows[0]?.time_evidence === 'DEVICE_CLOCK_OFFLINE_V2',
    'offline point retains weaker clock provenance',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const delayedPoint = {
    ...offlinePoint,
    event_id: randomUUID(),
    captured_at: at(tomorrow, 2500),
    elapsed_realtime_ms: 3500,
  };
  const falsePoint = {
    ...offlinePoint,
    event_id: randomUUID(),
    captured_at: at(tomorrow, 3000),
    elapsed_realtime_ms: 200_000,
  };
  const falseBatch = {
    ...offlineBatch,
    batch_id: randomUUID(),
    events: [
      { kind: 'POSITION', payload: delayedPoint },
      { kind: 'POSITION', payload: falsePoint },
    ],
  };
  const driftRejection = await device('POST', v3Path, falseBatch);
  check(
    driftRejection.statusCode === 422 &&
      driftRejection.json().invalid_event_ids.includes(falsePoint.event_id),
    'v3 validates every observation against the same boot clock and rejects drift',
  );
  check(
    (
      await pool.query('SELECT 1 FROM position_event WHERE event_id=ANY($1::uuid[])', [
        [falsePoint.event_id, delayedPoint.event_id],
      ])
    ).rowCount === 0,
    'an invalid offline point rolls back the valid point in the same batch',
  );
  const rebootClient = randomUUID(),
    rebootBoot = randomUUID();
  const afterReboot = at(offline.server_time, 2 * DAY);
  eventClock.at = Date.parse(afterReboot) + DAY + 60_000;
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  const rebootStart = {
    ...offlineStart,
    event_id: randomUUID(),
    client_session_id: rebootClient,
    boot_id: rebootBoot,
    occurred_at: at(afterReboot, 1000),
    elapsed_realtime_ms: 6000,
    anchor_elapsed_realtime_ms: 5000,
  };
  const rebootPoint = {
    ...offlinePoint,
    event_id: randomUUID(),
    client_session_id: rebootClient,
    boot_id: rebootBoot,
    captured_at: at(afterReboot, 2000),
    elapsed_realtime_ms: 7000,
    anchor_elapsed_realtime_ms: 5000,
  };
  const rebootBatch = mixed(rebootClient, [
    ['SESSION', rebootStart],
    ['POSITION', rebootPoint],
  ]);
  rebootBatch.schema_version = 3;
  const rebootAck = await device('POST', v3Path, rebootBatch);
  if (rebootAck.statusCode !== 200)
    console.error('v3-reboot', rebootAck.statusCode, rebootAck.payload);
  check(
    rebootAck.statusCode === 200 && rebootAck.json().accepted_event_ids.length === 2,
    'new boot and later offline journey can be uploaded after another day',
  );
  check(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_offline_boot_clock WHERE capture_anchor_id=$1',
        [offline.capture_anchor_id],
      )
    ).rows[0].n === 2,
    'separate boot clocks are recorded against the same policy delivery',
  );
  const delayedAck = await device('POST', v3Path, {
    ...offlineBatch,
    batch_id: randomUUID(),
    events: [{ kind: 'POSITION', payload: delayedPoint }],
  });
  check(
    eventClock.at - Date.parse(delayedPoint.captured_at) > 2 * DAY &&
      delayedAck.statusCode === 200 &&
      delayedAck.json().accepted_event_ids.includes(delayedPoint.event_id),
    'the protocol accepts a pending fix more than 48 hours old after another session starts',
  );
  check(
    (
      await pool.query('SELECT captured_at FROM position_event WHERE event_id=$1', [
        delayedPoint.event_id,
      ])
    ).rows[0]?.captured_at.toISOString() === delayedPoint.captured_at,
    'the recovered fix retains its original timestamp',
  );
  const wrongPolicyPoint = {
    ...rebootPoint,
    event_id: randomUUID(),
    assignment_version: rebootPoint.assignment_version + 1,
  };
  check(
    (
      await device('POST', v3Path, {
        ...rebootBatch,
        batch_id: randomUUID(),
        events: [{ kind: 'POSITION', payload: wrongPolicyPoint }],
      })
    ).statusCode === 422,
    'offline upload cannot cross assignment versions',
  );
  eventClock.at = Date.parse(offline.authorization_until) + DAY;
  const expiredPoint = {
    ...rebootPoint,
    event_id: randomUUID(),
    captured_at: at(offline.authorization_until, 1000),
    elapsed_realtime_ms: 8000,
  };
  check(
    (
      await device('POST', v3Path, {
        ...rebootBatch,
        batch_id: randomUUID(),
        events: [{ kind: 'POSITION', payload: expiredPoint }],
      })
    ).statusCode === 422,
    'v3 never extends the delivered authorization beyond its explicit end',
  );
  await pool.query('DELETE FROM gps_event_request_quota WHERE device_id=$1', [deviceId]);
  await pool.query("UPDATE mdm_binding SET state='REVOKED' WHERE id=$1", [bindingId]);
  check(
    (await device('POST', v3Path, { ...offlineBatch, batch_id: randomUUID() })).statusCode === 403,
    'v3 cannot replay an old receipt after current binding revocation',
  );
  await pool.query("UPDATE mdm_binding SET state='ACTIVE' WHERE id=$1", [bindingId]);
  console.log(`gps-mixed integration PASS: ${checks} assertions`);
} finally {
  await app.close();
  await pool.end();
}

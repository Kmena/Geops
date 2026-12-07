// Run only against a fresh disposable geops_verify_* PostGIS database.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID, sign, verify } from 'node:crypto';
import pg from 'pg';
import { applyMigrations } from '../src/db/migration-manager.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { DeviceRepository } from '../src/device-identity/repository.ts';
import { EnrollmentService } from '../src/device-identity/enrollment.ts';
import { enrollmentBytes } from '../src/device-identity/crypto.ts';
import { MdmInventoryService } from '../src/mdm/inventory.ts';
import { resolveGpsDeviceScope } from '../src/gps-device-scope.ts';
import { GpsDeviceConfigService } from '../src/gps-device-config.ts';
import { GpsAdministrationService } from '../src/gps-administration.ts';
import { GpsEventService } from '../src/gps-event-service.ts';
import { GpsPolicyService } from '../src/gps-policy-service.ts';
import { GpsContinuityMonitor } from '../src/gps-continuity-monitor.ts';
import { parseGpsV4Envelope } from '../src/gps-event-contracts.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic DB required');
const pool = new pg.Pool({ connectionString: url });
try {
  assert.equal((await applyMigrations(pool)).length, 46);
  const auth = new AdminAuthService(pool, {
    sessionKey: Buffer.alloc(32, 11),
    csrfKey: Buffer.alloc(32, 12),
    allowedOrigins: ['https://geops.example.invalid'],
  });
  const admin = await auth.bootstrap('managed@test.invalid', 'synthetic-password-12345678');
  await pool.query(
    "INSERT INTO admin_permission(admin_id,permission,granted_by,reason) VALUES($1,'gps.installation.manage',$1,'Synthetic managed enrollment')",
    [admin],
  );
  await pool.query(
    "INSERT INTO admin_permission(admin_id,permission,granted_by,reason) VALUES($1,'gps.policy.assign',$1,'Synthetic managed authorization')",
    [admin],
  );
  await pool.query(
    "INSERT INTO geops_operating_tenant(tenant_id,established_by,audit_ref) VALUES('synthetic',$1,$2)",
    [admin, randomUUID()],
  );
  for (const table of ['gps_data_tenant_access', 'gps_health_tenant_access'])
    await pool.query(
      `INSERT INTO ${table}(admin_id,tenant_id,granted_by,reason) VALUES($1,'synthetic',$1,'Synthetic managed enrollment')`,
      [admin],
    );
  const repository = new DeviceRepository(pool);
  const draft = await repository.createDraft('Poco MDM', admin);
  const mdmId = '9007199254740995123';
  await pool.query(
    `INSERT INTO mdm_inventory_device(provider,region,customer_id,mdm_device_id,platform,
       status,removed,last_seen_at) VALUES('manageengine','com','12345',$1,'android','managed',false,now())`,
    [mdmId],
  );
  const inventory = new MdmInventoryService(
    pool,
    {
      listDevices: async () => {
        throw new Error('not used');
      },
      getDevice: async () => null,
    },
    { region: 'com', customerId: '12345' },
  );
  const enrollment = new EnrollmentService(pool, repository, Buffer.alloc(32, 42));
  await assert.rejects(
    enrollment.issueInvitation(draft.id, draft.mdm_binding_id, 'managed_configuration', admin),
    { code: 'mdm_device_unavailable' },
  );
  await inventory.link(draft.id, mdmId, admin, randomUUID());
  const invitation = await enrollment.issueInvitation(
    draft.id,
    draft.mdm_binding_id,
    'managed_configuration',
    admin,
  );
  assert.equal(invitation.managed_configuration?.mdm_device_id, mdmId);
  assert.equal(invitation.managed_configuration?.invitation_secret, invitation.invitation_secret);
  assert.ok(Date.parse(invitation.expires_at) > Date.now() + 23 * 3_600_000);
  const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = Buffer.from(key.publicKey.export({ format: 'der', type: 'spki' }));
  const clientNonce = randomBytes(16).toString('base64url');
  await assert.rejects(
    enrollment.claim({
      invitation_id: invitation.invitation_id,
      invitation_secret: invitation.invitation_secret,
      geops_device_id: draft.id,
      mdm_device_id: '9999999',
      public_key_spki: spki.toString('base64url'),
      client_nonce: clientNonce,
    }),
    { code: 'binding_mismatch' },
  );
  const claim = await enrollment.claim({
    invitation_id: invitation.invitation_id,
    invitation_secret: invitation.invitation_secret,
    geops_device_id: draft.id,
    mdm_device_id: mdmId,
    public_key_spki: spki.toString('base64url'),
    client_nonce: clientNonce,
  });
  const proof = enrollmentBytes({
    claimId: claim.claim_id,
    challengeId: claim.challenge_id,
    challenge: claim.challenge,
    deviceId: draft.id,
    mdmDeviceId: mdmId,
    spki,
    nonce: clientNonce,
  });
  const activated = await enrollment.prove(
    claim.claim_id,
    claim.challenge_id,
    sign('sha256', proof, key.privateKey).toString('base64url'),
  );
  assert.equal(activated.status, 'ACTIVE');
  assert.ok(activated.key_id && activated.installation_id);
  assert.equal(
    (await pool.query('SELECT status FROM geops_device WHERE id=$1', [draft.id])).rows[0].status,
    'ACTIVE',
  );
  assert.equal(
    (
      await pool.query('SELECT status FROM device_invitation WHERE id=$1', [
        invitation.invitation_id,
      ])
    ).rows[0].status,
    'CONSUMED',
  );
  const db = await pool.connect();
  try {
    const scope = await resolveGpsDeviceScope(db, draft.id, activated.installation_id);
    assert.equal(scope.tenantId, 'synthetic');
    assert.equal(scope.bindingId, null);
  } finally {
    db.release();
  }
  await assert.rejects(
    enrollment.claim({
      invitation_id: invitation.invitation_id,
      invitation_secret: invitation.invitation_secret,
      geops_device_id: draft.id,
      mdm_device_id: mdmId,
      public_key_spki: spki.toString('base64url'),
      client_nonce: clientNonce,
    }),
    { code: 'invitation_consumed' },
  );
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_mdm_continuous_authorization WHERE device_id=$1 AND revoked_at IS NULL',
        [draft.id],
      )
    ).rows[0].n,
    0,
  );
  const authority = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let corporateConfigTime = Date.now();
  const config = new GpsDeviceConfigService(
    pool,
    () => new Date(corporateConfigTime),
    authority.privateKey.export({ format: 'pem', type: 'pkcs8' }),
  );
  const principal = { deviceId: draft.id, keyId: activated.key_id, sessionId: randomUUID() };
  const v2 = await config.snapshot(principal, randomUUID(), 2);
  assert.equal(v2.active, false, 'MDM enrollment alone does not authorize continuous capture');
  assert.equal(v2.ownership, 'UNVERIFIED');
  assert.equal(v2.tracking_mode, 'OFF');
  const v1 = await config.snapshot(principal, randomUUID(), 1);
  assert.equal(v1.active, false);

  const second = await repository.createDraft('Poco MDM revocado', admin);
  const secondMdm = '9007199254740995124';
  await pool.query(
    `INSERT INTO mdm_inventory_device(provider,region,customer_id,mdm_device_id,platform,
       status,removed,last_seen_at) VALUES('manageengine','com','12345',$1,'android','managed',false,now())`,
    [secondMdm],
  );
  await inventory.link(second.id, secondMdm, admin, randomUUID());
  const pending = await enrollment.issueInvitation(
    second.id,
    second.mdm_binding_id,
    'managed_configuration',
    admin,
  );
  const secondNonce = randomBytes(16).toString('base64url');
  const secondClaim = await enrollment.claim({
    invitation_id: pending.invitation_id,
    invitation_secret: pending.invitation_secret,
    geops_device_id: second.id,
    mdm_device_id: secondMdm,
    public_key_spki: spki.toString('base64url'),
    client_nonce: secondNonce,
  });
  await inventory.unlink(second.id, admin, randomUUID());
  const secondProof = enrollmentBytes({
    claimId: secondClaim.claim_id,
    challengeId: secondClaim.challenge_id,
    challenge: secondClaim.challenge,
    deviceId: second.id,
    mdmDeviceId: secondMdm,
    spki,
    nonce: secondNonce,
  });
  await assert.rejects(
    enrollment.prove(
      secondClaim.claim_id,
      secondClaim.challenge_id,
      sign('sha256', secondProof, key.privateKey).toString('base64url'),
    ),
    { code: 'mdm_device_unavailable' },
  );
  assert.equal(
    (await pool.query('SELECT status FROM geops_device WHERE id=$1', [second.id])).rows[0].status,
    'INVITED',
  );

  const authorized = await repository.createDraft('Moto corporativo autorizado', admin);
  const authorizedMdmId = '9007199254740995125';
  await pool.query(
    `INSERT INTO mdm_inventory_device(provider,region,customer_id,mdm_device_id,platform,
       status,removed,last_seen_at) VALUES('manageengine','com','12345',$1,'android','managed',false,now())`,
    [authorizedMdmId],
  );
  await inventory.link(authorized.id, authorizedMdmId, admin, randomUUID());
  const policies = new GpsPolicyService(pool);
  const gpsAdmin = new GpsAdministrationService(pool, policies);
  const approval = await gpsAdmin.setTrackingAuthorization(admin, randomUUID(), authorized.id, 0, {
    ownership: 'CORPORATE_MANAGED',
    valid_until: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    privacy_notice_at: new Date(Date.now() - 86_400_000).toISOString(),
    authorization_basis: 'Synthetic corporate physical test approval',
    evidence_ref: 'SYNTHETIC-MOTO-APPROVAL-001',
    reason: 'Prepare corporate MDM tracking before installation',
  });
  assert.equal(approval.tracking_authorized, true);
  const listed = await repository.listEnrollment(undefined, 100);
  const authorizedRow = listed.items.find((item) => item.id === authorized.id);
  assert.equal(authorizedRow?.ownership, 'CORPORATE_MANAGED');
  assert.equal(authorizedRow?.tracking_authorized, true);
  assert.equal(authorizedRow?.ownership_version, 1);
  assert.equal(authorizedRow?.managed_mdm_device_id, authorizedMdmId);
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_effective_assignment WHERE device_id=$1',
        [authorized.id],
      )
    ).rows[0].n,
    0,
    'a draft has no active capture policy',
  );
  const managedInvite = await enrollment.issueInvitation(
    authorized.id,
    authorized.mdm_binding_id,
    'managed_configuration',
    admin,
  );
  assert.equal(managedInvite.managed_configuration?.mdm_device_id, authorizedMdmId);
  const managedNonce = randomBytes(16).toString('base64url');
  const managedClaim = await enrollment.claim({
    invitation_id: managedInvite.invitation_id,
    invitation_secret: managedInvite.invitation_secret,
    geops_device_id: authorized.id,
    mdm_device_id: authorizedMdmId,
    public_key_spki: spki.toString('base64url'),
    client_nonce: managedNonce,
  });
  const managedProof = enrollmentBytes({
    claimId: managedClaim.claim_id,
    challengeId: managedClaim.challenge_id,
    challenge: managedClaim.challenge,
    deviceId: authorized.id,
    mdmDeviceId: authorizedMdmId,
    spki,
    nonce: managedNonce,
  });
  const managedActivation = await enrollment.prove(
    managedClaim.claim_id,
    managedClaim.challenge_id,
    sign('sha256', managedProof, key.privateKey).toString('base64url'),
  );
  assert.equal(managedActivation.status, 'ACTIVE');
  corporateConfigTime = Date.now();
  const managedConfig = await config.snapshot(
    { deviceId: authorized.id, keyId: managedActivation.key_id, sessionId: randomUUID() },
    randomUUID(),
    2,
    true,
  );
  assert.equal(managedConfig.active, true);
  assert.equal(managedConfig.ownership, 'CORPORATE_MANAGED');
  assert.equal(managedConfig.tracking_mode, 'CONTINUOUS');
  assert.equal(managedConfig.corporate_decision, 'AUTHORIZE');
  assert.equal(managedConfig.corporate_continuity, true);
  const signedPayload = Buffer.from(managedConfig.corporate_proof.payload, 'base64url');
  assert.equal(JSON.parse(signedPayload.toString()).tenant_id, managedConfig.tenant_id);
  assert.ok(
    verify(
      'RSA-SHA256',
      Buffer.concat([Buffer.from('GEOPS-CORPORATE-POLICY-V1\n'), signedPayload]),
      authority.publicKey,
      Buffer.from(managedConfig.corporate_proof.signature, 'base64url'),
    ),
  );
  assert.equal(
    (
      await pool.query(
        'SELECT corporate_continuity FROM gps_policy_delivery WHERE capture_anchor_id=$1',
        [managedConfig.capture_anchor_id],
      )
    ).rows[0].corporate_continuity,
    true,
  );
  const legacyV2 = await config.snapshot(
    { deviceId: authorized.id, keyId: managedActivation.key_id, sessionId: randomUUID() },
    randomUUID(),
    2,
  );
  assert.equal(
    legacyV2.corporate_proof,
    undefined,
    'existing v2 clients retain their strict legacy response shape',
  );
  assert.equal(
    (
      await pool.query(
        'SELECT corporate_continuity FROM gps_policy_delivery WHERE capture_anchor_id=$1',
        [legacyV2.capture_anchor_id],
      )
    ).rows[0].corporate_continuity,
    false,
  );
  const currentManagedWindow = managedConfig.window_instances.find(
    (window) =>
      Date.parse(window.start_at) <= Date.parse(managedConfig.server_time) &&
      Date.parse(managedConfig.server_time) < Date.parse(window.end_at),
  );
  assert.ok(currentManagedWindow, 'continuous MDM window is currently authorized');
  await pool.query("UPDATE gps_scheduled_session SET state='MISSED' WHERE id=$1", [
    currentManagedWindow.scheduled_session_id,
  ]);
  const repairedConfig = await config.snapshot(
    { deviceId: authorized.id, keyId: managedActivation.key_id, sessionId: randomUUID() },
    randomUUID(),
    2,
    true,
  );
  assert.ok(
    repairedConfig.active &&
      repairedConfig.window_instances.some(
        (window) => window.scheduled_session_id === currentManagedWindow.scheduled_session_id,
      ),
    'legacy MISSED state cannot hide an active authorized corporate window',
  );
  const continuity = new GpsContinuityMonitor(
    pool,
    () => new Date(Date.parse(managedConfig.server_time) + 6 * 60_000),
  );
  await continuity.tick();
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM gps_continuity_alert WHERE device_id=$1 AND resolved_at IS NULL',
        [authorized.id],
      )
    ).rows[0].n,
    1,
    'legacy MISSED state cannot silence continuity supervision while authorization is valid',
  );
  await pool.query(
    `UPDATE gps_device_ownership SET tracking_authorized=false,
    version=version+1,change_reason='Synthetic revocation test' WHERE device_id=$1`,
    [authorized.id],
  );
  corporateConfigTime = Date.parse(managedConfig.server_time) + 31 * 86_400_000;
  const revokedConfig = await config.snapshot(
    { deviceId: authorized.id, keyId: managedActivation.key_id, sessionId: randomUUID() },
    randomUUID(),
    2,
    true,
  );
  assert.equal(
    revokedConfig.active,
    false,
    'legacy MISSED fallback cannot extend revoked corporate authorization',
  );
  assert.equal(
    revokedConfig.corporate_decision,
    'REVOKE',
    'only an explicit signed Corporate decision stops persistent capture',
  );
  const revokedPayload = Buffer.from(revokedConfig.corporate_proof.payload, 'base64url');
  assert.ok(
    verify(
      'RSA-SHA256',
      Buffer.concat([Buffer.from('GEOPS-CORPORATE-POLICY-V1\n'), revokedPayload]),
      authority.publicKey,
      Buffer.from(revokedConfig.corporate_proof.signature, 'base64url'),
    ),
  );
  await continuity.tick();
  assert.equal(
    (
      await pool.query(
        'SELECT resolution_reason FROM gps_continuity_alert WHERE device_id=$1 ORDER BY opened_at DESC LIMIT 1',
        [authorized.id],
      )
    ).rows[0].resolution_reason,
    'POLICY_CHANGED',
    'revocation closes the alert with a reason distinct from GPS recovery',
  );
  await pool.query(
    `UPDATE gps_device_ownership SET tracking_authorized=true,
    version=version+1,change_reason='Synthetic restoration test' WHERE device_id=$1`,
    [authorized.id],
  );
  await pool.query("UPDATE gps_scheduled_session SET state='SCHEDULED' WHERE id=$1", [
    currentManagedWindow.scheduled_session_id,
  ]);
  // A visible corporate service starts a new local session after process death.
  // The earlier server session remains OPEN because a crash cannot prove STOPPED.
  const gpsPrincipal = {
    deviceId: authorized.id,
    keyId: managedActivation.key_id,
    sessionId: randomUUID(),
  };
  let eventNow = Date.parse(managedConfig.server_time) + 5_000;
  const gpsEvents = new GpsEventService(
    pool,
    policies,
    Buffer.alloc(32, 43),
    () => new Date(eventNow),
  );
  const boot = randomUUID();
  const isoAt = (delta) => new Date(Date.parse(managedConfig.server_time) + delta).toISOString();
  const startEvent = (clientId, delta, elapsed) => ({
    event_id: randomUUID(),
    client_session_id: clientId,
    type: 'STARTED',
    scheduled_session_id: randomUUID(),
    occurred_at: isoAt(delta),
    assignment_version: managedConfig.assignment_version,
    boot_id: boot,
    capture_anchor_id: managedConfig.capture_anchor_id,
    anchor_elapsed_realtime_ms: 1_000,
    elapsed_realtime_ms: elapsed,
    reason_code: null,
  });
  const pointEvent = (clientId, delta, elapsed) => ({
    event_id: randomUUID(),
    client_session_id: clientId,
    assignment_version: managedConfig.assignment_version,
    captured_at: isoAt(delta),
    latitude: 14.61,
    longitude: -90.52,
    accuracy_m: 8.5,
    boot_id: boot,
    anchor_elapsed_realtime_ms: 1_000,
    elapsed_realtime_ms: elapsed,
    capture_anchor_id: managedConfig.capture_anchor_id,
  });
  const offlineBatch = (clientId, start, point) => ({
    schema_version: 3,
    batch_id: randomUUID(),
    device_id: authorized.id,
    installation_id: managedConfig.installation_id,
    client_session_id: clientId,
    events: [
      { kind: 'SESSION', payload: start },
      { kind: 'POSITION', payload: point },
    ],
  });
  const firstClient = randomUUID();
  const firstGpsBatch = offlineBatch(
    firstClient,
    startEvent(firstClient, 1_000, 2_000),
    pointEvent(firstClient, 2_000, 3_000),
  );
  const firstAck = await gpsEvents.ingestOffline(gpsPrincipal, firstGpsBatch, randomUUID());
  assert.equal(firstAck.accepted_event_ids.length, 2);
  eventNow += 120_000;
  const secondClient = randomUUID();
  const secondGpsBatch = offlineBatch(
    secondClient,
    startEvent(secondClient, 121_000, 122_000),
    pointEvent(secondClient, 122_000, 123_000),
  );
  const secondAck = await gpsEvents.ingestOffline(gpsPrincipal, secondGpsBatch, randomUUID());
  assert.equal(
    secondAck.accepted_event_ids.length,
    2,
    'new corporate STARTED and original position IDs ACK after same-window restart',
  );
  const commercialFix = pointEvent(secondClient, 123_000, 124_000);
  const commercialWire = {
    schema_version: 4, batch_id: randomUUID(), device_id: authorized.id,
    installation_id: managedConfig.installation_id, client_session_id: secondClient,
    assignment_version: managedConfig.assignment_version,
    entries: [[2, [commercialFix.event_id, commercialFix.captured_at,
      commercialFix.latitude, commercialFix.longitude, commercialFix.accuracy_m,
      commercialFix.boot_id, commercialFix.anchor_elapsed_realtime_ms,
      commercialFix.elapsed_realtime_ms, commercialFix.capture_anchor_id]]],
  };
  const parsedCommercial = parseGpsV4Envelope(commercialWire,
    Buffer.byteLength(JSON.stringify(commercialWire)));
  const commercialAck = await gpsEvents.ingestOffline(gpsPrincipal,
    parsedCommercial.batch, randomUUID(), parsedCommercial.evidenceIds);
  assert.deepEqual(commercialAck.accepted_event_ids, [commercialFix.event_id]);
  const storedCommercial = (await pool.query(
    `SELECT count(*)::int AS commercial,
      (SELECT count(*)::int FROM position_event WHERE event_id=$1) AS trajectory,
      (SELECT count(*)::int FROM gps_visit_observation WHERE event_id=$1) AS visit,
      min(captured_at) AS captured_at
     FROM gps_compact_commercial_evidence WHERE event_id=$1`,
    [commercialFix.event_id])).rows[0];
  assert.equal(storedCommercial.commercial, 1);
  assert.equal(storedCommercial.trajectory, 0);
  assert.equal(storedCommercial.visit, 1);
  assert.equal(storedCommercial.captured_at.toISOString(), commercialFix.captured_at);
  const commercialReplay = await gpsEvents.ingestOffline(gpsPrincipal,
    parsedCommercial.batch, randomUUID(), parsedCommercial.evidenceIds);
  assert.equal(commercialReplay.persisted_at, commercialAck.persisted_at);
  const states = await pool.query(
    `SELECT client_session_id,state,evidence_state FROM gps_effective_session
     WHERE device_id=$1 AND client_session_id=ANY($2::uuid[])`,
    [authorized.id, [firstClient, secondClient]],
  );
  assert.equal(
    states.rows.find((row) => row.client_session_id === firstClient)?.state,
    'UNKNOWN_END',
  );
  assert.equal(states.rows.find((row) => row.client_session_id === secondClient)?.state, 'OPEN');
  const replay = await gpsEvents.ingestOffline(gpsPrincipal, secondGpsBatch, randomUUID());
  assert.equal(
    replay.persisted_at,
    secondAck.persisted_at,
    'lost ACK replays the original receipt',
  );
  assert.equal(
    (
      await pool.query('SELECT count(*)::int AS n FROM position_event WHERE event_id=$1', [
        secondGpsBatch.events[1].payload.event_id,
      ])
    ).rows[0].n,
    1,
    'same-window restart replay never duplicates a position',
  );
  eventNow = Date.parse(managedConfig.server_time) + 48 * 3_600_000 + 3_000;
  const laterClient = randomUUID();
  const laterBatch = offlineBatch(
    laterClient,
    startEvent(laterClient, 48 * 3_600_000 + 1_000, 48 * 3_600_000 + 2_000),
    pointEvent(laterClient, 48 * 3_600_000 + 2_000, 48 * 3_600_000 + 3_000),
  );
  const laterAck = await gpsEvents.ingestOffline(gpsPrincipal, laterBatch, randomUUID());
  assert.equal(
    laterAck.accepted_event_ids.length,
    2,
    'signed Corporate delivery accepts an original point after 48 hours offline',
  );
  assert.equal(
    (
      await pool.query('SELECT captured_at FROM position_event WHERE event_id=$1', [
        laterBatch.events[1].payload.event_id,
      ])
    ).rows[0].captured_at.toISOString(),
    laterBatch.events[1].payload.captured_at,
    'Corporate reconciliation preserves the original timestamp',
  );
  await pool.query('UPDATE gps_effective_assignment SET superseded_at=now() WHERE device_id=$1', [
    authorized.id,
  ]);
  const changedWhileOffline = await config.snapshot(gpsPrincipal, randomUUID(), 2, true);
  assert.equal(
    changedWhileOffline.corporate_decision,
    'NO_CHANGE',
    'a missing replacement cannot revoke the last signed Corporate policy',
  );
  for (const offlineDays of [7, 30]) {
    const delta = offlineDays * 86_400_000;
    eventNow = Date.parse(managedConfig.server_time) + delta + 3_000;
    const client = randomUUID();
    const batch = offlineBatch(
      client,
      startEvent(client, delta + 1_000, delta + 2_000),
      pointEvent(client, delta + 2_000, delta + 3_000),
    );
    const ack = await gpsEvents.ingestOffline(gpsPrincipal, batch, randomUUID());
    assert.equal(
      ack.accepted_event_ids.length,
      2,
      `signed Corporate delivery reconciles ${offlineDays} days of offline evidence`,
    );
  }
  eventNow = Date.parse(managedConfig.server_time) + 32 * 86_400_000 + 3_000;
  const afterRevocationClient = randomUUID();
  const afterRevocation = offlineBatch(
    afterRevocationClient,
    startEvent(afterRevocationClient, 32 * 86_400_000 + 1_000, 32 * 86_400_000 + 2_000),
    pointEvent(afterRevocationClient, 32 * 86_400_000 + 2_000, 32 * 86_400_000 + 3_000),
  );
  await assert.rejects(
    gpsEvents.ingestOffline(gpsPrincipal, afterRevocation, randomUUID()),
    { statusCode: 422 },
    'known signed revocation rejects later evidence without ACK',
  );
  await pool.query("UPDATE geops_device SET status='REVOKED' WHERE id=$1", [authorized.id]);
  const revokedClient = randomUUID();
  const revoked = offlineBatch(
    revokedClient,
    startEvent(revokedClient, 123_000, 124_000),
    pointEvent(revokedClient, 124_000, 125_000),
  );
  await assert.rejects(gpsEvents.ingestOffline(gpsPrincipal, revoked, randomUUID()), {
    statusCode: 403,
    code: 'device_inactive',
  });
} finally {
  await pool.end();
}

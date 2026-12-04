// Runs after the R2 fixture in a disposable synthetic PostGIS database.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { GpsEventService } from '../src/gps-event-service.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic' ||
  process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION !== 'lab'
)
  throw new Error('Disposable synthetic W5 laboratory required');
const pool = new pg.Pool({ connectionString: url, max: 5 });
let checks = 0;
const check = (condition, message) => {
  assert.ok(condition, message);
  checks++;
};
try {
  const owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const agent = (
    await pool.query("SELECT id FROM agent WHERE code='R2EXTRA' AND tenant_id='synthetic'")
  ).rows[0].id;
  const device = (
    await pool.query(
      'SELECT device_id FROM agent_device_link WHERE agent_id=$1 ORDER BY valid_from DESC LIMIT 1',
      [agent],
    )
  ).rows[0].device_id;
  const context = (
    await pool.query(
      `SELECT e.id AS session_id,e.installation_id,e.mdm_binding_id,
    e.start_anchor_id AS anchor_id,e.start_boot_id AS boot_id
    FROM gps_effective_session e WHERE e.device_id=$1 LIMIT 1`,
      [device],
    )
  ).rows[0];
  const site = (
    await pool.query("SELECT id FROM client_site WHERE code='SD' AND tenant_id='synthetic'")
  ).rows[0].id;
  const service = new CommercialExtraVisitService(pool, () => new Date('2026-12-06T12:00:00Z'));
  const date = '2026-12-02';
  const start = '2026-12-02T15:00:00.000Z',
    end = '2026-12-02T15:30:00.000Z';
  const workday = await service.createWorkday(owner, {
    agent_id: agent,
    local_date: date,
    time_zone: 'UTC',
    starts_at: start,
    ends_at: end,
    reason: 'Synthetic W5 automatic workday',
  });
  const queued = (
    await pool.query(
      'SELECT state,site_ids FROM commercial_extra_visit_job WHERE agent_id=$1 AND local_date=$2',
      [agent, date],
    )
  ).rows[0];
  check(
    queued.state === 'PENDING' && queued.site_ids === null,
    'workday change queues full reconciliation',
  );
  // R2 created other laboratory workdays; isolate this worker claim assertion.
  await pool.query('DELETE FROM commercial_extra_visit_job');
  await pool.query(
    'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
  );
  const received = new Date();
  for (let minute = 0; minute <= 11; minute++) {
    await pool.query(
      `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,captured_at,received_at,
      capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,accuracy_m,payload_digest,
      quality_state,tenant_id,mdm_binding_id,installation_id)
      VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,
      ST_SetSRID(ST_MakePoint(-90.1,15.212),4326)::geography,5,$9,'DEVICE_REPORTED','synthetic',$10,$11)`,
      [
        device,
        randomUUID(),
        context.session_id,
        new Date(Date.parse(start) + minute * 60000),
        received,
        context.anchor_id,
        context.boot_id,
        (60 + minute) * 60000,
        randomBytes(32),
        context.mdm_binding_id,
        context.installation_id,
      ],
    );
  }
  const worker = new CommercialExtraWorker(pool, service, 60);
  const scan = await worker.scan();
  check(
    scan.scanned === 12 && scan.queued === 1 && !scan.backpressure,
    'committed GPS positions consolidate to one context',
  );
  const job = (
    await pool.query(
      'SELECT state,site_ids,generation FROM commercial_extra_visit_job WHERE agent_id=$1 AND local_date=$2',
      [agent, date],
    )
  ).rows[0];
  check(
    job.state === 'PENDING' &&
      job.site_ids.length === 1 &&
      job.site_ids[0] === site &&
      Number(job.generation) === 1,
    'only affected site queued',
  );
  check((await worker.processNext()) === null, '60-second consolidation defers evaluation');
  await pool.query(
    "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE agent_id=$1 AND local_date=$2",
    [agent, date],
  );
  check(
    (await worker.processNext()) === 'DONE',
    'worker evaluates persisted positions asynchronously',
  );
  const result = (
    await pool.query(
      'SELECT status,credited_s,evaluation_no FROM commercial_extra_visit_evaluation WHERE site_id=$1 ORDER BY evaluation_no DESC LIMIT 1',
      [site],
    )
  ).rows[0];
  check(
    result.status === 'COMPLETED' && Number(result.credited_s) >= 600,
    `automatic extra visit verified: ${JSON.stringify(result)}`,
  );
  const revisionCount = Number(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM commercial_extra_visit_evaluation WHERE site_id=$1',
        [site],
      )
    ).rows[0].n,
  );
  const restarted = new CommercialExtraWorker(pool, service, 60);
  check(
    (await restarted.scan().then((item) => item.scanned)) === 0,
    'pending markers survive worker restart',
  );
  check((await restarted.processNext()) === null, 'completed job is not replayed');
  check(
    Number(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM commercial_extra_visit_evaluation WHERE site_id=$1',
          [site],
        )
      ).rows[0].n,
    ) === revisionCount,
    'replay leaves immutable revision count unchanged',
  );
  const writer = await pool.connect();
  try {
    await writer.query('BEGIN');
    await writer.query(
      `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,captured_at,received_at,
      capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,accuracy_m,payload_digest,
      quality_state,tenant_id,mdm_binding_id,installation_id)
      VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,
      ST_SetSRID(ST_MakePoint(-90.1,15.212),4326)::geography,5,$9,'DEVICE_REPORTED','synthetic',$10,$11)`,
      [
        device,
        randomUUID(),
        context.session_id,
        new Date(Date.parse(start) + 12 * 60000),
        new Date(received.getTime() - 60_000),
        context.anchor_id,
        context.boot_id,
        72 * 60000,
        randomBytes(32),
        context.mdm_binding_id,
        context.installation_id,
      ],
    );
    check((await restarted.scan()).scanned === 0, 'uncommitted GPS position is invisible');
    await writer.query('COMMIT');
  } finally {
    writer.release();
  }
  check(
    (await restarted.scan()).scanned === 1,
    'late commit with older received_at is still scanned',
  );
  const secondDevice = randomUUID(),
    secondBinding = randomUUID(),
    secondInstallation = randomUUID();
  const secondAnchor = randomUUID(),
    secondBoot = randomUUID(),
    secondSchedule = randomUUID(),
    secondSession = randomUUID();
  const switchAt = new Date(Date.parse(start) + 13 * 60000);
  await pool.query(
    `UPDATE agent_device_link SET state='ENDED',valid_to=$2,version=version+1,
    ended_by=$3,ended_at=now(),end_reason='Synthetic W5 device change'
    WHERE agent_id=$1 AND device_id=$4 AND state='ACTIVE'`,
    [agent, switchAt, owner, device],
  );
  await pool.query(
    "INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','W5 replacement device')",
    [secondDevice],
  );
  await pool.query(
    "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,'synthetic',$2,'GEOPS_ENROLLMENT')",
    [secondDevice, owner],
  );
  await pool.query(
    "INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) VALUES($1,$2,'fake','synthetic',$3,'ACTIVE')",
    [secondBinding, secondDevice, `w5-${secondDevice}`],
  );
  await pool.query(
    "INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) VALUES($1,$2,$3,$4,'synthetic')",
    [secondInstallation, secondDevice, new Date(switchAt.getTime() - 60000), secondBinding],
  );
  await pool.query(
    `INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,
    assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id)
    VALUES($1,$2,$3,1,$4,$5,$6,'synthetic')`,
    [
      secondAnchor,
      secondDevice,
      secondInstallation,
      switchAt,
      new Date(switchAt.getTime() + 12 * 3600000),
      secondBinding,
    ],
  );
  const policy = (await pool.query("SELECT id FROM gps_policy WHERE name='R2 synthetic' LIMIT 1"))
    .rows[0].id;
  await pool.query(
    `INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,
    local_date,start_at,end_at,state) VALUES($1,$2,$3,1,1,'2026-12-02',$4,$5,'SCHEDULED')`,
    [secondSchedule, secondDevice, policy, switchAt, new Date('2026-12-02T16:00:00Z')],
  );
  await pool.query(
    `INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,
    scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,
    tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
    VALUES($1,$2,$3,$4,$5,1,$6,$7,'OPEN','DEVICE_REPORTED','synthetic',$8,$9,$10)`,
    [
      secondSession,
      secondDevice,
      secondInstallation,
      randomUUID(),
      secondSchedule,
      switchAt,
      randomUUID(),
      secondBinding,
      secondBoot,
      secondAnchor,
    ],
  );
  await pool.query(
    "INSERT INTO agent_device_link(id,tenant_id,agent_id,device_id,valid_from,state,created_by,create_reason) VALUES($1,'synthetic',$2,$3,$4,'ACTIVE',$5,'Synthetic W5 replacement')",
    [randomUUID(), agent, secondDevice, switchAt, owner],
  );
  await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT $1,gen_random_uuid(),$2,1,$3::timestamptz+i*interval '1 minute',now(),$4,$5,0,
      i*60000,ST_SetSRID(ST_MakePoint(-90.1,15.212),4326)::geography,5,
      decode(repeat('ad',32),'hex'),'DEVICE_REPORTED','synthetic',$6,$7
    FROM generate_series(0,5) AS i`,
    [
      secondDevice,
      secondSession,
      switchAt,
      secondAnchor,
      secondBoot,
      secondBinding,
      secondInstallation,
    ],
  );
  check(
    (await restarted.scan()).scanned === 6,
    'replacement device positions enter same workday queue',
  );
  await pool.query(
    "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE agent_id=$1 AND local_date=$2",
    [agent, date],
  );
  check(
    (await restarted.processNext()) === 'DONE',
    'device-change evidence reconciles automatically',
  );
  const multi = (
    await pool.query(
      'SELECT status,credited_s,device_ids FROM commercial_extra_visit_evaluation WHERE site_id=$1 ORDER BY evaluation_no DESC LIMIT 1',
      [site],
    )
  ).rows[0];
  check(
    multi.status === 'COMPLETED' &&
      Number(multi.credited_s) >= 600 &&
      multi.device_ids.includes(device) &&
      multi.device_ids.includes(secondDevice),
    'one verified visit accumulates evidence across two authorized devices',
  );
  await service.revokeWorkday(owner, workday.id, { reason: 'Synthetic W5 workday correction' });
  await pool.query(
    "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE agent_id=$1 AND local_date=$2",
    [agent, date],
  );
  check((await restarted.processNext()) === 'DONE', 'workday correction is reconciled');
  check(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM commercial_extra_visit_current WHERE site_id=$1',
        [site],
      )
    ).rows[0].n === 0,
    'revoked window removes stale commercial projection',
  );
  await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT $1,gen_random_uuid(),$2,1,'2026-12-02T14:00:00Z'::timestamptz+i*interval '1 second',
      now(),$3,$4,0,i*1000,
      ST_SetSRID(ST_MakePoint(-90.1+i*0.000002,15.2+sin(i/200.0)*0.002),4326)::geography,
      5,decode(repeat('ab',32),'hex'),'DEVICE_REPORTED','synthetic',$5,$6
    FROM generate_series(0,5999) AS i`,
    [
      device,
      context.session_id,
      context.anchor_id,
      context.boot_id,
      context.mdm_binding_id,
      context.installation_id,
    ],
  );
  const gps = new GpsEventService(pool, { requireCapability: async () => {} }, Buffer.alloc(32, 7));
  const preview = await gps.readTrackPreview(
    owner,
    randomUUID(),
    device,
    'Synthetic W5 long track inspection',
    '2026-12-02T14:00:00.000Z',
    '2026-12-02T16:00:00.000Z',
  );
  check(
    preview.complete === true &&
      preview.simplified === true &&
      preview.total_count > 5000 &&
      preview.items.length <= 5000,
    'long track preview includes complete interval with bounded geometry',
  );
  check(
    preview.items[0].captured_at === '2026-12-02T14:00:00.000Z' &&
      preview.items.at(-1).captured_at === '2026-12-02T15:39:59.000Z',
    'long track preview preserves first and last capture',
  );
  console.log(`SPEC-06 W5 worker: ${checks} checks passed (synthetic PostGIS)`);
} finally {
  await pool.end();
}

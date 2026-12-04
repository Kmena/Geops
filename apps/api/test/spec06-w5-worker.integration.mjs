// Runs after the R2 fixture in a disposable synthetic PostGIS database.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';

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
  console.log(`SPEC-06 W5 worker: ${checks} checks passed (synthetic PostGIS)`);
} finally {
  await pool.end();
}

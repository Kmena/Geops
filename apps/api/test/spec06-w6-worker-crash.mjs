import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';

const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.equal(process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION, 'lab');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
assert.match(url.pathname, /^\/geops_verify_[0-9]+$/);
const mode = process.argv[2];
assert.ok(
  ['controller', 'after_claim', 'before_commit', 'after_result', 'after_postgres_restart'].includes(
    mode,
  ),
);
const pool = new pg.Pool({
  connectionString: url.toString(),
  max: 2,
  application_name: `spec06-w6-${mode}`,
});
const stopHere = async () => {
  await new Promise((resolve, reject) =>
    process.send({ stage: mode }, (error) => (error ? reject(error) : resolve())),
  );
  // The controller terminates this process while it owns a real queue claim.
  await new Promise(() => {
    setInterval(() => {}, 1000);
  });
};
if (['after_claim', 'before_commit', 'after_result'].includes(mode)) {
  const service = new CommercialExtraVisitService(pool);
  const original = service.recompute.bind(service);
  service.recompute = async (...args) => {
    if (mode === 'after_claim') await stopHere();
    if (mode === 'before_commit') {
      const connect = pool.connect.bind(pool);
      pool.connect = async () => {
        const db = await connect();
        const query = db.query.bind(db);
        db.query = async (...queryArgs) => {
          if (queryArgs[0] === 'COMMIT') await stopHere();
          return query(...queryArgs);
        };
        return db;
      };
    }
    const result = await original(...args);
    if (mode === 'after_result') await stopHere();
    return result;
  };
  try {
    await new CommercialExtraWorker(pool, service, 1).processNext();
  } finally {
    await pool.end();
  }
  throw new Error('Crash injection checkpoint was not reached');
}

const lookup = async () =>
  (
    await pool.query(`SELECT c.agent_id,c.site_id,c.local_date::text,
  e.evaluated_by,w.starts_at,w.ends_at FROM commercial_extra_visit_current c
  JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id
  JOIN commercial_workday_window w ON w.id=e.workday_id
  JOIN agent a ON a.id=c.agent_id WHERE a.code='R2EXTRA' AND e.status='COMPLETED' LIMIT 1`)
  ).rows[0];
const digest = async (row) =>
  (
    await pool.query(
      `SELECT id,source_digest,evaluation_no FROM commercial_extra_visit_evaluation
  WHERE agent_id=$1 AND site_id=$2 ORDER BY evaluation_no`,
      [row.agent_id, row.site_id],
    )
  ).rows;
const expire = async (row) =>
  pool.query(
    `UPDATE commercial_extra_visit_job SET lease_until=now()-interval '1 second'
  WHERE agent_id=$1 AND state='RUNNING'`,
    [row.agent_id],
  );
const job = async (row) =>
  (
    await pool.query('SELECT state,attempts FROM commercial_extra_visit_job WHERE agent_id=$1', [
      row.agent_id,
    ])
  ).rows[0];
const enqueue = async (row, state = 'PENDING') =>
  pool.query(
    `INSERT INTO commercial_extra_visit_job(tenant_id,agent_id,local_date,site_ids,
  dirty_from,dirty_to,requested_by,state,lease_until) VALUES('synthetic',$1,$2,ARRAY[$3::uuid],$4,$5,$6,$7,
    CASE WHEN $7='RUNNING' THEN now()-interval '1 second' ELSE NULL END)
  ON CONFLICT(tenant_id,agent_id,local_date) DO UPDATE SET state=EXCLUDED.state,
    lease_until=EXCLUDED.lease_until,attempts=0,next_attempt_at=now()`,
    [
      row.agent_id,
      row.local_date,
      row.site_id,
      row.starts_at,
      row.ends_at,
      row.evaluated_by,
      state,
    ],
  );
const lateEvidence = async (row, seconds, pending = false) => {
  const inserted = await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,
    geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id,commercial_scan_at)
    SELECT p.device_id,gen_random_uuid(),p.session_id,p.assignment_version,
      p.captured_at+make_interval(secs=>$3),now(),p.capture_anchor_id,p.boot_id,
      p.anchor_elapsed_realtime_ms,p.elapsed_realtime_ms+$3*1000,p.geom,p.accuracy_m,p.payload_digest,
      p.quality_state,p.tenant_id,p.mdm_binding_id,p.installation_id,CASE WHEN $4 THEN NULL ELSE now() END
    FROM position_event p JOIN agent_device_link l ON l.device_id=p.device_id AND l.agent_id=$1
    JOIN client_geofence_revision g ON g.site_id=$2 AND g.revision=1
    WHERE ST_DWithin(g.center,p.geom,10) ORDER BY p.captured_at LIMIT 1`,
    [row.agent_id, row.site_id, seconds, pending],
  );
  assert.equal(inserted.rowCount, 1);
};

try {
  const row = await lookup();
  assert.ok(row, 'verified R2 fixture');
  const worker = new CommercialExtraWorker(pool);
  if (mode === 'after_postgres_restart') {
    const before = await digest(row);
    assert.equal((await job(row)).state, 'RUNNING');
    assert.equal(await worker.processNext(), 'DONE');
    assert.deepEqual(await digest(row), before);
    const tick = await worker.tick();
    assert.ok(tick.done >= 1 && tick.failed_terminal === 0);
    await mkdir('output/spec06-w6', { recursive: true });
    await writeFile(
      'output/spec06-w6/worker-resilience.json',
      `${JSON.stringify(
        {
          process_killed: ['after_claim', 'before_commit', 'after_result'],
          postgres_restart: true,
          expired_lease_recovered: true,
          duplicate_revisions: 0,
          saturation_backpressure: true,
          retry_budget_reset: true,
          observed_tick: tick,
        },
        null,
        2,
      )}\n`,
    );
    console.log('W6 worker: PostgreSQL restart, expired lease and result idempotency PASS');
  } else {
    // R2 seeds several workdays. Give the crash subprocess one deterministic claim.
    await pool.query('DELETE FROM commercial_extra_visit_job');
    await pool.query(
      'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
    );
    for (const stage of ['after_claim', 'before_commit', 'after_result']) {
      const before = await digest(row);
      if (stage !== 'after_claim') await lateEvidence(row, stage === 'before_commit' ? 30 : 90);
      await enqueue(row);
      const child = fork(fileURLToPath(import.meta.url), [stage], {
        execArgv: ['--import', 'tsx'],
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      });
      const exited = once(child, 'exit');
      try {
        const [message] = await once(child, 'message', { signal: AbortSignal.timeout(90000) });
        assert.equal(message.stage, stage);
        assert.equal((await job(row)).state, 'RUNNING');
      } finally {
        child.kill('SIGKILL');
        await exited;
      }
      const afterKill = await digest(row);
      assert.equal(afterKill.length, before.length + (stage === 'after_result' ? 1 : 0));
      assert.deepEqual(afterKill.slice(0, before.length), before);
      assert.ok((await expire(row)).rowCount);
      assert.equal(await worker.processNext(), 'DONE');
      const afterReplay = await digest(row);
      assert.equal(afterReplay.length, before.length + (stage === 'after_claim' ? 0 : 1));
      assert.deepEqual(afterReplay.slice(0, afterKill.length), afterKill);
      assert.equal((await job(row)).attempts, 2);
      console.log(`W6 worker hard stop at ${stage}, lease and replay PASS`);
    }
    await lateEvidence(row, 150, true);
    await pool.query(
      `INSERT INTO commercial_extra_visit_job(tenant_id,agent_id,local_date,
      dirty_from,dirty_to,requested_by) SELECT 'synthetic',$1,'2031-01-01'::date+i,$2,$3,$4
      FROM generate_series(0,999) i`,
      [row.agent_id, row.starts_at, row.ends_at, row.evaluated_by],
    );
    assert.deepEqual(await worker.scan(), { scanned: 0, queued: 0, backpressure: true });
    await pool.query("DELETE FROM commercial_extra_visit_job WHERE local_date>='2031-01-01'");
    assert.equal((await worker.scan()).scanned, 1);
    assert.deepEqual(await job(row), { state: 'PENDING', attempts: 0 });
    await pool.query(
      'UPDATE commercial_extra_visit_job SET next_attempt_at=now() WHERE agent_id=$1',
      [row.agent_id],
    );
    assert.equal(await worker.processNext(), 'DONE');
    console.log('W6 saturation held GPS evidence pending and reset the attempt budget after drain');
    await enqueue(row, 'RUNNING');
  }
} finally {
  await pool.end();
}

// Synthetic, disposable PostGIS only. Measures commercial queue contention, not an SLA.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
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
const pool = new pg.Pool({ connectionString: url, max: 12 });
const owner = (
  await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
).rows[0].id;
const policy = (await pool.query("SELECT id FROM gps_policy WHERE name='R2 synthetic' LIMIT 1"))
  .rows[0].id;
const site = (
  await pool.query("SELECT id FROM client_site WHERE code='SC' AND tenant_id='synthetic'")
).rows[0].id;
const start = new Date('2026-12-02T14:00:00Z'),
  end = new Date('2026-12-02T16:00:00Z');
const contexts = [];
const worker = new CommercialExtraWorker(pool);
const targets = [1, 10, 25, 50, 100];
const results = [];
const addSeller = async (index) => {
  const agent = randomUUID(),
    device = randomUUID(),
    binding = randomUUID(),
    installation = randomUUID();
  const anchor = randomUUID(),
    boot = randomUUID(),
    schedule = randomUUID(),
    session = randomUUID();
  await pool.query(
    "INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) VALUES($1,'synthetic',$2,$3,$4,$4)",
    [agent, `W5CON${String(index).padStart(3, '0')}`, `Vendedor W5 ${index}`, owner],
  );
  await pool.query("INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE',$2)", [
    device,
    `W5 concurrency ${index}`,
  ]);
  await pool.query(
    "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,'synthetic',$2,'GEOPS_ENROLLMENT')",
    [device, owner],
  );
  await pool.query(
    "INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) VALUES($1,$2,'fake','synthetic',$3,'ACTIVE')",
    [binding, device, `w5-${device}`],
  );
  await pool.query(
    "INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) VALUES($1,$2,$3,$4,'synthetic')",
    [installation, device, new Date(start.getTime() - 60_000), binding],
  );
  await pool.query(
    `INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,
    assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id)
    VALUES($1,$2,$3,1,$4,$5,$6,'synthetic')`,
    [anchor, device, installation, start, new Date('2026-12-03T02:00:00Z'), binding],
  );
  await pool.query(
    `INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,
    local_date,start_at,end_at,state) VALUES($1,$2,$3,1,1,'2026-12-02',$4,$5,'SCHEDULED')`,
    [schedule, device, policy, start, end],
  );
  await pool.query(
    `INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,
    scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,
    tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
    VALUES($1,$2,$3,$4,$5,1,$6,$7,'OPEN','DEVICE_REPORTED','synthetic',$8,$9,$10)`,
    [
      session,
      device,
      installation,
      randomUUID(),
      schedule,
      start,
      randomUUID(),
      binding,
      boot,
      anchor,
    ],
  );
  await pool.query(
    "INSERT INTO agent_device_link(id,tenant_id,agent_id,device_id,valid_from,state,created_by,create_reason) VALUES($1,'synthetic',$2,$3,$4,'ACTIVE',$5,'Synthetic W5 concurrency')",
    [randomUUID(), agent, device, new Date(start.getTime() - 60_000), owner],
  );
  await pool.query(
    `INSERT INTO commercial_workday_window(id,tenant_id,agent_id,local_date,time_zone,
    starts_at,ends_at,reason,created_by) VALUES($1,'synthetic',$2,'2026-12-02','UTC',$3,$4,
    'Synthetic W5 concurrency',$5)`,
    [randomUUID(), agent, start, end, owner],
  );
  await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT $1,gen_random_uuid(),$2,1,$3::timestamptz+i*interval '1 minute',now(),$4,$5,0,
      i*60000,ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,5,
      decode(repeat('ac',32),'hex'),'DEVICE_REPORTED','synthetic',$6,$7
    FROM generate_series(0,10) AS i`,
    [device, session, start, anchor, boot, binding, installation],
  );
  contexts.push({ agent, device, session, anchor, boot, binding, installation });
};
const drain = async () => {
  let done = 0,
    failed = 0;
  while (true) {
    const batch = await Promise.all(Array.from({ length: 5 }, () => worker.processNext()));
    done += batch.filter((item) => item === 'DONE').length;
    failed += batch.filter((item) => item === 'FAILED').length;
    if (batch.every((item) => item === null)) break;
  }
  return { done, failed };
};
try {
  await pool.query(
    'UPDATE position_event SET commercial_scan_at=now() WHERE commercial_scan_at IS NULL',
  );
  await pool.query('DELETE FROM commercial_extra_visit_job');
  for (const target of targets) {
    const added = target - contexts.length;
    const cpuBefore = process.cpuUsage();
    const begun = performance.now();
    for (let index = contexts.length + 1; index <= target; index++) await addSeller(index);
    let scanned = 0,
      queued = 0;
    while (true) {
      const batch = await worker.scan(500);
      scanned += batch.scanned;
      queued += batch.queued;
      if (batch.scanned === 0) break;
    }
    assert.equal(scanned, added * 11);
    assert.ok(queued >= added, 'scan batches may split one seller across two batches');
    const pendingContexts = Number(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM commercial_extra_visit_job WHERE state='PENDING' AND agent_id=ANY($1::uuid[])",
          [contexts.slice(-added).map((item) => item.agent)],
        )
      ).rows[0].n,
    );
    assert.equal(pendingContexts, added, 'one persistent job per seller after consolidation');
    await pool.query(
      "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE state='PENDING'",
    );
    const processed = await drain();
    assert.equal(processed.done, added);
    assert.equal(processed.failed, 0);
    const summary = (
      await pool.query(
        `SELECT count(*)::int AS n,
      count(*) FILTER(WHERE e.status='COMPLETED')::int AS completed,
      max(e.evaluation_no)::int AS max_revision
      FROM commercial_extra_visit_current c JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id
      WHERE c.site_id=$1 AND c.agent_id=ANY($2::uuid[])`,
        [site, contexts.map((item) => item.agent)],
      )
    ).rows[0];
    assert.equal(summary.n, target);
    assert.equal(summary.completed, target);
    assert.equal(summary.max_revision, 1);
    const cpu = process.cpuUsage(cpuBefore);
    results.push({
      sellers: target,
      new_sellers: added,
      positions: scanned,
      queued_contexts: pendingContexts,
      scan_batch_contexts: queued,
      processed: processed.done,
      failed: processed.failed,
      elapsed_ms: Number((performance.now() - begun).toFixed(2)),
      node_cpu_ms: Number(((cpu.user + cpu.system) / 1000).toFixed(2)),
      node_rss_mib: Number((process.memoryUsage().rss / 1048576).toFixed(1)),
    });
    console.log(`W5 concurrency ${target}: ${JSON.stringify(results.at(-1))}`);
  }
  const all100Start = performance.now();
  await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT x.device_id,gen_random_uuid(),x.session_id,1,$7::timestamptz+interval '11 minutes',
      now(),x.anchor_id,x.boot_id,0,660000,
      ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,5,
      decode(repeat('ae',32),'hex'),'DEVICE_REPORTED','synthetic',x.binding_id,x.installation_id
    FROM unnest($1::uuid[],$2::uuid[],$3::uuid[],$4::uuid[],$5::uuid[],$6::uuid[])
      AS x(device_id,session_id,anchor_id,boot_id,binding_id,installation_id)`,
    [
      contexts.map((item) => item.device),
      contexts.map((item) => item.session),
      contexts.map((item) => item.anchor),
      contexts.map((item) => item.boot),
      contexts.map((item) => item.binding),
      contexts.map((item) => item.installation),
      start,
    ],
  );
  const all100Scan = await worker.scan(500);
  assert.equal(all100Scan.scanned, 100);
  assert.equal(all100Scan.queued, 100);
  await pool.query(
    "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE state='PENDING'",
  );
  const all100Processed = await drain();
  assert.equal(all100Processed.done, 100);
  assert.equal(all100Processed.failed, 0);
  const all100Revisions = (
    await pool.query(
      `SELECT count(*)::int AS n,
    min(evaluation_no)::int AS first,max(evaluation_no)::int AS last
    FROM commercial_extra_visit_evaluation WHERE site_id=$1 AND agent_id=ANY($2::uuid[])`,
      [site, contexts.map((item) => item.agent)],
    )
  ).rows[0];
  assert.equal(all100Revisions.n, 200);
  assert.equal(all100Revisions.first, 1);
  assert.equal(all100Revisions.last, 2);
  const all100LateWave = {
    sellers: 100,
    late_positions: 100,
    queued_contexts: 100,
    processed: 100,
    elapsed_ms: Number((performance.now() - all100Start).toFixed(2)),
  };
  console.log(`W5 concurrent late wave: ${JSON.stringify(all100LateWave)}`);
  const sample = contexts[0];
  const unauthorized = (
    await pool.query(
      "SELECT id FROM admin_user WHERE email_normalized='r2-unprivileged@example.invalid'",
    )
  ).rows[0].id;
  await pool.query(
    `UPDATE commercial_extra_visit_job SET state='PENDING',requested_by=$2,attempts=0,
    next_attempt_at=now()-interval '1 second' WHERE agent_id=$1`,
    [sample.agent, unauthorized],
  );
  assert.equal(await worker.processNext(), 'FAILED');
  assert.equal(
    (
      await pool.query('SELECT attempts FROM commercial_extra_visit_job WHERE agent_id=$1', [
        sample.agent,
      ])
    ).rows[0].attempts,
    1,
  );
  await pool.query(
    `UPDATE commercial_extra_visit_job SET requested_by=$2,
    next_attempt_at=now()-interval '1 second' WHERE agent_id=$1`,
    [sample.agent, owner],
  );
  assert.equal(await worker.processNext(), 'DONE');
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM commercial_extra_visit_evaluation WHERE agent_id=$1 AND site_id=$2',
        [sample.agent, site],
      )
    ).rows[0].n,
    2,
  );
  await pool.query(
    `INSERT INTO commercial_extra_visit_job(tenant_id,agent_id,local_date,
    site_ids,dirty_from,dirty_to,requested_by)
    SELECT 'synthetic',a.id,d::date,NULL,$2,$3,$4 FROM agent a
      CROSS JOIN generate_series('2026-12-07'::date,'2026-12-16'::date,'1 day') AS d
    WHERE a.id=ANY($1::uuid[])`,
    [contexts.map((item) => item.agent), start, end, owner],
  );
  assert.equal((await worker.scan()).backpressure, true);
  await pool.query("DELETE FROM commercial_extra_visit_job WHERE local_date>='2026-12-07'");
  const service = new CommercialExtraVisitService(pool, () => new Date('2026-12-04T12:00:00Z'));
  const originalWorkday = (
    await pool.query(
      "SELECT id FROM commercial_workday_window WHERE agent_id=$1 AND local_date='2026-12-02' AND state='ACTIVE'",
      [sample.agent],
    )
  ).rows[0].id;
  await service.revokeWorkday(owner, originalWorkday, {
    reason: 'Synthetic W5 split-window correction',
  });
  for (const [from, to] of [
    ['2026-12-02T14:00:00.000Z', '2026-12-02T14:06:00.000Z'],
    ['2026-12-02T14:10:00.000Z', '2026-12-02T14:16:00.000Z'],
  ])
    await service.createWorkday(owner, {
      agent_id: sample.agent,
      local_date: '2026-12-02',
      time_zone: 'UTC',
      starts_at: from,
      ends_at: to,
      reason: 'Synthetic W5 split-window correction',
    });
  await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT $1,gen_random_uuid(),$2,1,$3::timestamptz+i*interval '1 minute',now(),$4,$5,0,
      i*60000,ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,5,
      decode(repeat('af',32),'hex'),'DEVICE_REPORTED','synthetic',$6,$7
    FROM generate_series(12,15) AS i`,
    [
      sample.device,
      sample.session,
      start,
      sample.anchor,
      sample.boot,
      sample.binding,
      sample.installation,
    ],
  );
  assert.equal((await worker.scan()).scanned, 4);
  await pool.query(
    "UPDATE commercial_extra_visit_job SET next_attempt_at=now()-interval '1 second' WHERE agent_id=$1",
    [sample.agent],
  );
  assert.equal(await worker.processNext(), 'DONE');
  const split = (
    await pool.query(
      `SELECT e.status,e.credited_s FROM commercial_extra_visit_current c
    JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id WHERE c.agent_id=$1 AND c.site_id=$2`,
      [sample.agent, site],
    )
  ).rows[0];
  assert.equal(split.status, 'COMPLETED');
  assert.equal(
    Number(split.credited_s),
    600,
    'five plus five minutes across two authorized windows',
  );
  await mkdir('output/performance', { recursive: true });
  await writeFile(
    'output/performance/spec06-w5-concurrency.json',
    JSON.stringify(
      {
        source: 'SYNTHETIC_POSTGIS',
        concurrent_workers: 5,
        results,
        all100_late_wave: all100LateWave,
        retry_pass: true,
        backpressure_pass: true,
        split_workday_5_plus_5_pass: true,
        duplicate_evaluations: 0,
        note: 'Each target measures newly added sellers; final late-position wave affects all 100 sellers concurrently.',
      },
      null,
      2,
    ),
  );
  console.log(
    'SPEC-06 W5 concurrency: 1/10/25/50/100, retry, backpressure and idempotency passed.',
  );
} finally {
  await pool.end();
}

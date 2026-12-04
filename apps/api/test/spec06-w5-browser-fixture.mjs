// Extends the disposable R2 fixture for two real-API browser captures.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { VisitEvaluationService } from '../src/visit-evaluation.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic database required');
const pool = new pg.Pool({ connectionString: url, max: 3 });
try {
  const owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const agent = (
    await pool.query("SELECT id FROM agent WHERE code='R2EXTRA' AND tenant_id='synthetic'")
  ).rows[0].id;
  const device = (
    await pool.query('SELECT device_id FROM agent_device_link WHERE agent_id=$1 LIMIT 1', [agent])
  ).rows[0].device_id;
  const existing = (
    await pool.query(
      `SELECT e.id AS session_id,e.installation_id,e.mdm_binding_id,
        e.start_anchor_id,e.start_boot_id,s.policy_id
    FROM gps_effective_session e JOIN gps_scheduled_session s ON s.id=e.scheduled_session_id
    WHERE e.device_id=$1 LIMIT 1`,
      [device],
    )
  ).rows[0];
  await pool.query(
    `UPDATE gps_effective_session SET state='STOPPED',
    stopped_at='2026-12-02T16:00:00Z',stop_event_id=$2,end_reason='SYNTHETIC_W5'
    WHERE device_id=$1 AND state='OPEN'`,
    [device, randomUUID()],
  );
  const schedule = randomUUID(),
    session = randomUUID(),
    anchor = randomUUID(),
    boot = randomUUID();
  const start = new Date('2026-12-04T15:00:00Z'),
    end = new Date('2026-12-04T17:00:00Z');
  await pool.query(
    `INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,
    assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id)
    VALUES($1,$2,$3,1,$4,$5,$6,'synthetic')`,
    [
      anchor,
      device,
      existing.installation_id,
      start,
      new Date('2026-12-05T03:00:00Z'),
      existing.mdm_binding_id,
    ],
  );
  await pool.query(
    `INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,
    local_date,start_at,end_at,state) VALUES($1,$2,$3,1,1,'2026-12-04',$4,$5,'SCHEDULED')`,
    [schedule, device, existing.policy_id, start, end],
  );
  await pool.query(
    `INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,
    scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,
    tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
    VALUES($1,$2,$3,$4,$5,1,$6,$7,'OPEN','DEVICE_REPORTED','synthetic',$8,$9,$10)`,
    [
      session,
      device,
      existing.installation_id,
      randomUUID(),
      schedule,
      start,
      randomUUID(),
      existing.mdm_binding_id,
      boot,
      anchor,
    ],
  );
  const add = async (minute, latitude) =>
    pool.query(
      `INSERT INTO position_event(device_id,event_id,session_id,
    assignment_version,captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
    elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,
      ST_SetSRID(ST_MakePoint(-90.1,$9),4326)::geography,5,$10,'DEVICE_REPORTED','synthetic',$11,$12)`,
      [
        device,
        randomUUID(),
        session,
        new Date(start.getTime() + minute * 60000),
        new Date('2026-12-04T18:00:00Z'),
        anchor,
        boot,
        minute * 60000,
        latitude,
        randomBytes(32),
        existing.mdm_binding_id,
        existing.installation_id,
      ],
    );
  for (let minute = 0; minute <= 10; minute++) await add(minute, 15.2);
  for (let minute = 20; minute <= 24; minute++) await add(minute, 15.212);
  const service = new CommercialExtraVisitService(pool, () => new Date('2026-12-06T12:00:00Z'));
  const evaluation = await service.recompute(owner, {
    agent_id: agent,
    local_date: '2026-12-04',
    reason: 'Synthetic W5 no-route browser evidence',
  });
  assert.equal(evaluation.created, 2);
  const outcomes = (
    await pool.query(
      `SELECT s.code,e.status,e.credited_s
    FROM commercial_extra_visit_current c
    JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id
    JOIN client_site s ON s.id=c.site_id
    WHERE c.agent_id=$1 AND c.local_date='2026-12-04'`,
      [agent],
    )
  ).rows;
  assert.equal(outcomes.find((row) => row.code === 'SC')?.status, 'COMPLETED');
  assert.equal(outcomes.find((row) => row.code === 'SD')?.status, 'INCOMPLETE');
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM route_assignment WHERE agent_id=$1 AND local_date='2026-12-04'",
        [agent],
      )
    ).rows[0].n,
    0,
  );
  await service.createWorkday(owner, {
    agent_id: agent,
    local_date: '2026-12-05',
    time_zone: 'UTC',
    starts_at: '2026-12-05T14:00:00.000Z',
    ends_at: '2026-12-05T16:00:00.000Z',
    reason: 'Synthetic W5 planned workday without evidence',
  });
  const route = (
    await pool.query(
      "SELECT id,code,name FROM route_template WHERE code='R2_ROUTE' AND tenant_id='synthetic'",
    )
  ).rows[0];
  const revision = (
    await pool.query('SELECT content_hash FROM route_revision WHERE route_id=$1 AND revision=1', [
      route.id,
    ])
  ).rows[0];
  const assignment = randomUUID();
  await pool.query(
    `INSERT INTO route_assignment(id,tenant_id,agent_id,agent_code,agent_name,
    route_id,route_revision,route_code,route_name,local_date,time_zone,starts_at,ends_at,
    origin,snapshot_hash,reason,created_by)
    VALUES($1,'synthetic',$2,'R2EXTRA','Vendedor R2',$3,1,$4,$5,'2026-12-05','UTC',
      '2026-12-05T14:00:00Z','2026-12-05T16:00:00Z','MANUAL',$6,
      'Synthetic W5 insufficient evidence',$7)`,
    [assignment, agent, route.id, route.code, route.name, revision.content_hash, owner],
  );
  await pool.query(
    `INSERT INTO assignment_visit(tenant_id,assignment_id,stop_id,client_id,site_id,
    geofence_revision,required,suggested_order,min_dwell_effective_s,client_code,client_name,
    site_code,site_name,latitude,longitude,radius_m)
    SELECT tenant_id,$1,stop_id,client_id,site_id,geofence_revision,required,suggested_order,
      min_dwell_effective_s,client_code,client_name,site_code,site_name,latitude,longitude,radius_m
    FROM route_stop_revision WHERE route_id=$2 AND revision=1 AND site_code='SB'`,
    [assignment, route.id],
  );
  const planned = new VisitEvaluationService(pool, () => new Date('2026-12-06T12:00:00Z'));
  await planned.enqueueAssignment(
    {
      actorId: owner,
      requestId: randomUUID(),
      key: randomUUID(),
      method: 'POST',
      path: `/v1/admin/assignments/${assignment}/evaluations`,
    },
    assignment,
    { reason: 'Synthetic W5 no evidence' },
  );
  const drained = await planned.drain();
  assert.equal(
    drained.some((item) => item.assignment_id === assignment),
    true,
  );
  const pending = (
    await pool.query(
      `SELECT e.status FROM visit_evaluation_current c
    JOIN visit_evaluation e ON e.id=c.evaluation_id WHERE c.assignment_id=$1`,
      [assignment],
    )
  ).rows[0];
  assert.equal(pending.status, 'INSUFFICIENT_EVIDENCE');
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
      existing.session_id,
      existing.start_anchor_id,
      existing.start_boot_id,
      existing.mdm_binding_id,
      existing.installation_id,
    ],
  );
  console.log(
    'SPEC-06 W5 browser fixture: no-route extra, insufficient visit and long track persisted.',
  );
} finally {
  await pool.end();
}

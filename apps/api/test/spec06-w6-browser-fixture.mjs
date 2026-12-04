import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.match(url.pathname, /^\/geops_verify_[0-9]+$/);
const index = Number(process.argv[2]);
const scenarios = [
  [50, 1000],
  [650, 10000],
  [650, 100000],
  [2000, 50000],
  [5000, 100000],
];
assert.ok(scenarios[index]);
const [sites, points] = scenarios[index];
const start = `2026-11-${10 + index}T12:00:00.000Z`;
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const device =
    (await pool.query("SELECT id FROM geops_device WHERE display_label='W6 browser track'")).rows[0]
      ?.id ?? randomUUID();
  if (index === 0) {
    await pool.query(
      "INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','W6 browser track')",
      [device],
    );
    await pool.query(
      "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,'synthetic',$2,'GEOPS_ENROLLMENT')",
      [device, owner],
    );
    await pool.query(
      "INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_tenant_id) VALUES(gen_random_uuid(),$1,'2026-11-01','synthetic')",
      [device],
    );
    const policy = randomUUID();
    await pool.query(
      "INSERT INTO gps_policy(id,name,state,current_revision,draft_config,created_by) VALUES($1,'W6 browser policy','ACTIVE',1,'{}',$2)",
      [policy, owner],
    );
    await pool.query(
      `INSERT INTO gps_policy_revision(policy_id,revision,days_iso,start_local,end_local,time_zone,
      capture_interval_s,sync_interval_s,heartbeat_missing_after_s,valid_from,valid_until,created_by,reason)
      VALUES($1,1,ARRAY[1,2,3,4,5,6,7],'00:00','23:59','UTC',60,300,900,
        '2026-11-01','2026-12-01',$2,'W6 synthetic browser coverage')`,
      [policy, owner],
    );
  }
  const session = randomUUID();
  const schedule = randomUUID();
  const anchor = randomUUID();
  const boot = randomUUID();
  await pool.query(
    `INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,local_date,start_at,end_at,state)
    SELECT $1,$2,id,1,1,($3::timestamptz AT TIME ZONE 'UTC')::date,$3,$3::timestamptz+interval '3 hours','SCHEDULED'
    FROM gps_policy WHERE name='W6 browser policy'`,
    [schedule, device, start],
  );
  await pool.query(
    `INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,assignment_version,
    server_time,offline_not_after,health_tenant_id)
    SELECT $1,$2,installation_id,1,$3,$3::timestamptz+interval '3 hours','synthetic'
    FROM gps_device_installation WHERE device_id=$2`,
    [anchor, device, start],
  );
  await pool.query(
    `INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,scheduled_session_id,
    assignment_version,started_at,stopped_at,start_event_id,stop_event_id,state,evidence_state,
    tenant_id,start_boot_id,start_anchor_id)
    SELECT $1,$2,installation_id,gen_random_uuid(),$3,1,$4,$4::timestamptz+interval '3 hours',
      gen_random_uuid(),gen_random_uuid(),'STOPPED','DEVICE_REPORTED','synthetic',$5,$6
    FROM gps_device_installation WHERE device_id=$2`,
    [session, device, schedule, start, boot, anchor],
  );
  const client = (
    await pool.query(
      `INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by)
    VALUES(gen_random_uuid(),'synthetic','W6_MAP','Catálogo W6 sintético','Synthetic',$1,$1)
    ON CONFLICT (tenant_id,code) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [owner],
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
    SELECT gen_random_uuid(),'synthetic',$1,'W6-'||i,'Sede sintética '||i,'Synthetic',
      ST_SetSRID(ST_MakePoint(-90.15+(i%100)*0.001,15.15+(i/100)*0.001),4326)::geography,$2,$2
    FROM generate_series(1,$3::int) i WHERE NOT EXISTS
      (SELECT FROM client_site s WHERE s.client_id=$1 AND s.code='W6-'||i)`,
    [client, owner, sites],
  );
  assert.equal(
    (await pool.query('SELECT count(*)::int AS n FROM client_site WHERE client_id=$1', [client]))
      .rows[0].n,
    sites,
  );
  const insert = await pool.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
    captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,
    geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
    SELECT e.device_id,gen_random_uuid(),e.id,e.assignment_version,
      $1::timestamptz+i*interval '50 milliseconds'+CASE WHEN i >= $2/2 THEN interval '10 minutes' ELSE interval '0' END,
      now(),e.start_anchor_id,e.start_boot_id,0,i*50+CASE WHEN i >= $2/2 THEN 600000 ELSE 0 END,
      ST_SetSRID(ST_MakePoint(-90.1+i*0.0000004,15.2+sin(i/1000.0)*0.0002),4326)::geography,
      5,decode(repeat('ab',32),'hex'),'DEVICE_REPORTED',e.tenant_id,e.mdm_binding_id,e.installation_id
    FROM gps_effective_session e CROSS JOIN generate_series(0,$2::int-1) i WHERE e.id=$3`,
    [start, points, session],
  );
  assert.equal(insert.rowCount, points);
  console.log(`W6 browser fixture ${index}: ${sites} sites, ${points} persisted positions`);
} finally {
  await pool.end();
}

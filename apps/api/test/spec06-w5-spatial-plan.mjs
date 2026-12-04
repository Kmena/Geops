// EXPLAIN runs only against disposable synthetic PostGIS.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic PostGIS required');
const pool = new pg.Pool({ connectionString: url, max: 2 });
try {
  const owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const client = randomUUID();
  await pool.query(
    "INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by) VALUES($1,'synthetic','W5SPATIAL','W5 spatial synthetic','Synthetic only',$2,$2)",
    [client, owner],
  );
  await pool.query(
    `INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
    SELECT gen_random_uuid(),'synthetic',$1,'SP'||g,'Spatial site '||g,'Synthetic only',
      ST_SetSRID(ST_MakePoint(-120+(g%100)*0.6,floor(g/100.0)*0.6),4326)::geography,$2,$2
    FROM generate_series(1,5000) AS g`,
    [client, owner],
  );
  await pool.query(
    `INSERT INTO client_geofence_revision(tenant_id,client_id,site_id,revision,
    center,radius_m,min_dwell_s,state,created_by,reason)
    SELECT tenant_id,client_id,id,1,center,300,600,'ACTIVE',$2,'Synthetic W5 spatial plan'
    FROM client_site WHERE client_id=$1`,
    [client, owner],
  );
  await pool.query('ANALYZE client_geofence_revision');
  const event = (
    await pool.query(`SELECT p.device_id,p.event_id FROM position_event p
    JOIN geops_device d ON d.id=p.device_id AND d.display_label='R2 synthetic device'
    ORDER BY p.captured_at LIMIT 1`)
  ).rows[0];
  const plan = (
    await pool.query(
      `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
    SELECT g.site_id FROM position_event p JOIN client_geofence_revision g
      ON g.tenant_id=p.tenant_id AND ST_DWithin(g.center,p.geom,100000)
      AND ST_DWithin(g.center,p.geom,g.radius_m)
      AND g.revision=(SELECT max(revision) FROM client_geofence_revision WHERE site_id=g.site_id)
      AND g.state='ACTIVE'
    WHERE p.device_id=$1 AND p.event_id=$2`,
      [event.device_id, event.event_id],
    )
  ).rows[0]['QUERY PLAN'][0];
  const centerIndex = JSON.stringify(plan).includes('client_geofence_center');
  const output = {
    source: 'SYNTHETIC_POSTGIS',
    site_geofences: 5000,
    geography_srid: 4326,
    distance_units: 'meters',
    gist_present:
      (await pool.query("SELECT to_regclass('client_geofence_center') AS name")).rows[0].name !==
      null,
    worker_candidate_uses_center_gist: centerIndex,
    execution_ms: plan['Execution Time'],
    shared_hit_blocks: plan.Plan['Shared Hit Blocks'],
    shared_read_blocks: plan.Plan['Shared Read Blocks'],
    plan,
  };
  await mkdir('output/performance', { recursive: true });
  await writeFile(
    'output/performance/spec06-w5-spatial-plan.json',
    JSON.stringify(output, null, 2),
  );
  assert.equal(output.gist_present, true);
  console.log(
    `SPEC-06 W5 spatial plan: 5000 geofences, GiST used=${centerIndex}, ${output.execution_ms} ms.`,
  );
} finally {
  await pool.end();
}

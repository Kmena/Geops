// Read an existing synthetic GPS fixture. All new evidence is rolled back.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url || !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
    process.env.GEOPS_DATA_MODE !== 'synthetic')
  throw new Error('Disposable synthetic DB required');
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  assert.match((await db.query('SELECT current_database() AS name')).rows[0].name,
    /^geops_verify_[0-9]+$/);
  await db.query('BEGIN');
  const source = (await db.query('SELECT device_id,event_id FROM position_event LIMIT 1')).rows[0];
  assert.ok(source, 'GPS fixture required');
  const evidenceId = randomUUID();
  await db.query(
    `INSERT INTO gps_compact_commercial_evidence(device_id,event_id,session_id,
     assignment_version,captured_at,received_at,capture_anchor_id,boot_id,
     anchor_elapsed_realtime_ms,elapsed_realtime_ms,latitude,longitude,accuracy_m,
     payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id,time_evidence)
     SELECT device_id,$3,session_id,assignment_version,captured_at,received_at,
       capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,
       ST_Y(geom::geometry),ST_X(geom::geometry),accuracy_m,payload_digest,
       quality_state,tenant_id,mdm_binding_id,installation_id,time_evidence
     FROM position_event WHERE device_id=$1 AND event_id=$2`,
    [source.device_id, source.event_id, evidenceId],
  );
  const result = (await db.query(
    `SELECT (SELECT count(*)::int FROM position_event WHERE device_id=$1 AND event_id=$3)
       AS trajectory_rows,
      (SELECT count(*)::int FROM gps_visit_observation WHERE device_id=$1
       AND event_id IN ($2,$3)) AS visit_rows,
      ST_Distance(p.geom,ST_SetSRID(ST_MakePoint(e.longitude,e.latitude),4326)::geography)
        AS distance_m,
      pg_column_size(p) AS trajectory_tuple_bytes,
      pg_column_size(e) AS compact_tuple_bytes
     FROM position_event p JOIN gps_compact_commercial_evidence e
       ON e.device_id=p.device_id AND e.event_id=$3
     WHERE p.device_id=$1 AND p.event_id=$2`,
    [source.device_id, source.event_id, evidenceId],
  )).rows[0];
  assert.equal(result.trajectory_rows, 0);
  assert.equal(result.visit_rows, 2);
  assert.equal(Number(result.distance_m), 0);
  const size = async (table) => Number((await db.query(
    'SELECT pg_total_relation_size($1::regclass)::bigint AS bytes', [table])).rows[0].bytes);
  const beforeTrajectory = await size('position_event');
  const beforeEvidence = await size('gps_compact_commercial_evidence');
  await db.query(
    `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,
     captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
     elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,
     mdm_binding_id,installation_id,time_evidence)
     SELECT device_id,gen_random_uuid(),session_id,assignment_version,captured_at,
       received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
       elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,
       mdm_binding_id,installation_id,time_evidence
     FROM position_event CROSS JOIN generate_series(1,1440)
     WHERE device_id=$1 AND event_id=$2`,
    [source.device_id, source.event_id],
  );
  await db.query(
    `INSERT INTO gps_compact_commercial_evidence(device_id,event_id,session_id,
     assignment_version,captured_at,received_at,capture_anchor_id,boot_id,
     anchor_elapsed_realtime_ms,elapsed_realtime_ms,latitude,longitude,accuracy_m,
     payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id,time_evidence)
     SELECT device_id,gen_random_uuid(),session_id,assignment_version,captured_at,
       received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
       elapsed_realtime_ms,latitude,longitude,accuracy_m,payload_digest,
       quality_state,tenant_id,mdm_binding_id,installation_id,time_evidence
     FROM gps_compact_commercial_evidence CROSS JOIN generate_series(1,1440)
     WHERE device_id=$1 AND event_id=$2`,
    [source.device_id, evidenceId],
  );
  const trajectoryGrowth = await size('position_event') - beforeTrajectory;
  const evidenceGrowth = await size('gps_compact_commercial_evidence') - beforeEvidence;
  assert.ok(trajectoryGrowth > 0 && evidenceGrowth > 0);
  console.log(`w4-r1 PostGIS view PASS: trajectory_tuple=${result.trajectory_tuple_bytes} ` +
    `compact_tuple=${result.compact_tuple_bytes} distance_m=0 ` +
    `trajectory_1440_growth=${trajectoryGrowth} compact_1440_growth=${evidenceGrowth}`);
} finally {
  await db.query('ROLLBACK');
  await db.end();
}

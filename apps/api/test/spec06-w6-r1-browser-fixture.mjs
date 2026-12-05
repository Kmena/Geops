import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic database required');

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const {
    rows: [owner],
  } = await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'");
  await pool.query(
    `INSERT INTO admin_permission(admin_id,permission,granted_by,reason)
     VALUES($1,'catalog.import.read',$1,'Synthetic W6-R1 browser access'),
       ($1,'visit.device.write',$1,'Synthetic W6-R1 link reassignment') ON CONFLICT DO NOTHING`,
    [owner.id],
  );
  const newAgent = randomUUID();
  await pool.query(
    `INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by)
     VALUES($1,'synthetic','W6R1SELLER','Vendedor alternativo W6-R1',$2,$2)`,
    [newAgent, owner.id],
  );
  const {
    rows: [source],
  } = await pool.query(
    `SELECT * FROM route_assignment WHERE agent_code='R2EXTRA' AND local_date='2026-12-05'`,
  );
  const routeId = randomUUID();
  await pool.query(
    `INSERT INTO route_template(id,tenant_id,code,name,published_revision,has_draft,created_by,updated_by)
     VALUES($1,'synthetic','W6R1ROUTE','Ruta alternativa W6-R1',1,false,$2,$2)`,
    [routeId, owner.id],
  );
  await pool.query(
    `INSERT INTO route_revision(tenant_id,route_id,revision,code,name,description,content_hash,published_by)
     VALUES('synthetic',$1,1,'W6R1ROUTE','Ruta alternativa W6-R1','Ruta sintética de laboratorio',$2,$3)`,
    [routeId, source.snapshot_hash, owner.id],
  );
  await pool.query(
    `INSERT INTO route_stop_revision(tenant_id,route_id,revision,stop_id,client_id,site_id,
      geofence_revision,required,suggested_order,min_dwell_effective_s,client_code,client_name,
      site_code,site_name,latitude,longitude,radius_m)
     SELECT tenant_id,$1,1,stop_id,client_id,site_id,geofence_revision,required,1,
       min_dwell_effective_s,client_code,client_name,site_code,site_name,latitude,longitude,radius_m
     FROM route_stop_revision WHERE route_id=$2 AND revision=1 AND site_code='SA'`,
    [routeId, source.route_id],
  );
  await pool.query('UPDATE route_revision SET sealed=true WHERE route_id=$1', [routeId]);
  for (const [agentId, code, name, start, end] of [
    [source.agent_id, source.agent_code, source.agent_name, '16:00', '17:00'],
    [newAgent, 'W6R1SELLER', 'Vendedor alternativo W6-R1', '15:00', '16:00'],
  ]) {
    const assignment = randomUUID();
    await pool.query(
      `INSERT INTO route_assignment(id,tenant_id,agent_id,agent_code,agent_name,route_id,
        route_revision,route_code,route_name,local_date,time_zone,starts_at,ends_at,origin,
        snapshot_hash,reason,created_by)
       VALUES($1,'synthetic',$2,$3,$4,$5,1,'W6R1ROUTE','Ruta alternativa W6-R1','2026-12-05',
         'UTC',$6,$7,'MANUAL',$8,'Synthetic W6-R1 route choice',$9)`,
      [
        assignment,
        agentId,
        code,
        name,
        routeId,
        `2026-12-05T${start}:00Z`,
        `2026-12-05T${end}:00Z`,
        source.snapshot_hash,
        owner.id,
      ],
    );
    await pool.query(
      `INSERT INTO assignment_visit(tenant_id,assignment_id,stop_id,client_id,site_id,
        geofence_revision,required,suggested_order,min_dwell_effective_s,client_code,client_name,
        site_code,site_name,latitude,longitude,radius_m)
       SELECT tenant_id,$1,stop_id,client_id,site_id,geofence_revision,required,suggested_order,
         min_dwell_effective_s,client_code,client_name,site_code,site_name,latitude,longitude,radius_m
       FROM route_stop_revision WHERE route_id=$2 AND revision=1`,
      [assignment, routeId],
    );
  }
  async function fixture(actorId, name, records, importId = randomUUID()) {
    const runId = randomUUID();
    await pool.query(
      `INSERT INTO kmz_import_session(id,created_by,idempotency_key,sha256,file_name,compressed_bytes,
        state,record_count,expires_at) VALUES($1,$2,$3,repeat('1',64),$4,100,'READY',$5,now()+interval '1 day')`,
      [importId, actorId, `w6-r1-${importId}`, name, records.length],
    );
    await pool.query(
      `INSERT INTO kmz_analysis_run(id,import_id,version,matcher_version,catalog_revision,state,
        config,created_by,completed_at) VALUES($1,$2,1,'w6-r1-fixture',0,'READY','{}',$3,now())`,
      [runId, importId, actorId],
    );
    for (const [ordinal, [label, type, state]] of records.entries()) {
      const record = randomUUID();
      await pool.query(
        `INSERT INTO kmz_import_record(id,import_id,ordinal,source_path,source_kind,original,normalized)
         VALUES($1,$2,$3,$4,'CLIENT_POINT','{}',$5)`,
        [
          record,
          importId,
          ordinal,
          `synthetic/${ordinal}`,
          {
            name: label,
            point: { latitude: 15.2, longitude: -90.1 },
          },
        ],
      );
      await pool.query(
        'INSERT INTO kmz_analysis_result(run_id,record_id,ordinal,record_type,review_state) VALUES($1,$2,$3,$4,$5)',
        [runId, record, ordinal, type, state],
      );
    }
    return importId;
  }
  await fixture(owner.id, 'candidatos-w6-r1.kmz', [
    ['Candidato sintético Alfa', 'CLIENT_CANDIDATE', 'NEW'],
    ['Candidato sintético Beta', 'CLIENT_CANDIDATE', 'POSSIBLE_DUPLICATE'],
    ['Coincidencia existente', 'CLIENT_CANDIDATE', 'EXISTING_MATCH'],
    ['Punto de referencia', 'REFERENCE_POINT', 'NEW'],
  ]);
  await fixture(owner.id, 'sin-candidatos-w6-r1.kmz', [
    ['Referencia adicional', 'REFERENCE_POINT', 'NEW'],
  ]);
  const {
    rows: [outsider],
  } = await pool.query(
    "SELECT id FROM admin_user WHERE email_normalized='outsider@example.invalid'",
  );
  await fixture(
    outsider.id,
    'importacion-ajena-w6-r1.kmz',
    [],
    '15335a31-6540-4a8f-921a-8895aa6e6725',
  );
  console.log('W6-R1 persisted KMZ review fixtures available');
} finally {
  await pool.end();
}

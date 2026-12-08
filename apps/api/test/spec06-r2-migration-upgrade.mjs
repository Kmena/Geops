// Applies 0043 after a populated 0042 schema in disposable PostGIS only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { applyMigrations, checkReadiness, loadMigrations } from '../src/db/migration-manager.ts';

const url = process.env.DATABASE_URL;
if (!url || !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) || process.env.GEOPS_DATA_MODE !== 'synthetic')
  throw new Error('Disposable synthetic PostGIS database required');
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const migrations = await loadMigrations();
  assert.equal(migrations.length, 47);
  assert.equal(migrations[42]?.version, '0043_spec06_commercial_workdays.sql');
  const db = await pool.connect();
  const actor = randomUUID(), agent = randomUUID(), client = randomUUID(), site = randomUUID();
  try {
    await db.query('BEGIN');
    await db.query('CREATE TABLE geops_schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const migration of migrations.slice(0, 42)) {
      await db.query(migration.sql);
      await db.query('INSERT INTO geops_schema_migrations(version,checksum) VALUES($1,$2)', [migration.version, migration.checksum]);
    }
    await db.query("INSERT INTO admin_user(id,email_normalized,password_hash,state) VALUES($1,'upgrade@example.invalid','synthetic','ACTIVE')", [actor]);
    await db.query("INSERT INTO geops_operating_tenant(tenant_id,established_by,audit_ref) VALUES('synthetic',$1,$2)", [actor, randomUUID()]);
    await db.query("INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) VALUES($1,'synthetic','UPGRADE','Upgrade Agent',$2,$2)", [agent, actor]);
    await db.query("INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by) VALUES($1,'synthetic','UPGRADE','Upgrade Client','Synthetic address',$2,$2)", [client, actor]);
    await db.query(`INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
      VALUES($1,'synthetic',$2,'UPGRADE','Upgrade Site','Synthetic address',ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,$3,$3)`, [site, client, actor]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
  assert.deepEqual(await applyMigrations(pool), ['0043_spec06_commercial_workdays.sql', '0044_spec06_commercial_queue.sql', '0045_corporate_policy_continuity.sql', '0046_gps_compact_commercial_evidence.sql', '0047_default_client_geofence.sql']);
  assert.equal(await checkReadiness(pool), true);
  const intact = (await pool.query(`SELECT
    (SELECT count(*)::int FROM agent WHERE id=$1) AS agents,
    (SELECT count(*)::int FROM client WHERE id=$2) AS clients,
    (SELECT count(*)::int FROM client_site WHERE id=$3) AS sites,
    (SELECT count(*)::int FROM commercial_workday_window) AS workdays`, [agent, client, site])).rows[0];
  assert.deepEqual(intact, { agents: 1, clients: 1, sites: 1, workdays: 0 });
  const applied = (await pool.query('SELECT version FROM geops_schema_migrations ORDER BY version DESC LIMIT 1')).rows[0]?.version;
  assert.equal(applied, '0047_default_client_geofence.sql');
  const zone = (await pool.query('SELECT radius_m,min_dwell_s,state FROM client_geofence_revision WHERE site_id=$1 AND revision=1', [site])).rows[0];
  assert.equal(Number(zone.radius_m), 60);
  assert.equal(zone.min_dwell_s, 600);
  assert.equal(zone.state, 'ACTIVE');
  console.log('SPEC-06 migration upgrade: 0042 populated schema preserved, 0043-0047 applied, default geofence and readiness passed.');
} finally { await pool.end(); }

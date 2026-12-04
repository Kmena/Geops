import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { SupervisedRecoveryService } from '../src/admin-auth/supervised-recovery.ts';
import { createApp } from '../src/app.ts';
import { CommercialExtraWorker } from '../src/commercial-extra-worker.ts';
import { beginMaintenance } from '../src/db/maintenance-gate.ts';
import { recoverMaintenance } from '../src/db/maintenance-recovery.ts';
import { checkReadiness, loadMigrations } from '../src/db/migration-manager.ts';
import { gateAllowsTraffic, readGate, writeGate } from '../src/db/restore-gate.ts';

const url = new URL(process.env.DATABASE_URL ?? '');
const target = url.pathname.slice(1);
const [mode, versionText, artifact] = process.argv.slice(2);
const version = Number(versionText);
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
assert.match(target, /^geops_verify_[0-9]+$/);
assert.ok([42, 43, 44].includes(version) && ['seed', 'recover'].includes(mode) && artifact);
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
const migrations = await loadMigrations();
const password = 'synthetic-password-12345678';
const adminEmail = 'w6-custodian-admin@example.invalid';
const emails = ['w6-custodian-first@example.invalid', 'w6-custodian-second@example.invalid'];
const origin = 'https://geops.example.invalid';
const auth = new AdminAuthService(pool, {
  sessionKey: Buffer.alloc(32, 91),
  csrfKey: Buffer.alloc(32, 92),
  allowedOrigins: [origin],
});
const tables = [
  'client',
  'client_site',
  'client_geofence_revision',
  'agent',
  'route_assignment',
  'assignment_visit',
  'visit_evaluation',
  'position_event',
  'gps_effective_session',
  'admin_permission',
  'commercial_workday_window',
  'commercial_extra_visit_evaluation',
  'commercial_extra_visit_current',
  'commercial_extra_visit_interval',
  'commercial_extra_visit_job',
];

async function fingerprint() {
  const data = {};
  for (const table of tables) {
    if (!(await pool.query('SELECT to_regclass($1) AS name', [table])).rows[0].name) continue;
    const projection =
      table === 'position_event' ? "to_jsonb(t)-'commercial_scan_at'" : 'to_jsonb(t)';
    const rows = (
      await pool.query(`SELECT (${projection})::text AS value FROM ${table} t ORDER BY 1`)
    ).rows;
    data[table] = {
      count: rows.length,
      sha256: createHash('sha256')
        .update(rows.map((row) => row.value).join('\n'))
        .digest('hex'),
    };
  }
  return data;
}

const ledger = async () =>
  (await pool.query('SELECT version,checksum FROM geops_schema_migrations ORDER BY version')).rows;
const expectedLedger = migrations.map(({ version, checksum }) => ({ version, checksum }));

const root = await mkdtemp(join(tmpdir(), 'geops-w6-restore-'));
try {
  await mkdir(join('output', 'spec06-w6'), { recursive: true });
  const gate = join(root, 'security-gate.json');
  if (mode === 'seed') {
    if (version < 44) {
      await pool.query('BEGIN');
      await pool.query(
        'CREATE TABLE geops_schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
      );
      for (const migration of migrations.slice(0, version)) {
        await pool.query(migration.sql);
        await pool.query('INSERT INTO geops_schema_migrations(version,checksum) VALUES($1,$2)', [
          migration.version,
          migration.checksum,
        ]);
      }
      await pool.query('COMMIT');
    }
    assert.deepEqual(await ledger(), expectedLedger.slice(0, version));
    // The full 0044 fixture already has an owner with synthetic credentials.
    let actor;
    const owner = (
      await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
    ).rows[0];
    if (owner) {
      actor = owner.id;
    } else {
      actor = await auth.bootstrap(adminEmail, password);
      await pool.query(
        "INSERT INTO geops_operating_tenant(tenant_id,established_by,audit_ref) VALUES('synthetic',$1,$2)",
        [actor, randomUUID()],
      );
      const agent = randomUUID();
      const client = randomUUID();
      await pool.query(
        "INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) VALUES($1,'synthetic','W6','W6 synthetic',$2,$2)",
        [agent, actor],
      );
      await pool.query(
        "INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by) VALUES($1,'synthetic','W6','W6 synthetic','Synthetic',$2,$2)",
        [client, actor],
      );
      await pool.query(
        "INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by) VALUES(gen_random_uuid(),'synthetic',$1,'W6','W6 synthetic','Synthetic',ST_SetSRID(ST_MakePoint(-90,15),4326)::geography,$2,$2)",
        [client, actor],
      );
      if (version === 43)
        await pool.query(
          `INSERT INTO commercial_workday_window(id,tenant_id,agent_id,local_date,time_zone,starts_at,ends_at,reason,created_by)
          VALUES($1,'synthetic',$2,'2026-12-02','UTC','2026-12-02T14:00Z','2026-12-02T16:00Z','Synthetic recovery fixture',$3)`,
          [randomUUID(), agent, actor],
        );
    }
    const epoch = randomUUID();
    await pool.query(
      'INSERT INTO security_epoch(singleton,epoch) VALUES(true,$1) ON CONFLICT(singleton) DO UPDATE SET epoch=EXCLUDED.epoch',
      [epoch],
    );
    const custody = new SupervisedRecoveryService(pool, Buffer.alloc(32, 97));
    for (const email of emails) await custody.registerSyntheticCustodian(email, password);
    if (version === 44) {
      // A durable claim abandoned before result publication, against an existing
      // verified commercial visit. Recovering it must not create another revision.
      await pool.query('DELETE FROM commercial_extra_visit_job');
      await pool.query(
        `INSERT INTO commercial_extra_visit_job(tenant_id,agent_id,local_date,site_ids,
        dirty_from,dirty_to,requested_by,state,claimed_generation,attempt_token,lease_until)
        SELECT c.tenant_id,c.agent_id,c.local_date,ARRAY[c.site_id],w.starts_at,w.ends_at,
          $1,'RUNNING',1,gen_random_uuid(),now()-interval '1 minute'
        FROM commercial_extra_visit_current c JOIN commercial_extra_visit_evaluation e ON e.id=c.evaluation_id
        JOIN commercial_workday_window w ON w.id=e.workday_id
        JOIN agent a ON a.id=c.agent_id WHERE a.code='R2EXTRA' AND e.status='COMPLETED' LIMIT 1`,
        [actor],
      );
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM commercial_extra_visit_job WHERE state='RUNNING'",
          )
        ).rows[0].n,
        1,
      );
    }
    await writeGate(gate, { version: 1, phase: 'open', epoch });
    await beginMaintenance(pool, gate, target, epoch);
    await writeFile(
      artifact,
      JSON.stringify({
        source: target,
        epoch,
        marker: await readGate(gate),
        data: await fingerprint(),
        adminEmail: owner ? 'owner@example.invalid' : adminEmail,
      }),
    );
  } else {
    const source = JSON.parse(await readFile(artifact, 'utf8'));
    assert.notEqual(target, source.source);
    assert.deepEqual(await ledger(), expectedLedger.slice(0, version));
    assert.deepEqual(await fingerprint(), source.data);
    const request = () => ({
      target,
      epoch: source.epoch,
      requestId: randomUUID(),
      reason: 'Synthetic SPEC-06 W6 recovery rehearsal',
      adminEmail: source.adminEmail,
      adminPassword: password,
      custodians: emails.map((email) => ({ email, password })),
      compatibleReleaseConfirmed: true,
    });
    await writeGate(gate, source.marker);
    await assert.rejects(
      recoverMaintenance(pool, gate, request()),
      /identity, isolation or marker/,
    );
    await writeGate(gate, { version: 1, phase: 'open', epoch: source.epoch });
    await beginMaintenance(pool, gate, target, source.epoch);
    const last = expectedLedger[version - 1];
    await pool.query("UPDATE geops_schema_migrations SET checksum='invalid' WHERE version=$1", [
      last.version,
    ]);
    await assert.rejects(recoverMaintenance(pool, gate, request()), /ledger or checksum/);
    await pool.query('UPDATE geops_schema_migrations SET checksum=$1 WHERE version=$2', [
      last.checksum,
      last.version,
    ]);

    if (version < 44) {
      await assert.rejects(
        recoverMaintenance(pool, gate, request(), async (stage, migration) => {
          if (stage === 'before_commit' && migration === '0044_spec06_commercial_queue.sql')
            throw new Error('Interrupted before 0044 commit');
        }),
        /Interrupted before 0044 commit/,
      );
      assert.deepEqual(await ledger(), expectedLedger.slice(0, 43));
      assert.equal((await readGate(gate)).phase, 'maintenance');
      assert.equal(await checkReadiness(pool), false);
    }
    const started = performance.now();
    const resumedFrom = await recoverMaintenance(pool, gate, request());
    const supervisedMs = performance.now() - started;
    assert.equal(resumedFrom, version === 44 ? 44 : 43);
    assert.equal((await readGate(gate)).phase, 'open');
    assert.equal(await gateAllowsTraffic(pool, gate), true);
    assert.equal(await checkReadiness(pool), true);
    assert.deepEqual(await ledger(), expectedLedger);
    const restored = await fingerprint();
    for (const [table, value] of Object.entries(source.data))
      assert.deepEqual(restored[table], value, table);
    const invalid = (
      await pool.query(
        "SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND NOT convalidated",
      )
    ).rows[0].n;
    assert.equal(invalid, 0);
    let recoveredWorker = false;
    if (version === 44) {
      const worker = new CommercialExtraWorker(pool);
      assert.equal(await worker.processNext(), 'DONE');
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM commercial_extra_visit_job WHERE state='DONE'",
          )
        ).rows[0].n,
        1,
      );
      assert.deepEqual(
        (await fingerprint()).commercial_extra_visit_evaluation,
        source.data.commercial_extra_visit_evaluation,
      );
      recoveredWorker = true;
    }
    const app = createApp({
      readinessProbe: () => checkReadiness(pool),
      adminAuth: auth,
      logLevel: 'silent',
      secureCookie: false,
    });
    try {
      assert.equal((await app.inject('/health/ready')).statusCode, 200);
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url: '/v1/admin/auth/sessions',
            headers: { origin },
            payload: { email: source.adminEmail, password },
          })
        ).statusCode,
        200,
      );
    } finally {
      await app.close();
    }
    const result = {
      version,
      resumedFrom,
      supervisedMs,
      restored,
      recoveredWorker,
      markerRejected: true,
      checksumRejected: true,
      foreignKeysValidated: true,
      ledger: expectedLedger,
    };
    await writeFile(
      `output/spec06-w6/recovery-${version}.json`,
      `${JSON.stringify(result, null, 2)}\n`,
    );
    console.log(
      `W6 restore ${version} → 44 PASS (${Math.round(supervisedMs)} ms supervised resume)`,
    );
  }
} finally {
  await pool.end();
  await rm(root, { recursive: true, force: true });
}

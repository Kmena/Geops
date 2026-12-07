// Minimal, isolated SPEC-06 fixture root for the legacy/compact parity runs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { applyMigrations } from '../src/db/migration-manager.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';

const url = process.env.DATABASE_URL;
if (!url || !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
    process.env.GEOPS_DATA_MODE !== 'synthetic')
  throw new Error('Disposable synthetic DB required');
const pool = new pg.Pool({ connectionString: url });
try {
  assert.equal((await applyMigrations(pool)).length, 46);
  const auth = new AdminAuthService(pool, {
    sessionKey: Buffer.alloc(32, 11), csrfKey: Buffer.alloc(32, 12),
    allowedOrigins: ['https://geops.example.invalid'],
  });
  const owner = await auth.bootstrap('owner@example.invalid', 'synthetic-password-12345678');
  await pool.query(
    `INSERT INTO geops_operating_tenant(tenant_id,established_by,audit_ref)
     VALUES('synthetic',$1,$2)`, [owner, randomUUID()],
  );
  await pool.query(
    `INSERT INTO gps_data_tenant_access(admin_id,tenant_id,granted_by,reason)
     VALUES($1,'synthetic',$1,'Synthetic SPEC-06 parity fixture')`, [owner],
  );
  console.log(`W4-R1 visit lab prepared: ${new URL(url).pathname.slice(1)}`);
} finally { await pool.end(); }

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { AdminAuthService } from '../src/admin-auth/service.ts';

const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
assert.equal(url.hostname, '127.0.0.1');
assert.match(url.pathname, /^\/geops_verify_[0-9]+_restore$/);
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const auth = new AdminAuthService(pool, {
    sessionKey: Buffer.alloc(32, 41),
    csrfKey: Buffer.alloc(32, 42),
    allowedOrigins: ['http://127.0.0.1:3501'],
  });
  const owner = await auth.bootstrap('owner@example.invalid', 'synthetic-password-12345678');
  await pool.query(
    'INSERT INTO geops_operating_tenant(tenant_id,established_by,audit_ref) VALUES($1,$2,$3)',
    ['synthetic', owner, randomUUID()],
  );
  await pool.query(
    `INSERT INTO gps_data_tenant_access(admin_id,tenant_id,granted_by,reason)
     VALUES($1,'synthetic',$1,'Synthetic image rehearsal')`,
    [owner],
  );
  await pool.query(
    `INSERT INTO admin_permission(admin_id,permission,granted_by,reason)
     SELECT $1,permission,$1,'Synthetic image rehearsal' FROM unnest($2::text[]) permission`,
    [
      owner,
      [
        'gps.session.read',
        'gps.location.read',
        'visit.catalog.read',
        'visit.catalog.write',
        'visit.result.read',
        'visit.device.read',
        'visit.evaluation.recompute',
        'visit.schedule.write',
      ],
    ],
  );
} finally {
  await pool.end();
}

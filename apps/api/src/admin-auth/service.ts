import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from '../errors.js';

const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const IDLE_MS = 30 * 60 * 1000;
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PENDING_READ_SESSIONS = 64;

type Queryable = Pick<PoolClient, 'query'>;

export interface AdminIdentity {
  id: string;
  email: string;
  csrfToken: string;
  sessionId: string;
}

export interface AdminSession extends AdminIdentity {
  token: string;
  expiresAt: string;
}

export interface AuthSettings {
  sessionKey: Buffer;
  csrfKey: Buffer;
  allowedOrigins: readonly string[];
  cookieName?: 'geops_admin' | '__Host-geops_stage_admin';
  now?: () => Date;
}

function hmac(key: Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function equal(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL.test(normalized)) {
    throw new ApiError(400, 'invalid_request', 'Invalid request');
  }
  return normalized;
}

async function audit(
  db: Queryable,
  event: {
    actorId?: string;
    action: string;
    outcome: string;
    correlationId: string;
    previousState?: string;
    nextState?: string;
  },
): Promise<void> {
  await db.query(
    'INSERT INTO audit_event(id,actor_type,actor_id,action,outcome,correlation_id,previous_state,next_state) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      randomUUID(),
      'ADMIN',
      event.actorId ?? null,
      event.action,
      event.outcome,
      event.correlationId,
      event.previousState ?? null,
      event.nextState ?? null,
    ],
  );
}

export class AdminAuthService {
  private readonly now: () => Date;
  private readonly pendingReadSessions = new Map<string, Promise<AdminIdentity>>();
  private dummyHash: string | undefined;

  get cookieName(): 'geops_admin' | '__Host-geops_stage_admin' {
    return this.settings.cookieName ?? 'geops_admin';
  }

  constructor(
    private readonly pool: Pool,
    private readonly settings: AuthSettings,
  ) {
    if (settings.sessionKey.length < 32 || settings.csrfKey.length < 32) {
      throw new Error('Admin authentication keys must be at least 32 bytes');
    }
    this.now = settings.now ?? (() => new Date());
  }

  isAllowedOrigin(origin: string | undefined): boolean {
    return origin !== undefined && this.settings.allowedOrigins.includes(origin);
  }

  async bootstrap(email: string, password: string, correlationId = randomUUID()): Promise<string> {
    const normalized = normalizeEmail(email);
    if (password.length < 16 || password.length > 1024) {
      throw new ApiError(400, 'invalid_request', 'Invalid request');
    }
    const passwordHash = await argon2.hash(password, HASH_OPTIONS);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(350006)');
      const existing = await client.query('SELECT id FROM admin_user LIMIT 1');
      if (existing.rowCount) throw new ApiError(409, 'bootstrap_closed', 'Bootstrap unavailable');
      const id = randomUUID();
      await client.query(
        "INSERT INTO admin_user(id,email_normalized,password_hash,state) VALUES($1,$2,$3,'ACTIVE')",
        [id, normalized, passwordHash],
      );
      await audit(client, {
        actorId: id,
        action: 'admin.bootstrap',
        outcome: 'success',
        correlationId,
      });
      await client.query('COMMIT');
      return id;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async dummyVerify(password: string): Promise<void> {
    this.dummyHash ??= await argon2.hash('synthetic-dummy-password-never-used', HASH_OPTIONS);
    await argon2.verify(this.dummyHash, password);
  }

  async login(
    email: string,
    password: string,
    ip: string,
    correlationId: string,
  ): Promise<AdminSession> {
    const normalized = normalizeEmail(email);
    const now = this.now();
    const keys = [`account:${normalized}`, `ip:${ip}`]
      .map((key) => hmac(this.settings.sessionKey, `admin-login-limit:${key}`))
      .sort((a, b) => a.compare(b));
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      for (const key of keys)
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key.toString('hex')]);
      await db.query(
        `DELETE FROM admin_login_limit WHERE key_digest IN
         (SELECT key_digest FROM admin_login_limit WHERE expires_at <= $1 LIMIT 100)`,
        [now],
      );
      const limits = await db.query<{
        key_digest: Buffer;
        attempts: number;
        blocked_until: Date | null;
        expires_at: Date;
      }>(
        'SELECT key_digest,attempts,blocked_until,expires_at FROM admin_login_limit WHERE key_digest IN ($1,$2)',
        keys,
      );
      if (limits.rows.some((row) => row.blocked_until && row.blocked_until > now)) {
        await audit(db, { action: 'admin.login.rate_limited', outcome: 'rejected', correlationId });
        await db.query('COMMIT');
        throw new ApiError(429, 'rate_limited', 'Try again later');
      }
      const result = await db.query<{ id: string; password_hash: string; state: string }>(
        'SELECT id,password_hash,state FROM admin_user WHERE email_normalized=$1',
        [normalized],
      );
      const user = result.rows[0];
      let valid = false;
      if (user) valid = await argon2.verify(user.password_hash, password);
      else await this.dummyVerify(password);
      if (!valid || user?.state !== 'ACTIVE') {
        for (const key of keys) {
          const prior = limits.rows.find((row) => row.key_digest.equals(key));
          const count = prior && prior.expires_at > now ? prior.attempts + 1 : 1;
          const blocked =
            count >= 5
              ? new Date(now.getTime() + Math.min(15 * 60_000, 60_000 * 2 ** (count - 5)))
              : null;
          await db.query(
            `INSERT INTO admin_login_limit(key_digest,attempts,blocked_until,expires_at)
             VALUES($1,$2,$3,$4) ON CONFLICT(key_digest) DO UPDATE SET
             attempts=$2,blocked_until=$3,expires_at=$4,updated_at=now()`,
            [key, count, blocked, new Date(now.getTime() + 30 * 60_000)],
          );
        }
        await audit(db, { action: 'admin.login', outcome: 'rejected', correlationId });
        await db.query('COMMIT');
        throw new ApiError(401, 'invalid_credentials', 'Invalid credentials');
      }
      await db.query('DELETE FROM admin_login_limit WHERE key_digest IN ($1,$2)', keys);
      const token = randomBytes(32).toString('base64url');
      const csrfToken = hmac(this.settings.csrfKey, token).toString('base64url');
      const issued = now.toISOString();
      const absolute = new Date(now.getTime() + ABSOLUTE_MS).toISOString();
      const idle = new Date(now.getTime() + IDLE_MS).toISOString();
      const sessionId = randomUUID();
      await db.query(
        'INSERT INTO admin_session(id,admin_id,token_hash,csrf_hash,issued_at,last_seen_at,idle_expires_at,absolute_expires_at) VALUES($1,$2,$3,$4,$5,$5,$6,$7)',
        [
          sessionId,
          user.id,
          hmac(this.settings.sessionKey, token),
          hmac(this.settings.csrfKey, csrfToken),
          issued,
          idle,
          absolute,
        ],
      );
      await audit(db, {
        actorId: user.id,
        action: 'admin.login',
        outcome: 'success',
        correlationId,
      });
      await db.query('COMMIT');
      return { id: user.id, email: normalized, csrfToken, sessionId, token, expiresAt: absolute };
    } catch (error) {
      await db.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      db.release();
    }
  }

  async authenticate(
    token: string | undefined,
    shareConcurrentRead = false,
  ): Promise<AdminIdentity> {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new ApiError(401, 'unauthorized', 'Unauthorized');
    }
    const tokenHash = hmac(this.settings.sessionKey, token);
    if (!shareConcurrentRead) return this.authenticateSession(token, tokenHash);
    const key = tokenHash.toString('hex');
    const existing = this.pendingReadSessions.get(key);
    if (existing) return { ...(await existing) };
    if (this.pendingReadSessions.size >= MAX_PENDING_READ_SESSIONS)
      return this.authenticateSession(token, tokenHash);
    // Share only the currently executing lookup and renewal. The next request
    // after it settles must verify the session and revocation state in PostgreSQL.
    const pending = this.authenticateSession(token, tokenHash);
    this.pendingReadSessions.set(key, pending);
    try {
      return { ...(await pending) };
    } finally {
      this.pendingReadSessions.delete(key);
    }
  }

  private async authenticateSession(token: string, tokenHash: Buffer): Promise<AdminIdentity> {
    const now = this.now();
    const csrfToken = hmac(this.settings.csrfKey, token).toString('base64url');
    const result = await this.pool.query<{
      id: string;
      admin_id: string;
      email_normalized: string;
    }>(
      `UPDATE admin_session s
       SET last_seen_at=GREATEST(s.last_seen_at,$2),
           idle_expires_at=GREATEST(s.idle_expires_at,LEAST(s.absolute_expires_at,$3))
       FROM admin_user u
       WHERE s.token_hash=$1 AND s.csrf_hash=$4 AND s.revoked_at IS NULL
         AND s.idle_expires_at>$2 AND s.absolute_expires_at>$2
         AND u.id=s.admin_id AND u.state='ACTIVE'
       RETURNING s.id,s.admin_id,u.email_normalized`,
      [tokenHash, now, new Date(now.getTime() + IDLE_MS), hmac(this.settings.csrfKey, csrfToken)],
    );
    const session = result.rows[0];
    if (!session) throw new ApiError(401, 'unauthorized', 'Unauthorized');
    return {
      id: session.admin_id,
      email: session.email_normalized,
      csrfToken,
      sessionId: session.id,
    };
  }

  assertCsrf(identity: AdminIdentity, presented: string | undefined): void {
    if (!presented || !equal(Buffer.from(identity.csrfToken), Buffer.from(presented))) {
      throw new ApiError(403, 'csrf_rejected', 'Forbidden');
    }
  }

  /** A fresh password login is required before a sensitive MDM request. */
  async assertRecentLogin(identity: AdminIdentity, maxAgeMs = 5 * 60_000): Promise<void> {
    const result = await this.pool.query<{ issued_at: Date }>(
      'SELECT issued_at FROM admin_session WHERE id=$1 AND admin_id=$2 AND revoked_at IS NULL',
      [identity.sessionId, identity.id],
    );
    const issued = result.rows[0]?.issued_at;
    const age = issued ? this.now().getTime() - issued.getTime() : Infinity;
    if (age < 0 || age > maxAgeMs)
      throw new ApiError(403, 'recent_login_required', 'Recent login required');
  }

  async permissions(identity: AdminIdentity): Promise<string[]> {
    const result = await this.pool.query<{ permission: string }>(
      `SELECT p.permission FROM admin_permission p JOIN admin_user u ON u.id=p.admin_id
       WHERE p.admin_id=$1 AND u.state='ACTIVE' AND p.revoked_at IS NULL
       ORDER BY p.permission`,
      [identity.id],
    );
    return result.rows.map((row) => row.permission);
  }

  async logout(identity: AdminIdentity, correlationId: string): Promise<void> {
    await this.pool.query(
      'UPDATE admin_session SET revoked_at=$2 WHERE id=$1 AND revoked_at IS NULL',
      [identity.sessionId, this.now()],
    );
    await audit(this.pool, {
      actorId: identity.id,
      action: 'admin.logout',
      outcome: 'success',
      correlationId,
    });
  }

  /** Legacy label-only recovery is disabled; use supervised approvals after an offline custodian ceremony. */
  async issueRecovery(
    _adminId: string,
    _issuer: string,
    _approver: string,
    _correlationId: string,
  ): Promise<string> {
    throw new ApiError(403, 'supervised_recovery_required', 'Recovery unavailable');
  }

  async consumeRecovery(
    _code: string,
    _newPassword: string,
    _correlationId: string,
  ): Promise<void> {
    throw new ApiError(403, 'supervised_recovery_required', 'Recovery unavailable');
  }
}

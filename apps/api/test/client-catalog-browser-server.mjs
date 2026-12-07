// Synthetic browser verification only. Never bind to a non-loopback address.
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { createApp } from '../src/app.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { ClientCatalogService } from '../src/client-catalog.ts';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { RouteCatalogService } from '../src/route-catalog.ts';
import { VisitScheduleService } from '../src/visit-schedule.ts';
import { VisitEvaluationService } from '../src/visit-evaluation.ts';
import { ComplianceDashboardService } from '../src/compliance-dashboard.ts';
import { AgentDeviceLinkService } from '../src/agent-device-links.ts';
import { GeocodingSearchService } from '../src/geocoding-search.ts';
import { DeviceSessionService } from '../src/device-identity/session.ts';
import { GpsPolicyService } from '../src/gps-policy-service.ts';
import { GpsEventService } from '../src/gps-event-service.ts';
import { GpsHealthService } from '../src/gps-health-service.ts';
import { GpsAdministrationService } from '../src/gps-administration.ts';
import { KmzService } from '../src/kmz/service.ts';
import { KmzAnalysisService } from '../src/kmz/analysis.ts';
import { KmzReviewService } from '../src/kmz/review.ts';
import { createApiPool } from '../src/db/pool.ts';
import { kindOf } from './spec06-w6-r2-capacity.mjs';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic DB required');
const pool =
  process.env.GEOPS_W6_R4_RUN === 'visual'
    ? createApiPool(url)
    : new pg.Pool({ connectionString: url, max: 5 });
const owner = (
  await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
).rows[0].id;
for (const permission of ['gps.session.read', 'gps.location.read'])
  await pool.query(
    `INSERT INTO admin_permission(admin_id,permission,granted_by,reason)
     VALUES($1,$2,$1,'Synthetic SPEC-06 browser map') ON CONFLICT DO NOTHING`,
    [owner, permission],
  );
await pool.query(
  `INSERT INTO gps_health_tenant_access(admin_id,tenant_id,granted_by,reason)
   VALUES($1,'synthetic',$1,'Synthetic SPEC-06 browser map') ON CONFLICT DO NOTHING`,
  [owner],
);
const browserDevice = randomUUID();
await pool.query(
  "INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','Dispositivo Chrome E2E')",
  [browserDevice],
);
await pool.query(
  "INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,'synthetic',$2,'GEOPS_ENROLLMENT')",
  [browserDevice, owner],
);
await pool.query(
  "INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status) VALUES($1,$2,$3,$4,'ACTIVE')",
  [randomUUID(), browserDevice, randomBytes(64), randomBytes(32)],
);
await pool.query(
  "INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_tenant_id) VALUES($1,$2,now(),'synthetic')",
  [randomUUID(), browserDevice],
);
class CoalescedAdminAuth extends AdminAuthService {
  pending = new Map();
  async authenticate(token) {
    if (!token) return super.authenticate(token);
    const existing = this.pending.get(token);
    if (existing) return { ...(await existing) };
    if (this.pending.size >= 64) return super.authenticate(token);
    const request = super.authenticate(token);
    this.pending.set(token, request);
    try {
      return { ...(await request) };
    } finally {
      this.pending.delete(token);
    }
  }
}

const Auth =
  process.env.GEOPS_W6_R4_RUN === 'visual' && process.env.GEOPS_W6_R4_COALESCE_AUTH === '1'
    ? CoalescedAdminAuth
    : AdminAuthService;
const auth = new Auth(pool, {
  sessionKey: Buffer.alloc(32, 11),
  csrfKey: Buffer.alloc(32, 12),
  allowedOrigins: ['http://127.0.0.1:3501', 'http://localhost:3501'],
});
const policies = new GpsPolicyService(pool);
const deviceSessions = new DeviceSessionService(pool);
const kmz = new KmzService(pool);
const app = createApp({
  readinessProbe: async () => true,
  logLevel: 'silent',
  adminAuth: auth,
  gpsPolicies: policies,
  gpsEvents: new GpsEventService(pool, policies, Buffer.alloc(32, 13)),
  gpsHealth: new GpsHealthService(pool, policies),
  gpsAdministration: new GpsAdministrationService(pool, policies),
  deviceSessions,
      clientCatalog: new ClientCatalogService(pool, { min_radius_m: 60, max_radius_m: 500, max_dwell_s: 3600 }),
  commercialExtraVisits: new CommercialExtraVisitService(pool),
  routeCatalog: new RouteCatalogService(pool, { max_radius_m: 500, max_dwell_s: 3600 }),
  visitSchedule: new VisitScheduleService(pool),
  visitEvaluation: new VisitEvaluationService(pool),
  complianceDashboard: new ComplianceDashboardService(pool),
  agentDeviceLinks: new AgentDeviceLinkService(pool),
  kmz,
  kmzAnalysis: new KmzAnalysisService(pool, kmz),
  kmzReview: new KmzReviewService(pool, kmz),
  geocoding: new GeocodingSearchService(
    pool,
    async () =>
      new Response(
        JSON.stringify([
          {
            osm_type: 'node',
            osm_id: 318,
            display_name: 'Lugar sintético, Guatemala',
            lat: '14.635',
            lon: '-90.515',
          },
          {
            osm_type: 'way',
            osm_id: 319,
            display_name: 'Lugar sintético alternativo, Guatemala',
            lat: '14.636',
            lon: '-90.516',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
  ),
  secureCookie: false,
});
if (process.env.GEOPS_W6_R4_RUN === 'visual') {
  app.addHook('onError', (request, _reply, error, done) => {
    if (!(error.statusCode < 500) && !error.validation) {
      const cause = error.cause instanceof Error ? error.cause : error;
      process.stderr.write(
        `${JSON.stringify({
          id: request.id,
          route: request.routeOptions.url,
          cause: kindOf(cause),
          frames: (process.env.GEOPS_W6_R5_RUN ? cause : error).stack
            ?.split('\n')
            .slice(1, 8)
            .map((line) => line.trim().replaceAll('\\', '/')),
        })}\n`,
      );
    }
    done();
  });
}
app.addHook('onClose', async () => pool.end());
await app.listen({ host: '127.0.0.1', port: 3500 });
process.once('SIGINT', () => void app.close());

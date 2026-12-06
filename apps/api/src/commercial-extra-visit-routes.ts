import type { FastifyInstance } from 'fastify';
import { requireAdmin } from './admin-auth/routes.js';
import type { AdminAuthService } from './admin-auth/service.js';
import type { CommercialExtraVisitService } from './commercial-extra-visits.js';
import { retryMapRead } from './db/map-read-retry.js';

export function registerCommercialExtraVisitRoutes(
  app: FastifyInstance,
  auth: AdminAuthService,
  service: CommercialExtraVisitService,
) {
  app.post('/v1/admin/commercial-workdays', async (request) => {
    const admin = await requireAdmin(request, auth, true);
    return service.createWorkday(admin.id, request.body);
  });
  app.post<{ Params: { id: string } }>(
    '/v1/admin/commercial-workdays/:id/revoke',
    async (request) => {
      const admin = await requireAdmin(request, auth, true);
      return service.revokeWorkday(admin.id, request.params.id, request.body);
    },
  );
  app.get<{ Querystring: { agent_id: string; local_date: string } }>(
    '/v1/admin/commercial-workdays',
    async (request) => {
      const admin = await requireAdmin(request, auth);
      return service.listWorkdays(admin.id, request.query.agent_id, request.query.local_date);
    },
  );
  app.post('/v1/admin/commercial-extra-visits/recompute', async (request) => {
    const admin = await requireAdmin(request, auth, true);
    return service.recompute(admin.id, request.body);
  });
  app.get<{ Querystring: { device_id: string; from: string; to: string } }>(
    '/v1/admin/commercial-extra-visits',
    (request, reply) =>
      retryMapRead(reply, async () => {
        const admin = await requireAdmin(request, auth);
        return service.listVerified(
          admin.id,
          request.query.device_id,
          request.query.from,
          request.query.to,
        );
      }),
  );
}

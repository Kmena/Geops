import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireAdmin } from './admin-auth/routes.js';
import type { AdminAuthService } from './admin-auth/service.js';
import { retryMapRead } from './db/map-read-retry.js';
import { exactBody } from './device-identity/raw-body.js';
import type { DeviceSessionService } from './device-identity/session.js';
import { ApiError } from './errors.js';
import {
  GpsValidationError,
  parseGpsBatch,
  parseGpsV2Batch,
  parseGpsV3Batch,
} from './gps-event-contracts.js';
import { GpsRateLimited, type GpsEventService } from './gps-event-service.js';

type Query = { cursor?: string; limit?: string; from?: string; to?: string; session_id?: string };
const maxConcurrentMixedRequests = 4;
const maxWaitingMixedRequests = 64;
const single = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined;
function page(query: Query, allowed: string[]): { cursor?: string; limit: number } {
  if (Object.keys(query).some((key) => !allowed.includes(key))) throw new GpsValidationError();
  const limit = query.limit === undefined ? 25 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new GpsValidationError();
  return { ...(query.cursor === undefined ? {} : { cursor: query.cursor }), limit };
}

export function registerGpsEventRoutes(
  app: FastifyInstance,
  adminAuth: AdminAuthService,
  sessions: DeviceSessionService,
  events: GpsEventService,
): void {
  // Bound mixed requests before their PoP, quota and persistence database work.
  // Four permits leave room in the default five-connection pool for other reads.
  const pendingMixed: Array<() => void> = [];
  let activeMixed = 0;
  async function handleMixed(request: FastifyRequest, reply: FastifyReply, version: 2 | 3) {
    if (activeMixed >= maxConcurrentMixedRequests) {
      if (pendingMixed.length >= maxWaitingMixedRequests) {
        reply.header('Retry-After', '2');
        throw new ApiError(429, 'gps_ingest_busy', 'GPS ingestion temporarily busy', true);
      }
      await new Promise<void>((resolve) => pendingMixed.push(resolve));
    } else {
      activeMixed++;
    }
    try {
      if (reply.raw.destroyed) return;
      const raw = exactBody(request);
      const principal = await sessions.verifyRequest(request, raw);
      // Mixed protocols retain the existing per-device session quota.
      await events.checkQuota(principal.deviceId, 'SESSION');
      const result =
        version === 3
          ? await events.ingestOffline(
              principal,
              parseGpsV3Batch(request.body, raw.length),
              request.id,
            )
          : await events.ingestMixed(
              principal,
              parseGpsV2Batch(request.body, raw.length),
              request.id,
            );
      reply.code('pending_event_ids' in result ? 202 : 200);
      return result;
    } catch (error) {
      if (error instanceof GpsRateLimited) reply.header('Retry-After', error.retryAfter);
      if (error instanceof GpsValidationError) {
        reply.code(422);
        return {
          code: error.code,
          correlation_id: request.id,
          invalid_event_ids: error.invalidIds,
        };
      }
      throw error;
    } finally {
      const next = pendingMixed.shift();
      if (next) next();
      else activeMixed--;
    }
  }
  app.post('/v2/device/gps/batches', { bodyLimit: 256 * 1024 }, (request, reply) =>
    handleMixed(request, reply, 2),
  );
  app.post('/v3/device/gps/batches', { bodyLimit: 256 * 1024 }, (request, reply) =>
    handleMixed(request, reply, 3),
  );
  app.post(
    '/v1/device/gps-session-events/batches',
    { bodyLimit: 128 * 1024 },
    async (request, reply) => {
      const principal = await sessions.verifyRequest(request, exactBody(request));
      try {
        await events.checkQuota(principal.deviceId, 'SESSION');
        const batch = parseGpsBatch('SESSION', request.body, exactBody(request).length);
        const result = await events.ingestSessions(principal, batch, request.id);
        reply.code('pending_event_ids' in result ? 202 : 200);
        return result;
      } catch (error) {
        if (error instanceof GpsRateLimited) reply.header('Retry-After', error.retryAfter);
        if (error instanceof GpsValidationError) {
          reply.code(422);
          return {
            code: error.code,
            correlation_id: request.id,
            invalid_event_ids: error.invalidIds,
          };
        }
        throw error;
      }
    },
  );
  app.post('/v1/device/locations/batches', { bodyLimit: 256 * 1024 }, async (request, reply) => {
    const principal = await sessions.verifyRequest(request, exactBody(request));
    try {
      await events.checkQuota(principal.deviceId, 'POSITION');
      const batch = parseGpsBatch('POSITION', request.body, exactBody(request).length);
      const result = await events.ingestPositions(principal, batch, request.id);
      reply.code('pending_event_ids' in result ? 202 : 200);
      return result;
    } catch (error) {
      if (error instanceof GpsRateLimited) reply.header('Retry-After', error.retryAfter);
      if (error instanceof GpsValidationError) {
        reply.code(422);
        return {
          code: error.code,
          correlation_id: request.id,
          invalid_event_ids: error.invalidIds,
        };
      }
      throw error;
    }
  });
  app.get<{ Params: { device_id: string }; Querystring: Query }>(
    '/v1/admin/devices/:device_id/gps-sessions',
    async (request) => {
      const admin = await requireAdmin(request, adminAuth);
      const args = page(request.query, ['cursor', 'limit']);
      return events.readSessions(
        admin.id,
        request.id,
        request.params.device_id,
        args.cursor,
        args.limit,
      );
    },
  );
  app.get<{ Params: { device_id: string }; Querystring: Query }>(
    '/v1/admin/devices/:device_id/locations',
    async (request) => {
      const admin = await requireAdmin(request, adminAuth);
      const args = page(request.query, ['cursor', 'limit', 'from', 'to', 'session_id']);
      const reason = single(request.headers['x-geops-access-reason']);
      if (!reason) throw new ApiError(422, 'access_reason_required', 'Invalid request');
      return events.readPositions(
        admin.id,
        request.id,
        request.params.device_id,
        reason,
        request.query.from ?? '',
        request.query.to ?? '',
        args.cursor,
        args.limit,
        request.query.session_id,
      );
    },
  );
  app.get<{ Params: { device_id: string }; Querystring: Query }>(
    '/v1/admin/devices/:device_id/locations/preview',
    (request, reply) =>
      retryMapRead(reply, async () => {
        const admin = await requireAdmin(request, adminAuth);
        page(request.query, ['from', 'to', 'session_id']);
        const reason = single(request.headers['x-geops-access-reason']);
        if (!reason) throw new ApiError(422, 'access_reason_required', 'Invalid request');
        return events.readTrackPreview(
          admin.id,
          request.id,
          request.params.device_id,
          reason,
          request.query.from ?? '',
          request.query.to ?? '',
          request.query.session_id,
        );
      }),
  );
  app.get<{ Params: { device_id: string } }>(
    '/v1/admin/devices/:device_id/locations/latest',
    async (request) => {
      const admin = await requireAdmin(request, adminAuth);
      return events.readLatestPosition(admin.id, request.id, request.params.device_id);
    },
  );
}

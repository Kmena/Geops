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
  parseGpsV4Envelope,
} from './gps-event-contracts.js';
import { GpsRateLimited, type GpsEventService } from './gps-event-service.js';
import { DiagnosticValidationError, parseDiagnostic } from './device-diagnostics-contract.js';
import type { DeviceDiagnosticsService } from './device-diagnostics-service.js';

type Query = { cursor?: string; limit?: string; from?: string; to?: string; session_id?: string };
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
  ingest = { sessions, events },
  diagnostics?: DeviceDiagnosticsService,
): void {
  async function handleMixed(request: FastifyRequest, reply: FastifyReply, version: 2 | 3) {
    try {
      if (reply.raw.destroyed) return;
      const raw = exactBody(request);
      const principal = await ingest.sessions.verifyRequest(request, raw, 'gps-mixed');
      const result =
        version === 3
          ? await ingest.events.ingestOffline(
              principal,
              parseGpsV3Batch(request.body, raw.length),
              request.id,
            )
          : await ingest.events.ingestMixed(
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
    }
  }
  app.post('/v2/device/gps/batches', { bodyLimit: 256 * 1024 }, (request, reply) =>
    handleMixed(request, reply, 2),
  );
  app.post('/v3/device/gps/batches', { bodyLimit: 256 * 1024 }, (request, reply) =>
    handleMixed(request, reply, 3),
  );
  app.post('/v4/device/gps/batches', { bodyLimit: 272 * 1024 }, async (request, reply) => {
    if (reply.raw.destroyed) return;
    const raw = exactBody(request);
    const principal = await ingest.sessions.verifyRequest(request, raw, 'gps-mixed');
    try {
      const { batch, evidenceIds, diagnosticSnapshot } = parseGpsV4Envelope(
        request.body,
        raw.length,
      );
      let diagnosticAck: Awaited<ReturnType<DeviceDiagnosticsService['ingest']>> | null = null;
      let diagnosticError: string | null = null;
      // The diagnostic has its own durable receipt. A GPS failure or lost HTTP response
      // replays the same snapshot sequence and batch ID independently.
      if (diagnosticSnapshot !== undefined) {
        try {
          if (!diagnostics)
            throw new ApiError(422, 'diagnostic_unavailable', 'Invalid request', true);
          const snapshot = parseDiagnostic(
            diagnosticSnapshot,
            Buffer.byteLength(JSON.stringify(diagnosticSnapshot)),
          );
          diagnosticAck = await diagnostics.ingest(principal, snapshot, request.id);
        } catch (error) {
          if (error instanceof DiagnosticValidationError) diagnosticError = 'invalid_diagnostic';
          else if (error instanceof ApiError) diagnosticError = error.code;
          else throw error;
        }
      }
      const result = await ingest.events.ingestOffline(principal, batch, request.id, evidenceIds);
      reply.code('pending_event_ids' in result ? 202 : 200);
      return {
        ...result,
        ...(diagnosticAck ? { diagnostic_ack: diagnosticAck } : {}),
        ...(diagnosticError ? { diagnostic_error: diagnosticError } : {}),
      };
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
    (request, reply) =>
      retryMapRead(reply, async () => {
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
      }),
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
    (request, reply) =>
      retryMapRead(reply, async () => {
        const admin = await requireAdmin(request, adminAuth);
        return events.readLatestPosition(admin.id, request.id, request.params.device_id);
      }),
  );
}

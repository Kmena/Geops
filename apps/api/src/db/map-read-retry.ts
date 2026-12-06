import { randomInt } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { FastifyReply } from 'fastify';
import { ApiError } from '../errors.js';

function poolWaitExpired(error: unknown): boolean {
  return error instanceof Error && error.message === 'timeout exceeded when trying to connect';
}

function queryReadExpired(error: unknown): boolean {
  return error instanceof Error && error.message === 'Query read timeout';
}

function mapBusy(reply: FastifyReply): never {
  reply.header('Retry-After', '1');
  throw new ApiError(503, 'map_read_busy', 'Map temporarily unavailable');
}

/** Retry only map GETs, and only when pg-pool could not provide a connection. */
export async function retryMapRead<T>(reply: FastifyReply, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (queryReadExpired(error)) mapBusy(reply);
    if (!poolWaitExpired(error) || reply.raw.destroyed) throw error;
  }

  await setTimeout(randomInt(100, 201));
  if (!reply.raw.destroyed) {
    try {
      return await read();
    } catch (error) {
      if (!poolWaitExpired(error) && !queryReadExpired(error)) throw error;
    }
  }
  return mapBusy(reply);
}

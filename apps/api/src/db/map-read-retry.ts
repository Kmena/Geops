import { randomInt } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { FastifyReply } from 'fastify';
import { ApiError } from '../errors.js';

function poolWaitExpired(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'timeout exceeded when trying to connect' ||
      error.message === 'Connection terminated due to connection timeout')
  );
}

function queryReadExpired(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'Query read timeout' ||
      (error.message === 'canceling statement due to statement timeout' &&
        'code' in error &&
        error.code === '57014'))
  );
}

function mapBusy(reply: FastifyReply, cause: unknown): never {
  reply.header('Retry-After', '1');
  const error = new ApiError(503, 'map_read_busy', 'Map temporarily unavailable');
  error.cause = cause;
  throw error;
}

/** Retry a SELECT after a transient read timeout, before any result is audited. */
export async function retryMapSelect<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (!queryReadExpired(error)) throw error;
    await setTimeout(randomInt(100, 201));
    return read();
  }
}

/** Retry only map GETs, and only when pg-pool could not provide a connection. */
export async function retryMapRead<T>(reply: FastifyReply, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (queryReadExpired(error)) mapBusy(reply, error);
    if (!poolWaitExpired(error) || reply.raw.destroyed) throw error;
  }

  await setTimeout(randomInt(100, 201));
  if (reply.raw.destroyed) return mapBusy(reply, undefined);
  try {
    return await read();
  } catch (error) {
    if (!poolWaitExpired(error) && !queryReadExpired(error)) throw error;
    return mapBusy(reply, error);
  }
}

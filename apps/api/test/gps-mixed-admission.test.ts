import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import type { AdminAuthService } from '../src/admin-auth/service.js';
import { createApp } from '../src/app.js';
import type { DeviceSessionService } from '../src/device-identity/session.js';
import { ApiError } from '../src/errors.js';
import type { GpsEventService } from '../src/gps-event-service.js';

test('mixed GPS protocols share four admissions and a bounded waiting queue', async () => {
  const held = Promise.withResolvers<void>();
  const overloaded = Promise.withResolvers<void>();
  const timer = new AbortController();
  let active = 0;
  let maximum = 0;
  const app = createApp({
    readinessProbe: async () => true,
    logLevel: 'silent',
    adminAuth: {} as AdminAuthService,
    gpsEvents: {} as GpsEventService,
    deviceSessions: {
      async verifyRequest() {
        active++;
        maximum = Math.max(maximum, active);
        await held.promise;
        active--;
        throw new ApiError(401, 'controlled_test_rejection', 'Unauthorized', true);
      },
    } as unknown as DeviceSessionService,
  });

  try {
    await app.ready();
    const requests = Array.from({ length: 69 }, (_, index) =>
      app
        .inject({ method: 'POST', url: `/v${2 + (index % 2)}/device/gps/batches`, payload: {} })
        .then((response) => {
          if (response.statusCode === 429) overloaded.resolve();
          return response;
        }),
    );
    await Promise.race([
      overloaded.promise,
      setTimeout(3000, undefined, { signal: timer.signal }).then(() => {
        throw new Error('Expected one request to exceed the mixed GPS queue limit');
      }),
    ]);
    held.resolve();
    const replies = await Promise.all(requests);
    const blocked = replies.filter((reply) => reply.statusCode === 429);
    assert.equal(maximum, 4);
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0]?.headers['retry-after'], '2');
    assert.equal(blocked[0]?.json().code, 'gps_ingest_busy');
    assert.equal(replies.filter((reply) => reply.statusCode === 401).length, 68);
  } finally {
    held.resolve();
    timer.abort();
    await app.close();
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KmzService } from '../src/kmz/service.ts';

const sourceId = '00000000-0000-4000-8000-000000000001';
const actorId = '00000000-0000-4000-8000-000000000002';
const source = {
  id: sourceId,
  file_name: 'clientes.kmz',
  state: 'READY',
  purged_at: null,
  expires_at: new Date(Date.now() + 86_400_000),
};

test('a stored KMZ can start a fresh review without a client upload', async () => {
  const content = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const service = new KmzService({
    query: async () => ({ rows: [{ content }] }),
  });
  service.get = async (actor, id) => {
    assert.equal(actor, actorId);
    assert.equal(id, sourceId);
    return source;
  };
  service.upload = async (stream, actor, key, name, newReview, requestId, reviewOfId) => {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks), content);
    assert.deepEqual(
      [actor, key, name, newReview, requestId, reviewOfId],
      [actorId, 'review-retry-key', 'clientes.kmz', true, 'request-1', sourceId],
    );
    return { status: 202, body: { import_id: 'fresh' } };
  };
  assert.deepEqual(
    await service.newReviewFromStored(actorId, sourceId, 'review-retry-key', 'request-1'),
    { status: 202, body: { import_id: 'fresh' } },
  );
});

test('expired or purged KMZ files cannot be reused', async () => {
  const service = new KmzService({
    query: async () => {
      throw new Error('should not read file');
    },
  });
  service.get = async () => ({ ...source, expires_at: new Date(Date.now() - 1) });
  await assert.rejects(service.newReviewFromStored(actorId, sourceId, 'retry-key', 'request-1'), {
    statusCode: 410,
  });
  service.get = async () => ({ ...source, purged_at: new Date() });
  await assert.rejects(service.newReviewFromStored(actorId, sourceId, 'retry-key', 'request-1'), {
    statusCode: 410,
  });
});

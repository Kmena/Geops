import assert from 'node:assert/strict';
import test from 'node:test';
import {
  digest,
  parseGpsV3Batch,
  parseGpsV4Batch,
  parseGpsV4Envelope,
  GpsValidationError,
} from '../src/gps-event-contracts.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const session = {
  event_id: id(5),
  client_session_id: id(4),
  scheduled_session_id: id(6),
  type: 'STARTED',
  occurred_at: '2026-12-07T12:00:00Z',
  assignment_version: 7,
  boot_id: id(7),
  anchor_elapsed_realtime_ms: 1000,
  elapsed_realtime_ms: 2000,
  capture_anchor_id: id(8),
  reason_code: null,
};
const point = {
  event_id: id(9),
  client_session_id: id(4),
  assignment_version: 7,
  captured_at: '2026-12-07T12:01:00Z',
  latitude: 14.61000012,
  longitude: -90.52000034,
  accuracy_m: 8.5,
  boot_id: id(7),
  anchor_elapsed_realtime_ms: 1000,
  elapsed_realtime_ms: 62000,
  capture_anchor_id: id(8),
};
const v3 = {
  schema_version: 3,
  batch_id: id(1),
  device_id: id(2),
  installation_id: id(3),
  client_session_id: id(4),
  events: [
    { kind: 'SESSION', payload: session },
    { kind: 'POSITION', payload: point },
  ],
};
const v4 = {
  schema_version: 4,
  batch_id: id(1),
  device_id: id(2),
  installation_id: id(3),
  client_session_id: id(4),
  assignment_version: 7,
  entries: [
    [
      1,
      {
        event_id: session.event_id,
        scheduled_session_id: session.scheduled_session_id,
        type: session.type,
        occurred_at: session.occurred_at,
        boot_id: session.boot_id,
        anchor_elapsed_realtime_ms: session.anchor_elapsed_realtime_ms,
        elapsed_realtime_ms: session.elapsed_realtime_ms,
        capture_anchor_id: session.capture_anchor_id,
        reason_code: session.reason_code,
      },
    ],
    [
      0,
      [
        point.event_id,
        point.captured_at,
        point.latitude,
        point.longitude,
        point.accuracy_m,
        point.boot_id,
        point.anchor_elapsed_realtime_ms,
        point.elapsed_realtime_ms,
        point.capture_anchor_id,
      ],
    ],
  ],
};
const parse = (value: unknown) => parseGpsV4Batch(value, Buffer.byteLength(JSON.stringify(value)));

test('v4 expands exactly to v3 events and stable canonical digests', () => {
  const original = parseGpsV3Batch(v3, Buffer.byteLength(JSON.stringify(v3)));
  const compact = parse(v4);
  assert.deepEqual(compact, original);
  assert.equal(digest(compact).toString('hex'), digest(original).toString('hex'));
  for (let i = 0; i < compact.events.length; i++) {
    assert.equal(
      digest(compact.events[i]).toString('hex'),
      digest(original.events[i]).toString('hex'),
    );
  }
  assert.ok(Buffer.byteLength(JSON.stringify(v4)) < Buffer.byteLength(JSON.stringify(v3)));
});

test('v4 compact commercial evidence retains the exact observed fix and distinct tag', () => {
  const compact = { ...v4, entries: [v4.entries[0], [2, v4.entries[1][1]]] };
  const { batch, evidenceIds } = parseGpsV4Envelope(
    compact,
    Buffer.byteLength(JSON.stringify(compact)),
  );
  assert.deepEqual(evidenceIds, [point.event_id]);
  assert.deepEqual(batch.events[1], { kind: 'POSITION', payload: point });
  assert.deepEqual(parse(compact), batch);
});

test('v4 optional Alive is separate from GPS events and preserves the batch digest', () => {
  const alive = { schema_version: 1, signal_kind: 'ALIVE', sequence: 4 };
  const combined = { ...v4, diagnostic_snapshot: alive };
  const parsed = parseGpsV4Envelope(combined, Buffer.byteLength(JSON.stringify(combined)));
  assert.deepEqual(parsed.diagnosticSnapshot, alive);
  assert.deepEqual(parsed.batch, parse(v4));
  assert.equal(digest(parsed.batch).toString('hex'), digest(parse(v4)).toString('hex'));
  assert.equal(
    parseGpsV4Envelope(v4, Buffer.byteLength(JSON.stringify(v4))).diagnosticSnapshot,
    undefined,
  );
});

test('v4 rejects malformed, duplicated and manipulated observations', () => {
  const bad = [
    { ...v4, client_session_id: 'wrong' },
    { ...v4, assignment_version: -1 },
    { ...v4, entries: [[2, []]] },
    { ...v4, entries: [[0, [point.event_id]]] },
    { ...v4, entries: [v4.entries[0], v4.entries[0]] },
    {
      ...v4,
      entries: [
        [
          0,
          [
            point.event_id,
            point.captured_at,
            91,
            point.longitude,
            point.accuracy_m,
            point.boot_id,
            point.anchor_elapsed_realtime_ms,
            point.elapsed_realtime_ms,
            point.capture_anchor_id,
          ],
        ],
      ],
    },
    {
      ...v4,
      entries: [
        [
          0,
          [
            point.event_id,
            point.captured_at,
            point.latitude,
            point.longitude,
            0,
            point.boot_id,
            point.anchor_elapsed_realtime_ms,
            point.elapsed_realtime_ms,
            point.capture_anchor_id,
          ],
        ],
      ],
    },
    { ...v4, entries: [[1, { ...(v4.entries[0][1] as object), client_session_id: id(99) }]] },
  ];
  for (const candidate of bad) assert.throws(() => parse(candidate), GpsValidationError);
});

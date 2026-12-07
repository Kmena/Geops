import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGpsV4Envelope } from '../src/gps-event-contracts.js';
import { evaluateDwell, type DwellSample } from '../src/visit-dwell-engine.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const origin = Date.parse('2026-12-07T12:00:00Z');
const at = (minute: number) => new Date(origin + minute * 60_000).toISOString();
const meters = (latitude: number) => 6_371_008.8 * Math.abs(latitude * Math.PI / 180);
const params = {
  max_gap_s: 300, credit_cap_s: 300, uncertainty_guard_s: 0,
  max_accuracy_m: 25, boundary_tolerance_m: 0, max_speed_m_s: 50,
};

function fixture(radiusM: 60 | 100, offsets: number[], barriers: string[] = []) {
  const points = offsets.map((distance, minute) => ({
    event_id: id(minute + 1), client_session_id: id(200), assignment_version: 7,
    captured_at: at(minute), latitude: distance / 6_371_008.8 * 180 / Math.PI,
    longitude: 0, accuracy_m: 5, boot_id: id(201),
    anchor_elapsed_realtime_ms: 1000, elapsed_realtime_ms: 1000 + minute * 60_000,
    capture_anchor_id: id(202),
  }));
  let reference: typeof points[number] | null = null;
  const entries = points.map((point) => {
    const delta = reference === null ? Infinity :
      meters(point.latitude - reference.latitude);
    const trajectory = delta > 50;
    if (trajectory) reference = point;
    return [trajectory ? 0 : 2, [point.event_id, point.captured_at, point.latitude,
      point.longitude, point.accuracy_m, point.boot_id,
      point.anchor_elapsed_realtime_ms, point.elapsed_realtime_ms,
      point.capture_anchor_id]];
  });
  const wire = { schema_version: 4, batch_id: id(300), device_id: id(301),
    installation_id: id(302), client_session_id: id(200),
    assignment_version: 7, entries };
  const { batch, evidenceIds } = parseGpsV4Envelope(wire, Buffer.byteLength(JSON.stringify(wire)));
  const v3 = { schema_version: 3, batch_id: id(300), device_id: id(301),
    installation_id: id(302), client_session_id: id(200),
    events: points.map((payload) => ({ kind: 'POSITION', payload })) };
  const v3Bytes = Buffer.byteLength(JSON.stringify(v3));
  const v4Bytes = Buffer.byteLength(JSON.stringify(wire));
  assert.ok(v4Bytes < v3Bytes);
  const sample = (point: typeof points[number]): DwellSample => ({
    deviceId: id(301), eventId: point.event_id, sessionId: id(303), linkId: id(304),
    captureAnchorId: id(202), bootId: id(201), capturedAt: point.captured_at,
    receivedAt: at(point.elapsed_realtime_ms / 60_000 + 1), payloadDigest: point.event_id,
    accuracyM: point.accuracy_m, distanceM: meters(point.latitude), moveDistanceM: null,
    qualityState: 'DEVICE_REPORTED',
  });
  const legacy = points.map(sample);
  const adaptive = batch.events.map((event) => sample(event.payload as typeof points[number]));
  const evaluate = (samples: DwellSample[]) => evaluateDwell({ samples, barriers,
    radiusM, requiredS: 600, startsAt: at(0), endsAt: at(30), now: at(120), parameters: params });
  assert.deepEqual(adaptive, legacy);
  assert.deepEqual(evaluate(adaptive), evaluate(legacy));
  assert.equal(evidenceIds.length, entries.filter((entry) => entry[0] === 2).length);
  assert.equal(new Set(batch.events.map((event) => event.payload.event_id)).size, points.length);
  return { result: evaluate(adaptive), trajectory: points.length - evidenceIds.length,
    evidence: evidenceIds.length, v3Bytes, v4Bytes };
}

test('stationary ten-minute visit uses one trajectory and durable compact observations', () => {
  const sample = fixture(100, Array(12).fill(20));
  assert.equal(sample.trajectory, 1);
  assert.equal(sample.evidence, 11);
  assert.equal(sample.result.creditedS, 660);
  assert.equal(sample.result.status, 'COMPLETED');
  console.log(`W4_R1_WIRE v3_bytes=${sample.v3Bytes} v4_bytes=${sample.v4Bytes} ` +
    `requests_before=1 requests_after=1`);
});

test('sub-50 m crossing remains visible at minimum and default geofence radii', () => {
  for (const radius of [60, 100] as const) {
    const sample = fixture(radius, [radius - 20, radius + 20, radius - 20]);
    assert.equal(sample.trajectory, 1);
    assert.equal(sample.evidence, 2);
    assert.equal(sample.result.creditedS, 0);
  }
});

test('interruption and missing observations do not invent commercial dwell', () => {
  const sample = fixture(100, Array(12).fill(20), [at(5)]);
  assert.equal(sample.result.creditedS, 600);
  const sparse = fixture(100, [20, 20]);
  assert.equal(sparse.result.creditedS, 60);
});

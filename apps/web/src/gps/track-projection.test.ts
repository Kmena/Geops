import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RemotePosition } from './remote.js';
import { MAX_VISUAL_SPEED_M_S, projectTrack, visualFreshness } from './track-projection.js';

function point(id: string, second: number, extra: Partial<RemotePosition> = {}): RemotePosition {
  return {
    event_id: id,
    session_id: 'session-a',
    captured_at: new Date(Date.UTC(2026, 11, 4, 15, 0, second)).toISOString(),
    received_at: new Date(Date.UTC(2026, 11, 4, 15, 0, second + 15)).toISOString(),
    latitude: 14.6 + second / 100_000,
    longitude: -90.52,
    accuracy_m: 10,
    ...extra,
  };
}

test('orders by capture, reinserts late arrival and deduplicates IDs', () => {
  const early = point('a', 0, { received_at: point('a', 500).received_at });
  const result = projectTrack([point('c', 120), point('b', 60), point('b', 60), early]);
  assert.deepEqual(
    result.ordered.map((item) => item.event_id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    result.segments.map((segment) => segment.map((item) => item.event_id)),
    [['a', 'b', 'c']],
  );
  assert.equal(result.temporalGaps.length, 0);
});

test('time gaps are uncertain and delayed reception alone is not a gap', () => {
  const result = projectTrack([point('a', 0), point('b', 60), point('c', 420)]);
  assert.deepEqual(
    result.segments.map((part) => part.map((item) => item.event_id)),
    [['a', 'b'], ['c']],
  );
  assert.deepEqual(
    result.temporalGaps.map(([a, b]) => [a.event_id, b.event_id]),
    [['b', 'c']],
  );
});

test('spatial jump, invalid coordinate, low precision and session change do not create confirmed links', () => {
  const jump = point('jump', 120, { latitude: 16 });
  const invalid = point('invalid', 130, { latitude: 120 });
  const low = point('low', 180, { accuracy_m: 100 });
  const changed = point('changed', 240, { session_id: 'session-b' });
  const result = projectTrack([point('a', 0), point('b', 60), jump, invalid, low, changed]);
  assert.equal(MAX_VISUAL_SPEED_M_S, 50);
  assert.equal(result.rejectedCount, 1);
  assert.equal(result.spatialBreaks, 1);
  assert.equal(result.qualityBreaks, 1);
  assert.equal(result.temporalGaps.length, 0);
  assert.ok(result.ordered.some((item) => item.event_id === 'low'));
  assert.deepEqual(
    result.segments.map((part) => part.map((item) => item.event_id)),
    [['a', 'b'], ['jump'], ['changed']],
  );
  const session = projectTrack([point('a', 0), point('b', 60, { session_id: 'session-b' })]);
  assert.equal(session.sessionBreaks, 1);
  assert.equal(session.temporalGaps.length, 0);
});

test('empty and single point projections remain valid', () => {
  assert.equal(projectTrack([]).end, null);
  const single = projectTrack([point('one', 0)]);
  assert.equal(single.start?.event_id, 'one');
  assert.equal(single.end?.event_id, 'one');
  assert.equal(single.segments.length, 1);
});

test('visual sampling preserves continuity and explicit breaks', () => {
  const projected = projectTrack([
    point('start', 0),
    point('sampled', 600, { visual_simplified_continuity: true }),
    point('break', 660, { visual_break_before: true, visual_break_reason: 'TEMPORAL' }),
    point('end', 1260, { visual_simplified_continuity: true }),
  ]);
  assert.deepEqual(
    projected.segments.map((part) => part.map((item) => item.event_id)),
    [
      ['start', 'sampled'],
      ['break', 'end'],
    ],
  );
  assert.equal(projected.start?.event_id, 'start');
  assert.equal(projected.end?.event_id, 'end');
  assert.equal(projected.temporalGaps.length, 1);
});

test('freshness uses capture time at authorized 120/300 second boundaries', () => {
  const now = Date.UTC(2026, 11, 4, 15, 10, 0);
  const iso = (age: number) => new Date(now - age * 1000).toISOString();
  assert.equal(visualFreshness(iso(120), now), 'recent');
  assert.equal(visualFreshness(iso(121), now), 'stale');
  assert.equal(visualFreshness(iso(300), now), 'stale');
  assert.equal(visualFreshness(iso(301), now), 'known');
  assert.equal(visualFreshness('bad', now), 'known');
});

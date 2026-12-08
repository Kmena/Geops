import assert from 'node:assert/strict';
import test from 'node:test';
import { closestMapHit } from './map-hit.js';

test('nearby map points remain individually clickable after a popup closes', () => {
  const hits = [
    { x: 100, y: 100, radius: 22 },
    { x: 120, y: 100, radius: 22 },
  ];
  assert.equal(closestMapHit({ x: 101, y: 100 }, hits), 0);
  assert.equal(closestMapHit({ x: 119, y: 100 }, hits), 1);
  assert.equal(closestMapHit({ x: 119, y: 100 }, hits), 1);
  assert.equal(closestMapHit({ x: 160, y: 100 }, hits), null);
});

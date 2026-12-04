import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directionArrowPoints } from './track-direction.js';

test('arrows follow screen geometry in each cardinal direction', () => {
  const origin = { x: 0, y: 0 };
  assert.deepEqual(directionArrowPoints([[origin, { x: 110, y: 0 }]]), [{ x: 55, y: 0, angle: 0 }]);
  assert.deepEqual(directionArrowPoints([[origin, { x: 0, y: 110 }]]), [
    { x: 0, y: 55, angle: 90 },
  ]);
  assert.deepEqual(directionArrowPoints([[origin, { x: -110, y: 0 }]]), [
    { x: -55, y: 0, angle: 180 },
  ]);
  assert.deepEqual(directionArrowPoints([[origin, { x: 0, y: -110 }]]), [
    { x: 0, y: -55, angle: -90 },
  ]);
});

test('spacing carries across connected segments and resets at a gap', () => {
  assert.deepEqual(
    directionArrowPoints([
      [
        { x: 0, y: 0 },
        { x: 90, y: 0 },
        { x: 240, y: 0 },
      ],
    ]).map(({ x }) => Math.round(x)),
    [55, 165],
  );
  assert.deepEqual(
    directionArrowPoints([
      [
        { x: 0, y: 0 },
        { x: 90, y: 0 },
      ],
      [
        { x: 300, y: 0 },
        { x: 390, y: 0 },
      ],
    ]).map(({ x }) => Math.round(x)),
    [55, 355],
  );
});

test('projection stops reading points after the visual arrow cap', () => {
  let read = 0;
  function* points() {
    for (let x = 0; x < 1000; x += 10) {
      read += 1;
      yield { x, y: 0 };
    }
  }
  assert.equal(directionArrowPoints([points()], 10, 3).length, 3);
  assert.ok(read < 10);
});

test('short and repeated coordinates create no false arrows', () => {
  assert.deepEqual(
    directionArrowPoints([
      [
        { x: 0, y: 0 },
        { x: 54, y: 0 },
      ],
    ]),
    [],
  );
  assert.deepEqual(
    directionArrowPoints([
      [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 110, y: 0 },
      ],
    ]),
    [{ x: 55, y: 0, angle: 0 }],
  );
});

test('zoom recomputes density from projected pixel distances', () => {
  const atZoom = (scale: number) =>
    directionArrowPoints([
      [
        { x: 0, y: 0 },
        { x: 100 * scale, y: 0 },
      ],
    ]).length;
  assert.equal(atZoom(1), 1);
  assert.equal(atZoom(2), 2);
  assert.equal(atZoom(4), 4);
});

test('arrow count is capped and invalid spacing returns empty', () => {
  assert.equal(
    directionArrowPoints(
      [
        [
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
        ],
      ],
      10,
      5,
    ).length,
    5,
  );
  assert.deepEqual(
    directionArrowPoints(
      [
        [
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
        ],
      ],
      0,
    ),
    [],
  );
});

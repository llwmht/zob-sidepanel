import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE_MS, ease, offsets, dirOf } from '../../web/panel/slide.js';

test('ease goes from 0 to 1, always forward, fast first', () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  for (let i = 1; i <= 10; i++) assert.ok(ease(i / 10) > ease((i - 1) / 10), `at ${i / 10}`);
  assert.ok(ease(0.5) > 0.5);
  assert.equal(SLIDE_MS, 400);
});

test('offsets move both pages by a screen width, in the direction of the change', () => {
  assert.deepEqual(offsets(0, 1), { out: 0, in: 100 });
  assert.deepEqual(offsets(1, 1), { out: -100, in: 0 });
  assert.deepEqual(offsets(1, -1), { out: 100, in: 0 });
  assert.deepEqual(offsets(0, -1), { out: 0, in: -100 });
  assert.equal(offsets(0.5, 1).out, -100 * ease(0.5));
  assert.equal(offsets(0.5, 1).in - offsets(0.5, 1).out, 100, 'the two pages stay side by side');
  assert.deepEqual(offsets(1.3, 1), offsets(1, 1));
  assert.deepEqual(offsets(-0.2, 1), offsets(0, 1));
});

test('rotation and next go left; prev goes right (wrap-around included: the cause decides, not the index)', () => {
  assert.equal(dirOf('rotation'), 1);
  assert.equal(dirOf('next'), 1);
  assert.equal(dirOf('prev'), -1);
});

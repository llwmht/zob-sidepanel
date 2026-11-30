import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdState, glyph, pointInRect } from '../../web/widgets/macros/widget.js';

test('holdState fires at 1000 ms only', () => {
  assert.deepEqual(holdState(0, 0), { progress: 0, fire: false });
  assert.deepEqual(holdState(0, 500), { progress: 0.5, fire: false });
  assert.deepEqual(holdState(0, 999), { progress: 0.999, fire: false });
  assert.deepEqual(holdState(0, 1000), { progress: 1, fire: true });
  assert.deepEqual(holdState(0, 5000), { progress: 1, fire: true });
});

test('glyph falls back for unknown icons', () => {
  assert.notEqual(glyph('lock'), glyph('nope'));
  assert.equal(glyph('toString'), glyph('nope'));
});

test('pointInRect', () => {
  const r = { left: 10, top: 10, right: 50, bottom: 40 };
  assert.equal(pointInRect(20, 20, r), true);
  assert.equal(pointInRect(51, 20, r), false);
  assert.equal(pointInRect(20, 5, r), false);
});

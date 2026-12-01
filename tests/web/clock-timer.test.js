import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer } from '../../web/widgets/clock/timer.js';

test('timer runs, pauses, resumes and finishes while hidden', () => {
  const t = createTimer(0); assert.equal(t.state(0).state, 'idle');
  t.pick(25, 0); assert.equal(t.state(60000).left, 1440);
  t.tap(60000); assert.equal(t.state(600000).left, 1440); // paused
  t.tap(600000); assert.equal(t.state(600000 + 1440000 + 5000).state, 'done');
  t.tap(2100000); assert.equal(t.state(2100000).state, 'idle');
});

test('timer idle shows its full length, starts on a tap and ends at the right time', () => {
  const t = createTimer(0);
  assert.deepEqual(t.state(0), { state: 'idle', total: 1500, left: 1500, endsAt: null });
  t.tap(1000);
  const s = t.state(1500);
  assert.equal(s.state, 'running'); assert.equal(s.left, 1500); assert.equal(s.endsAt.getTime(), 1501000);
  assert.equal(t.state(1501000).left, 0); assert.equal(t.state(1501000).state, 'done');
});

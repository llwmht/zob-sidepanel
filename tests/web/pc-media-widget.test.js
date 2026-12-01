import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionFor, holdEnds } from '../../web/widgets/pc-media/widget.js';

test('play, pause, next and previous are media actions', () => {
  for (const a of ['play', 'pause', 'next', 'previous']) assert.deepEqual(actionFor(a), { type: 'media', action: a });
});

test('taps the PC cannot do, and the drags, send nothing', () => {
  for (const a of ['seek', 'shuffle', 'repeat', 'like', 'knob', 'volume', 'device:x', '', undefined]) assert.equal(actionFor(a), null);
});

test('what a tap shows holds until a pc.state asked over 1.1 s after the PC took the action, or 5 s', () => {
  const tapped = { at: 1000, doneAt: null };
  assert.equal(holdEnds(tapped, 4000, 4100), false); // the action has not answered: no answer is new enough
  assert.equal(holdEnds(tapped, 5900, 6000), true); // 5 s after the tap
  const done = { at: 1000, doneAt: 1300 };
  assert.equal(holdEnds(done, 1300, 1500), false); // asked at once: the PC's 1 s cache may still hold the old state
  assert.equal(holdEnds(done, 2400, 2500), false);
  assert.equal(holdEnds(done, 2401, 2500), true);
  assert.equal(holdEnds(done, null, 5999), false); // a redraw, no answer
  assert.equal(holdEnds(done, null, 6000), true);
});

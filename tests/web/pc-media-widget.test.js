import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionFor } from '../../web/widgets/pc-media/widget.js';

test('play, pause, next and previous are media actions', () => {
  for (const a of ['play', 'pause', 'next', 'previous']) assert.deepEqual(actionFor(a), { type: 'media', action: a });
});

test('taps the PC cannot do, and the drags, send nothing', () => {
  for (const a of ['seek', 'shuffle', 'repeat', 'like', 'knob', 'volume', 'device:x', '', undefined]) assert.equal(actionFor(a), null);
});

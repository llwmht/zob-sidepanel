import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickColours, GREY } from '../../web/widgets/spotify/colours.js';

const px = (r, g, b, n = 50) => Uint8ClampedArray.from(Array.from({ length: n }, () => [r, g, b, 255]).flat());

test('red pixels give a reddish main colour, a darker second and a light accent', () => {
  const [c0, c1, c2] = pickColours(px(220, 20, 20));
  assert.match(c0, /^#(e|f)/i);
  assert.ok(parseInt(c1.slice(1, 3), 16) < parseInt(c0.slice(1, 3), 16));
  assert.match(c2, /^#[0-9a-f]{6}$/i);
});

test('grey and empty input give GREY', () => {
  assert.deepEqual(pickColours(px(128, 128, 128)), GREY);
  assert.deepEqual(pickColours(new Uint8ClampedArray(0)), GREY);
});

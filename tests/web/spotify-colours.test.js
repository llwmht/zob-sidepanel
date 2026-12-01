import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickColours, coverColours, GREY } from '../../web/widgets/spotify/colours.js';

const px = (r, g, b, n = 50) => Uint8ClampedArray.from(Array.from({ length: n }, () => [r, g, b, 255]).flat());

test('red pixels give a reddish main colour, a darker second and a light accent', () => {
  const [c0, c1, c2] = pickColours(px(220, 20, 20));
  assert.match(c0, /^#(e|f)/i);
  assert.ok(parseInt(c0.slice(3, 5), 16) < 0x80 && parseInt(c0.slice(5, 7), 16) < 0x80);
  assert.ok(parseInt(c1.slice(1, 3), 16) < parseInt(c0.slice(1, 3), 16));
  assert.match(c2, /^#[0-9a-f]{6}$/i);
});

test('grey and empty input give GREY', () => {
  assert.deepEqual(pickColours(px(128, 128, 128)), GREY);
  assert.deepEqual(pickColours(new Uint8ClampedArray(0)), GREY);
});

test('grey with small noise stays GREY', () => {
  const a = new Uint8ClampedArray(4 * 576);
  for (let i = 0; i < a.length; i += 4) { a[i] = 128 + (i % 9) - 4; a[i + 1] = 128 + (i % 7) - 3; a[i + 2] = 128 - (i % 5) + 2; a[i + 3] = 255; }
  assert.deepEqual(pickColours(a), GREY);
});

test('the most common hue wins', () => {
  const [c0] = pickColours(Uint8ClampedArray.from([...px(20, 60, 220, 70), ...px(255, 140, 0, 30)]));
  assert.ok(parseInt(c0.slice(5, 7), 16) > parseInt(c0.slice(1, 3), 16));
});

test('coverColours keeps the 20 most recently asked covers', () => {
  // An image that never loads: its promise stays pending, so it stays cached.
  globalThis.Image = class {};
  try {
    const asked = Array.from({ length: 20 }, (_, i) => coverColours('cover:' + i));
    assert.equal(coverColours('cover:0'), asked[0]); // cached, and now the most recent
    coverColours('cover:20'); // a 21st: the oldest (cover:1) goes
    assert.equal(coverColours('cover:0'), asked[0]);
    assert.equal(coverColours('cover:2'), asked[2]);
    assert.notEqual(coverColours('cover:1'), asked[1]);
  } finally { delete globalThis.Image; }
});

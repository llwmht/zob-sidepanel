import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWallpaper, WALLPAPER_NAMES } from '../../web/shared/wallpapers.js';

// A canvas whose 2D context records every call and property set, so two drawings can be compared without pixels.
function fakeDoc() {
  const log = [];
  const grad = { addColorStop: (...a) => log.push(['stop', ...a]) };
  const ctx = new Proxy({}, {
    get: (_, k) => (k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      : k === 'putImageData' ? () => log.push([k]) // the grain differs by seed by design: only the drawing counts
      : k === 'createLinearGradient' || k === 'createRadialGradient' ? (...a) => { log.push([k, ...a]); return grad; }
        : (...a) => log.push([k, ...a])),
    set: (_, k, v) => { log.push(['set', k, typeof v === 'object' ? 'obj' : v]); return true; },
  });
  return { log, doc: { createElement: () => ({ getContext: () => ctx }) } };
}
const draw = (name, seed) => { const f = fakeDoc(); makeWallpaper(name, 64, 40, seed, f.doc); return JSON.stringify(f.log); };

test('every wallpaper draws the same picture for a seed and a different one for another seed', () => {
  for (const name of WALLPAPER_NAMES) {
    assert.equal(draw(name, 4242), draw(name, 4242), name);
    const seen = new Set([7, 8, 4242, 123457, 987654].map((s) => draw(name, s)));
    assert.equal(seen.size, 5, `${name}: Shuffle must change the picture`);
  }
});

test('seed 7, the default, keeps the reference picture: no mirror, no hue change', () => {
  for (const name of WALLPAPER_NAMES) {
    const log = draw(name, 7);
    assert.ok(!log.includes('hue-rotate'), name);
    assert.ok(log.includes('["scale",1,1]'), `${name}: not mirrored`);
  }
});

test('every animated wallpaper is a known one with a ripple', async () => {
  const { ANIMATED } = await import('../../web/shared/wallpapers.js');
  assert.deepEqual(Object.keys(ANIMATED), ['aurora', 'mesh', 'ribbon', 'lava', 'caustics']);
  for (const [name, m] of Object.entries(ANIMATED)) {
    assert.ok(WALLPAPER_NAMES.includes(name), name);
    for (const k of ['ax', 'ay', 'k', 'speed']) assert.ok(m[k] > 0 && m[k] < 3, `${name}.${k}`);
  }
});

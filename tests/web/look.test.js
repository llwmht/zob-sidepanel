import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLASS_PRESETS, DEFAULT_LOOK, parseLook, relativeLuminance, percentile, autoDim, nextSlide } from '../../web/shared/look.js';
import { rng, WALLPAPER_NAMES } from '../../web/shared/wallpapers.js';

const KEYS = ['refraction', 'edge', 'fringe', 'highlight', 'blur', 'saturation', 'dim', 'shadow'];
const values = (g) => KEYS.map((k) => g[k]);

test('presetsMatchSpec', () => {
  assert.deepEqual(values(GLASS_PRESETS.clear), [0.75, 32, 0.10, 0.12, 0.8, 1.1, 0.16, 0.28]);
  assert.deepEqual(values(GLASS_PRESETS.frosted), [0.8, 30, 0.08, 0.45, 14, 1.4, 0.30, 0.25]);
  assert.deepEqual(values(GLASS_PRESETS.subtle), [0.5, 24, 0.04, 0.2, 4, 1.15, 0.22, 0.20]);
  assert.deepEqual(DEFAULT_LOOK, {
    wallpaper: { kind: 'generated', name: 'strands', seed: 7 },
    slideshow: { on: false, minutes: 30, names: [], variants: true },
    glass: Object.assign({ preset: 'clear' }, GLASS_PRESETS.clear),
    solid: false,
  });
});

test('parseLook returns a fresh object', () => {
  const a = parseLook(undefined);
  a.glass.dim = 0.5;
  assert.equal(parseLook(undefined).glass.dim, 0.16);
  assert.equal(DEFAULT_LOOK.glass.dim, 0.16);
});

test('valid look is kept, custom preset too', () => {
  const look = { wallpaper: { kind: 'generated', name: 'bloom', seed: 42 },
    slideshow: { on: true, minutes: 60, names: ['ribbon', 'aurora'], variants: false },
    glass: Object.assign({ preset: 'custom' }, GLASS_PRESETS.frosted), solid: true };
  assert.deepEqual(parseLook(look), look);
});

test('slideshow: junk falls back, unknown and repeated names are dropped', () => {
  const s = parseLook({ slideshow: { on: 'yes', minutes: 7, names: ['mesh', 'nope', 'mesh', 'waves', 3], variants: 0 } }).slideshow;
  assert.deepEqual(s, { on: false, minutes: 30, names: ['mesh', 'waves'], variants: true });
});

test('nextSlide: the next name in order, round the list, a new seed only with variants', () => {
  const show = { names: ['mesh', 'waves', 'ribbon'], variants: true };
  assert.equal(nextSlide(show, { name: 'mesh' }, 0).name, 'waves');
  assert.equal(nextSlide(show, { name: 'ribbon' }, 0).name, 'mesh');
  assert.equal(nextSlide(show, { name: 'strands' }, 0).name, 'mesh'); // not in the list: its first
  assert.equal(nextSlide(show, null, .5).seed, 500000);
  assert.equal(nextSlide({ ...show, variants: false }, { name: 'mesh' }, .5).seed, 7);
});

test('relativeLuminanceOfWhiteIsOne', () => {
  assert.equal(relativeLuminance(255, 255, 255), 1);
  assert.equal(relativeLuminance(0, 0, 0), 0);
  // sRGB mid grey is about 0.216 linear.
  assert.ok(Math.abs(relativeLuminance(128, 128, 128) - 0.2159) < 0.001);
});

test('percentile90', () => {
  assert.equal(percentile([10, 1, 9, 2, 8, 3, 7, 4, 6, 5], 0.9), 9);
  assert.equal(percentile([0.4], 0.9), 0.4);
  assert.equal(percentile([], 0.9), 0);
});

test('autoDimRaisesOverBrightPanes', () => {
  assert.equal(autoDim(0.16, 0.9), 0.7);
  assert.equal(autoDim(0.16, 0.1), 0.16);
  assert.ok(Math.abs(autoDim(0.16, 0.4) - 0.55) < 1e-9);
  assert.equal(autoDim(0.16, 0), 0.16);
});

test('rngIsDeterministic', () => {
  const a = rng(7), b = rng(7), c = rng(8);
  const seqA = [a(), a(), a()], seqB = [b(), b(), b()], seqC = [c(), c(), c()];
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.deepEqual(WALLPAPER_NAMES, ['strands', 'chrome', 'bloom', 'frames', 'orbs', 'dunes', 'rings', 'prism', 'waves', 'horizon', 'nebula',
    'shards', 'lines', 'aurora', 'mesh', 'ribbon', 'lava', 'caustics']);
});

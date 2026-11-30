import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverSize, sendWallpaper, uploadSize, encodeToFit, MAX_WALLPAPER } from '../../web/editor/wallpaper-upload.js';

test('coverSizeFillsScreen', () => {
  for (const [iw, ih] of [[4000, 3000], [800, 1600], [1920, 1200], [300, 100]]) {
    const c = coverSize(iw, ih, 1920, 1200);
    assert.ok(c.x <= 0 && c.y <= 0, 'starts at or before the top left');
    assert.ok(c.x + c.w >= 1920 - 1e-9 && c.y + c.h >= 1200 - 1e-9, 'reaches the bottom right');
    assert.ok(Math.abs(c.x) < 1e-9 || Math.abs(c.y) < 1e-9, 'one side fits exactly');
  }
});

test('coverSizeKeepsAspect', () => {
  const c = coverSize(4000, 3000, 1920, 1200);
  assert.ok(Math.abs(c.w / c.h - 4 / 3) < 1e-9);
  assert.equal(c.w, 1920);
  assert.equal(c.y, -(1440 - 1200) / 2);
});

const blob = (size) => ({ size });
const answer = (status) => () => Promise.resolve({ status });

test('sendWallpaperMapsEveryAnswer', async () => {
  assert.deepEqual(await sendWallpaper(blob(10), answer(204)), { ok: true, message: 'Wallpaper uploaded' });
  assert.deepEqual(await sendWallpaper(blob(10), answer(413)), { ok: false, message: 'Image too large' });
  assert.deepEqual(await sendWallpaper(blob(10), answer(415)), { ok: false, message: 'Not a JPEG image' });
  assert.deepEqual(await sendWallpaper(blob(10), answer(401)), { ok: false, paired: false, message: 'Not paired' });
  assert.deepEqual(await sendWallpaper(blob(10), answer(500)), { ok: false, message: 'Upload failed (HTTP 500)' });
});

test('aRefusedBigUploadReadsTooLarge', async () => {
  const fail = () => Promise.reject(new TypeError('Failed to fetch'));
  assert.equal((await sendWallpaper(blob(MAX_WALLPAPER + 1), fail)).message, 'Image too large');
  assert.equal((await sendWallpaper(blob(1000), fail)).message, 'Cannot reach the tablet');
});

test('sendWallpaperPutsJpegWithTheHeader', async () => {
  let seen = null;
  const b = blob(5);
  await sendWallpaper(b, (url, opts) => { seen = [url, opts]; return Promise.resolve({ status: 204 }); });
  assert.equal(seen[0], '/wallpaper');
  assert.equal(seen[1].method, 'PUT');
  assert.equal(seen[1].headers['Content-Type'], 'image/jpeg');
  assert.equal(seen[1].headers['X-Sidepanel'], '1');
  assert.equal(seen[1].body, b);
});

test('uploadSizeUsesDensity', () => {
  assert.deepEqual(uploadSize({ width: 960, height: 600, density: 2 }), { width: 1920, height: 1200 });
  assert.deepEqual(uploadSize({ width: 1280, height: 800, density: 1.5 }), { width: 1920, height: 1200 });
  assert.deepEqual(uploadSize({ width: 1920, height: 1200 }), { width: 1920, height: 1200 }, 'no density: as is');
});

test('aBusyPhotoIsEncodedAgainAtLowerQuality', async () => {
  const tried = [];
  // 0.92 → 4 MiB, 0.85 → 3.2 MiB, 0.75 → 2.5 MiB
  const sizes = { 0.92: 4 << 20, 0.85: 3.2 * (1 << 20), 0.75: 2.5 * (1 << 20) };
  const encode = (q) => { tried.push(q); return Promise.resolve({ size: sizes[q] }); };
  assert.equal((await encodeToFit(encode)).size, sizes[0.75]);
  assert.deepEqual(tried, [0.92, 0.85, 0.75]);
});

test('aPhotoThatFitsIsEncodedOnce', async () => {
  const tried = [];
  const b = await encodeToFit((q) => { tried.push(q); return Promise.resolve({ size: 1000 }); });
  assert.equal(b.size, 1000);
  assert.deepEqual(tried, [0.92]);
});

test('noFitGivesTheLastTryAndNoBlobGivesNull', async () => {
  const big = await encodeToFit(() => Promise.resolve({ size: MAX_WALLPAPER + 1 }));
  assert.equal(big.size, MAX_WALLPAPER + 1);
  assert.equal(await encodeToFit(() => Promise.resolve(null)), null);
});

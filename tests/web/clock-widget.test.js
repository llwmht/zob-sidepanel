import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULTS, clockView } from '../../web/widgets/clock/widget.js';
import { STYLES } from '../../web/widgets/clock/styles.js';
import { boxFor } from '../../web/widgets/draw.js';

test('clock defaults are the manifest defaults', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/clock/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(DEFAULTS, Object.fromEntries(Object.entries(manifest.settings).filter(([, v]) => v.type !== 'place').map(([k, v]) => [k, v.default])));
});

test('a clock saved with no settings gets the default cities and countdown', () => {
  const now = new Date(2026, 11, 1, 10, 20);
  const v = clockView({ ...DEFAULTS }, now, { state: 'idle', total: 1500, left: 1500, endsAt: null }, null, 'c0-');
  assert.deepEqual(v.cities, ['London', 'New York', 'Tokyo']);
  assert.equal(v.countdown.label, 'Weekend'); assert.equal(v.countdown.weekly, true); assert.equal(v.countdown.at.getDay(), 5);
  assert.equal(v.sun, null); assert.equal(v.date, true); assert.equal(v.seconds, false);
  assert.match(STYLES.world(now, boxFor(4, 4), v).html, /Tokyo/);
  assert.doesNotMatch(STYLES.countdown(now, boxFor(4, 4), v).html, /Set a date/);
});

test('a one-off countdown shows 0 during its minute, then Passed', () => {
  const at = new Date(2026, 11, 1, 10, 20), view = (now) => clockView({ ...DEFAULTS, countdownAt: '2026-12-01 10:20' }, now, null, null, '');
  const during = new Date(2026, 11, 1, 10, 20, 30), after = new Date(2026, 11, 1, 10, 21);
  assert.doesNotMatch(STYLES.countdown(during, boxFor(4, 4), view(during)).html, /Passed/);
  assert.match(STYLES.countdown(after, boxFor(4, 4), view(after)).html, /Passed/);
  assert.equal(view(during).countdown.at.getTime(), at.getTime());
});

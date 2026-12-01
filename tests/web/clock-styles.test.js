import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES } from '../../web/widgets/clock/styles.js';
import { boxFor } from '../../web/widgets/draw.js';

const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4], [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const NOW = new Date(2026, 11, 1, 10, 20, 23);
const VIEW = { seconds: true, date: true, battery: 82, sun: { rise: 502, set: 1016 }, cities: ['London', 'New York', 'Tokyo'],
  countdown: { label: 'Weekend', at: new Date(2026, 11, 4, 18, 0), weekly: true }, timer: { state: 'running', total: 1500, left: 1068, endsAt: new Date(2026, 11, 1, 10, 38, 11) }, idPrefix: 'c0-' };
const clean = (out, where) => { for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where); };

test('the first 9 styles, in the manifest order', () => {
  assert.deepEqual(STYLE_NAMES.slice(0, 9), ['digital', 'analog', 'words', 'flip', 'world', 'dayRing', 'calendar', 'progress', 'arcs']);
});
test('every style at every size renders clean, with and without seconds, sun, battery', () => {
  for (const v of [VIEW, { ...VIEW, seconds: false, sun: null, battery: null }])
    for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](NOW, boxFor(gw, gh), v), `${s} ${gw}x${gh}`);
});
test('edge cases render clean: no cities, a sun that wraps past midnight, late evening words, a six-row month', () => {
  const odd = { ...VIEW, cities: [], sun: { rise: 1300, set: 400 }, date: false };
  for (const d of [NOW, new Date(2026, 7, 31, 23, 35, 59)])
    for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](d, boxFor(gw, gh), odd), `${s} ${gw}x${gh}`);
});
test('city names are escaped', () => {
  assert.ok(!STYLES.world(NOW, boxFor(4, 4), { ...VIEW, cities: ['<b>x'] }).html.includes('<b>x'));
});
test('world: local time first, then the known cities', () => {
  const html = STYLES.world(NOW, boxFor(4, 8), { ...VIEW, cities: ['Tokyo', 'Atlantis', 'New York'] }).html;
  const at = (s) => html.indexOf(s);
  assert.ok(at('Local time') >= 0 && at('Local time') < at('Tokyo') && at('Tokyo') < at('New York'));
  assert.ok(!html.includes('Atlantis'));
});
test('day ring without a location still renders a ring', () => {
  assert.match(STYLES.dayRing(NOW, boxFor(4, 4), { ...VIEW, sun: null }).html, /<svg/);
});
test('digital extras: week, sun times only with a location, battery only as a number', () => {
  const html = STYLES.digital(NOW, boxFor(8, 4), VIEW).html;
  assert.match(html, /Week 49/); assert.match(html, /08:22/); assert.match(html, /82%/);
  const bare = STYLES.digital(NOW, boxFor(8, 4), { ...VIEW, sun: null, battery: null }).html;
  assert.doesNotMatch(bare, /Sunrise|08:22|%/);
});
test('svg ids start with the view prefix', () => {
  for (const s of Object.keys(STYLES)) {
    const out = STYLES[s](NOW, boxFor(8, 4), VIEW);
    for (const str of [out.html, ...out.charts.map((c) => c(300, 120))]) for (const [, id] of str.matchAll(/id="([^"]+)"/g)) assert.ok(id.startsWith('c0-'), `${s} ${id}`);
  }
});
test('day ring keeps its sun line from 3 high, and its date on one line without a location', () => {
  for (const [gw, gh] of [[2, 3], [4, 3], [12, 3], [4, 4], [8, 4]]) assert.match(STYLES.dayRing(NOW, boxFor(gw, gh), VIEW).html, /Sunset in 6 h 36/, `${gw}x${gh}`);
  assert.match(STYLES.dayRing(NOW, boxFor(5, 1), { ...VIEW, sun: null }).html, /Tuesday 1 December/);
});
test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/clock/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.equal(manifest.settings.style.default, 'digital');
});
test('countdown: label escaped, past and missing targets', () => {
  assert.ok(!STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: { ...VIEW.countdown, label: '<b>x' } }).html.includes('<b>x'));
  assert.match(STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: { label: 'Trip', at: new Date(2026, 10, 1), weekly: false } }).html, /Passed/);
  assert.match(STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: null }).html, /Set a date in the editor/);
});
test('countdown: days, hours and minutes left', () => {
  assert.match(STYLES.countdown(NOW, boxFor(4, 4), VIEW).html, />3<[^]*>7<[^]*>39</); // Tue 10:20:23 to Fri 18:00
});
test('timer states', () => {
  for (const state of ['idle', 'running', 'paused', 'done']) assert.match(STYLES.timer(NOW, boxFor(4, 4), { ...VIEW, timer: { ...VIEW.timer, state } }).html, /data-timer/);
  for (const [gw, gh] of SIZES) assert.match(STYLES.timer(NOW, boxFor(gw, gh), VIEW).html, /data-timer="toggle"/, `${gw}x${gh}`);
  assert.match(STYLES.timer(NOW, boxFor(4, 4), VIEW).html, /data-timer="25"/);
  assert.match(STYLES.timer(NOW, boxFor(4, 4), { ...VIEW, timer: { ...VIEW.timer, state: 'done', left: 0 } }).html, /ck-flash/);
});
test('sky and timeline without a location', () => {
  for (const s of ['sky', 'timeline']) clean(STYLES[s](NOW, boxFor(4, 4), { ...VIEW, sun: null }), s);
  assert.doesNotMatch(STYLES.timeline(NOW, boxFor(8, 4), { ...VIEW, sun: null }).html, /Sunset|Sunrise/);
});
test('moon phase on a known full moon', () => {
  assert.match(STYLES.moon(new Date(Date.UTC(2026, 0, 3, 10)), boxFor(4, 4), VIEW).html, /Full moon/);
});

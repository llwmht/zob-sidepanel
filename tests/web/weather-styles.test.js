import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, STYLE_NAMES, rainSummary, skyOf } from '../../web/widgets/weather/styles.js';
import { parseWeather } from '../../web/widgets/weather/model.js';
import { SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW } from '../../web/widgets/weather/sample.js';
import { boxFor } from '../../web/widgets/draw.js';

const m = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW);
const SIZES = [[2, 1], [3, 2], [4, 4], [3, 4], [6, 2], [9, 2], [8, 4], [12, 8], [2, 8], [2, 3], [3, 3], [4, 3], [6, 3], [12, 3], [4, 5], [3, 6], [5, 7]];
const VIEW = { label: 'Paris', idPrefix: 'w0-' };
const clean = (out, where) => { for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where); };

test('the first 8 styles, in the manifest order', () => {
  assert.deepEqual(STYLE_NAMES.slice(0, 8), ['now', 'hourly', 'week', 'rain', 'sun', 'details', 'hero', 'compact']);
});
test('every style at every size renders clean', () => {
  for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](m, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
});
test('the label is escaped', () => {
  for (const s of Object.keys(STYLES)) assert.ok(!STYLES[s](m, boxFor(4, 4), { ...VIEW, label: '<b>x' }).html.includes('<b>x'), s);
});
test('gradient ids start with the view prefix', () => {
  for (const s of Object.keys(STYLES)) {
    const out = STYLES[s](m, boxFor(8, 4), VIEW);
    for (const c of out.charts) for (const [, id] of c(300, 120).matchAll(/id="([^"]+)"/g)) assert.ok(id.startsWith('w0-'), `${s} ${id}`);
  }
});
test('rainSummary', () => {
  assert.deepEqual(rainSummary(m), { line1: 'Rain in 20 min', line2: 'Heaviest around 12:45 · 1.9 mm/h' }); // per the sample
  assert.equal(rainSummary({ ...m, min15: null }).line1, 'Rain likely at 12:00');
  const dry = { ...m, min15: m.min15.map(() => 0), hours: m.hours.map((x) => ({ ...x, prob: 5, mm: 0 })) };
  assert.equal(rainSummary(dry).line1, 'No rain in the next 12 hours');
  assert.equal(rainSummary(dry).line2, '');
  const wet = (q) => ({ ...m, min15: q });
  assert.equal(rainSummary(wet([1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])).line1, 'Rain stops in 35 min'); // 12:15 from 11:40
  assert.equal(rainSummary(wet(Array(12).fill(1))).line1, 'Rain for the next 3 hours');
});
test('skyOf gives a gradient per sky', () => {
  const skies = new Set([['sun', true], ['sun', false], ['cloud', true], ['rain', true], ['snow', true], ['storm', true], ['fog', true]].map(([k, d]) => skyOf(k, d)));
  assert.equal(skies.size, 7);
  for (const s of skies) assert.match(s, /^linear-gradient\(/);
});
test('sun with no sunrise; negative temperatures', () => {
  const polar = { ...m, sun: { ...m.sun, rise: null, set: null, riseMin: null, setMin: null } };
  for (const [gw, gh] of SIZES) clean(STYLES.sun(polar, boxFor(gw, gh), VIEW), `sun ${gw}x${gh}`);
  const cold = { ...m, now: { ...m.now, t: -3.2 } };
  assert.ok(STYLES.now(cold, boxFor(4, 4), VIEW).html.includes('−3°'));
});
test('sun at night draws the moon', () => {
  const night = { ...m, place: { ...m.place, nowMin: 22 * 60 } };
  const svg = STYLES.sun(night, boxFor(4, 4), VIEW).charts.map((c) => c(300, 120)).join('');
  assert.match(svg, /#e5e5ea/);
});
test('details: the air tile only with air data; the pressure trend', () => {
  const box = boxFor(12, 8);
  assert.match(STYLES.details(m, box, VIEW).html, /Air quality/);
  assert.doesNotMatch(STYLES.details({ ...m, air: null }, box, VIEW).html, /Air quality/);
  assert.match(STYLES.details(m, box, VIEW).html, /Rising/); // 1018 now, 1020.9 in 3 hours
  const steady = { ...m, hours: m.hours.map((x) => ({ ...x, pres: 1018.5 })) };
  assert.match(STYLES.details(steady, box, VIEW).html, /Steady/);
});
test('missing fields show a dash', () => {
  const bare = { ...m, now: { ...m.now, feels: null, hum: null, uv: null, pres: null, vis: null } };
  for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](bare, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
  assert.match(STYLES.details(bare, boxFor(12, 8), VIEW).html, /—/);
});
test('no data at all still renders clean', () => {
  const empty = { ...m, hours: [], days: [], min15: null, air: null, sun: { rise: null, set: null, riseMin: null, setMin: null, daylightMin: null, deltaMin: null } };
  for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](empty, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES, rainSummary, skyOf } from '../../web/widgets/weather/styles.js';
import { parseWeather } from '../../web/widgets/weather/model.js';
import { SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW } from '../../web/widgets/weather/sample.js';
import { boxFor } from '../../web/widgets/draw.js';

const m = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW);
const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [4, 4], [3, 4], [6, 2], [9, 2], [8, 4], [12, 8], [2, 8], [2, 3], [3, 3], [4, 3], [6, 3], [12, 3], [4, 5], [3, 6], [5, 7]];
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
test('rainSummary: steady rain over all the live quarters lasts 3 hours', () => {
  const q = SAMPLE_FORECAST.minutely_15, f = { ...SAMPLE_FORECAST, minutely_15: { ...q, precipitation: q.precipitation.map(() => 0.5) } };
  for (const min of [0, 6]) assert.equal(rainSummary(parseWeather(f, null, SAMPLE_NOW + min * 60000)).line1, 'Rain for the next 3 hours');
});
test('rainSummary hourly: the current hour is "now", never a past clock time', () => {
  const at1240 = parseWeather(SAMPLE_FORECAST, null, SAMPLE_NOW + 60 * 60000); // 12:40, in the 12:00 to 15:00 shower
  assert.equal(rainSummary({ ...at1240, min15: null }).line1, 'Rain likely now');
  assert.equal(rainSummary({ ...m, min15: null }).line1, 'Rain likely at 12:00');
});
test('Rain axis: only the first and last marks when narrow', () => {
  const marks = (mm, gw) => { const b = boxFor(gw, 4), out = STYLES.rain(mm, b, VIEW); return out.charts.at(-1)(b.w - 2.8 * b.u, 60).match(/<text/g).length; };
  for (const mm of [m, { ...m, min15: null }]) { assert.equal(marks(mm, 2), 2); assert.equal(marks(mm, 4), 4); }
});
test('Clock marks an hour wet by the same rule as Rain', () => {
  const x = { ...m, min15: null, hours: m.hours.map((h, i) => ({ ...h, mm: 0, prob: i === 2 ? 40 : 10 })) };
  assert.equal(rainSummary(x).line1, 'No rain in the next 12 hours');
  assert.doesNotMatch(STYLES.clock(x, boxFor(4, 4), VIEW).html, /#64d2ff"\/>/);
});
test('Air chips: µg/m³ when every chip fits, no unit otherwise', () => {
  assert.match(STYLES.air(m, boxFor(12, 8), VIEW).html, /µg\/m³/);
  assert.doesNotMatch(STYLES.air(m, boxFor(6, 4), VIEW).html, /µg/);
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
test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/weather/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
});
test('Air without air data says so; Details drops its air tile', () => {
  const noAir = { ...m, air: null };
  assert.ok(STYLES.air(noAir, boxFor(4, 4), VIEW).html.includes('Air quality unavailable'));
  assert.ok(!STYLES.details(noAir, boxFor(12, 8), VIEW).html.includes('Air quality'));
});
test('Yesterday says how today compares', () => {
  const html = STYLES.yesterday(m, boxFor(4, 4), VIEW).html;
  assert.match(html, /\d° (colder|warmer) than yesterday|Same as yesterday/);
  const vs = (t, y) => STYLES.yesterday({ ...m, now: { ...m.now, t }, yesterday: [y, ...m.yesterday.slice(1)] }, boxFor(4, 4), VIEW).html;
  assert.match(vs(6.4, 7.5), /Same as yesterday/); // rounds to 1°: within 1°
  assert.match(vs(6.4, 9), /3° colder than yesterday/);
  assert.match(vs(9, 6), /3° warmer than yesterday/);
  assert.match(STYLES.yesterday(m, boxFor(2, 1), VIEW).html, /yesterday/); // the sentence wins over the temperature
});
test('band shows the week from 4 cells wide', () => {
  assert.match(STYLES.band(m, boxFor(4, 4), VIEW).html, /7 days/);
  assert.match(STYLES.band(m, boxFor(3, 4), VIEW).html, /4 days/);
});
test('Air: the AQI in words, very poor air, the worst hour', () => {
  assert.match(STYLES.air(m, boxFor(4, 4), VIEW).html, /Good|Fair|Moderate|Poor/);
  const bad = { ...m, air: { ...m.air, aqi: 95, hours: m.air.hours.map((v, i) => (i === 3 ? 120 : 85)) } };
  for (const [gw, gh] of SIZES) clean(STYLES.air(bad, boxFor(gw, gh), VIEW), `air ${gw}x${gh}`);
  assert.match(STYLES.air(bad, boxFor(3, 2), VIEW).html, /Very poor/);
});
test('the chart styles with holes in the data render clean', () => {
  const holes = { ...m,
    hours: m.hours.map((x, i) => (i % 3 ? x : { ...x, t: null, wind: null, gust: null, prob: null, dir: null })),
    yesterday: m.yesterday.map((v, i) => (i % 4 ? v : null)), grid: m.grid.map((r, i) => (i === 2 ? r.map(() => null) : r)),
    days: m.days.map((d, i) => (i === 1 ? { ...d, lo: null, hi: null, prob: null } : d)),
    air: { ...m.air, pm10: null, hours: m.air.hours.map((v, i) => (i % 5 ? v : null)) } };
  const one = { ...m, hours: m.hours.slice(0, 1), yesterday: m.yesterday.slice(0, 1), days: m.days.slice(0, 1), grid: m.grid.slice(0, 1), air: { ...m.air, hours: [40] } };
  for (const s of ['band', 'heatmap', 'clock', 'wind', 'yesterday', 'air']) for (const [gw, gh] of SIZES) {
    clean(STYLES[s](holes, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh} holes`);
    clean(STYLES[s](one, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh} one`);
  }
});
test('heatmap draws the now line; clock shades the night', () => {
  const heat = STYLES.heatmap(m, boxFor(6, 4), VIEW).charts.map((c) => c(300, 120)).join('');
  assert.match(heat, /stroke="#fff"/);
  const dial = STYLES.clock(m, boxFor(4, 4), VIEW).html;
  assert.match(dial, /opacity="\.45"/);
});
test('heatmap: a blue dot in each wet hour, larger when it rains harder, and Rain in the key; none when dry', () => {
  const day = (wet) => Array.from({ length: 24 }, (_, k) => ({ mm: wet[k] ?? 0, prob: wet[k] ? 80 : 10 }));
  const rainy = { ...m, rainGrid: [day({ 9: 0.2, 18: 3 }), ...m.rainGrid.slice(1).map(() => day({}))] };
  const out = STYLES.heatmap(rainy, boxFor(12, 4), VIEW), svg = out.charts[0](1200, 300);
  const rs = [...svg.matchAll(/<circle [^>]*r="([\d.]+)"[^>]*fill="#64d2ff"/g)].map((x) => +x[1]);
  assert.equal(rs.length, 2); assert.ok(rs[1] > rs[0], 'heavier rain, larger dot');
  assert.match(out.html, />Rain</);
  const dry = { ...m, rainGrid: m.rainGrid.map(() => day({})) }, d = STYLES.heatmap(dry, boxFor(12, 4), VIEW);
  assert.doesNotMatch(d.charts[0](1200, 300), /<circle/); assert.doesNotMatch(d.html, />Rain</);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stateOf, estimate } from '../../web/widgets/battery/format.js';
import { STYLES, STYLE_NAMES } from '../../web/widgets/battery/styles.js';
import { boxFor, textW } from '../../web/widgets/draw.js';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const MIN = 60000, DAY = 24 * 60 * MIN;
const GREEN = '#30d158', ORANGE = '#ff9f0a', RED = '#ff453a';
// One point every `step` minutes, the last one at NOW, oldest first.
const hist = (levels, plugged = null, step = 5) => levels.map((level, i) => ({ t: NOW - (levels.length - 1 - i) * step * MIN, level, plugged }));
const flat = (level, minutes, plugged) => hist(Array(minutes / 5 + 1).fill(level), plugged);
const ramp = (from, to, minutes, plugged) => hist(Array.from({ length: minutes / 5 + 1 }, (_, i) => +(from + (to - from) * i / (minutes / 5)).toFixed(1)), plugged);

const BATS = {
  full: { level: 100, charging: true, status: 'full', plugged: 'ac', temperature: 31.5, health: 'good', history: flat(100, 120, 'ac') },
  charging: { level: 62, charging: true, status: 'charging', plugged: 'usb', temperature: 34.2, health: 'good', history: ramp(50, 62, 60, 'usb') },
  held: { level: 57, charging: true, status: 'charging', plugged: 'ac', temperature: 30.1, health: 'good', history: flat(57, 120, 'ac') },
  low: { level: 18, charging: false, status: 'discharging', plugged: null, temperature: 28.9, health: 'good', history: ramp(27, 18, 60, null) },
  critical: { level: 7, charging: false, status: 'discharging', plugged: null, temperature: 27.4, health: 'overheat', history: ramp(13, 7, 60, null) },
  unknown: { level: 50, charging: false, status: 'unknown', plugged: null, temperature: null, health: 'unknown', history: [] },
  old: { level: 62, charging: true },
};
const SIZES = [[2, 1], [3, 1], [6, 1], [9, 1], [2, 2], [3, 2], [6, 2], [3, 4], [4, 4], [8, 4], [12, 8], [2, 8]];
const VIEW = { now: NOW, idPrefix: 'b0-' };

test('estimate: null with too little history', () => {
  assert.equal(estimate(undefined, NOW), null);
  assert.equal(estimate([], NOW), null);
  assert.equal(estimate([{ t: NOW, level: 50, plugged: null }], NOW), null);
  assert.equal(estimate(ramp(55, 50, 15, null), NOW), null, 'under 20 minutes');
  assert.equal(estimate(ramp(51, 50, 60, null), NOW), null, 'moved under 2 points');
  assert.equal(estimate([{ t: NOW - 3 * 60 * MIN, level: 90, plugged: null }, ...flat(50, 30, null)], NOW), null, 'older points are left out');
});

test('estimate: only the points since the last plug change count', () => {
  const h = [...ramp(80, 60, 50, 'ac').map((p) => ({ ...p, t: p.t - 10 * MIN })), ...ramp(60, 59, 10, null)];
  assert.equal(estimate(h, NOW), null);
});

test('estimate: minutes to 0 % falling, to 100 % rising', () => {
  assert.equal(estimate(ramp(50, 44, 60, null), NOW), 440); // 0.1 point a minute, 44 left
  assert.equal(estimate(ramp(40, 52, 60, 'usb'), NOW), 240); // 0.2 a minute, 48 to go
});

test('stateOf: the owner\'s tablet, plugged and flat at 57 % for 2 h, is held', () => {
  assert.deepEqual(pick(stateOf(BATS.held, NOW)), { kind: 'held', words: 'Plugged in · Held', colour: GREEN, time: '' });
});

test('stateOf: rising while plugged is charging, with the time to full', () => {
  const b = { ...BATS.charging, level: 52, history: ramp(40, 52, 60, 'usb') };
  assert.deepEqual(pick(stateOf(b, NOW)), { kind: 'charging', words: 'Charging · USB', colour: GREEN, time: 'Full in 4 h 00' });
  assert.equal(stateOf({ ...b, plugged: 'wireless', history: ramp(40, 52, 60, 'wireless') }, NOW).words, 'Charging · Wireless');
  assert.equal(stateOf({ ...b, level: 92, history: ramp(80, 92, 60, 'ac'), plugged: 'ac' }, NOW).time, 'Full in 40 min');
});

test('stateOf: with under 30 minutes of plugged history, Android\'s status as is', () => {
  const b = { ...BATS.held, history: flat(57, 20, 'ac') };
  assert.deepEqual(pick(stateOf(b, NOW)), { kind: 'charging', words: 'Charging · Plugged in', colour: GREEN, time: '' });
  // Plugged 10 minutes ago after an hour on battery: not enough plugged history to call it held.
  const just = [...ramp(70, 60, 50, null).map((p) => ({ ...p, t: p.t - 10 * MIN })), ...flat(60, 10, 'ac')];
  assert.equal(stateOf({ ...b, level: 60, history: just }, NOW).kind, 'charging');
  assert.deepEqual(pick(stateOf({ ...b, status: 'discharging', charging: false }, NOW)), { kind: 'plugged', words: 'Plugged in', colour: GREEN, time: '' });
  // After hours with the app off, a point from before the gap is no base.
  const gap = [{ t: NOW - 3 * 60 * MIN, level: 80, plugged: 'ac' }, ...ramp(40, 44, 10, 'ac')];
  assert.equal(stateOf({ ...b, level: 44, history: gap }, NOW).kind, 'charging');
});

// The owner's charge limiter from NOW - 12 h, minute by minute: plugged at 55 %, up a point every 5 min to 60 %, then
// down a point every `fall` min to 55 %, again and again. The history as BatteryHistory keeps it: a point on a change
// or after 5 min, after an hour on battery. at(m) is the reply at minute m, true the minute's ground truth.
function limiter(fall) {
  const levels = [];
  for (let m = 0, l = 55, up = true, since = 0; m <= 12 * 60; m++) {
    levels.push(l);
    if (++since === (up ? 5 : fall)) { l += up ? 1 : -1; since = 0; if (l === 60 || l === 55) up = l === 55; }
  }
  const t = (m) => NOW - (levels.length - 1 - m) * MIN;
  const history = [{ t: t(0) - 60 * MIN, level: 58, plugged: null }];
  levels.forEach((level, m) => { if (!m || level !== levels[m - 1] || t(m) - history[history.length - 1].t >= 5 * MIN) history.push({ t: t(m), level, plugged: 'ac' }); });
  const at = (m) => ({ level: levels[m], charging: true, status: 'charging', plugged: 'ac', temperature: 30, health: 'good', history });
  const truth = (m) => { let c = m; while (c > 0 && levels[c] === levels[c - 1]) c--; return { rose: c > 0 && levels[c] > levels[c - 1], ago: m - c }; };
  return { levels, t, at, truth };
}
const minutesOf = (time) => { const [, h, mm, m] = time.match(/^Full in (?:(\d+) h (\d+)|(\d+) min)$/); return h ? h * 60 + +mm : +m; };

test('stateOf: under the charge limiter, charging only within 15 min of a rise, held otherwise, never a made-up time', () => {
  for (const fall of [8, 40]) {
    const { levels, t, at, truth } = limiter(fall);
    let timed = 0;
    for (let m = 60; m < levels.length; m++) {
      const st = stateOf(at(m), t(m)), { rose, ago } = truth(m), where = `fall 1/${fall} min, minute ${m}, ${levels[m]} %`;
      assert.equal(st.kind, rose && ago <= 15 ? 'charging' : 'held', where);
      if (st.kind === 'held') assert.equal(st.time, '', where);
      else if (st.time) { timed++; assert.ok(minutesOf(st.time) <= 24 * 60, `${where}: ${st.time}`); }
    }
    assert.ok(timed > 0, `fall 1/${fall} min: a "Full in" on the climbs`);
  }
});

test('stateOf: flat for hours, then climbing, gets a time from the climb only', () => {
  const b = { ...BATS.held, level: 63, history: hist([...Array(37).fill(57), 58, 59, 60, 61, 62, 63], 'ac') };
  assert.deepEqual(pick(stateOf(b, NOW)), { kind: 'charging', words: 'Charging · Plugged in', colour: GREEN, time: 'Full in 3 h 05' });
  // 2 points in 10 min, counted from the point the climb rose from.
  assert.equal(stateOf({ ...b, level: 57, history: hist([55, 55, 56, 57], 'ac') }, NOW).time, 'Full in 3 h 35');
  // A rise after a gap of hours is the climb's start, not part of its rate.
  const gap = [{ t: NOW - 4 * 60 * MIN, level: 57, plugged: 'ac' }, { t: NOW - 3 * 60 * MIN, level: 58, plugged: 'ac' }, ...hist([59, 60, 61, 62], 'ac')];
  assert.equal(stateOf({ ...b, level: 62, history: gap }, NOW).time, 'Full in 3 h 10');
});

test('stateOf: 100 % while plugged reads full, whatever Android says', () => {
  assert.deepEqual(pick(stateOf({ ...BATS.full, status: 'charging' }, NOW)), { kind: 'full', words: 'Plugged in · Full', colour: GREEN, time: '' });
  assert.equal(stateOf({ level: 100, charging: true }, NOW).kind, 'full');
});

test('stateOf: on battery, low and critical with the time left', () => {
  assert.deepEqual(pick(stateOf(BATS.low, NOW)), { kind: 'battery', words: 'On battery · Low', colour: ORANGE, time: '2 h 00 left' });
  assert.deepEqual(pick(stateOf(BATS.critical, NOW)), { kind: 'battery', words: 'On battery · Low', colour: RED, time: '1 h 10 left' });
  assert.deepEqual(pick(stateOf({ ...BATS.unknown, level: 21 }, NOW)), { kind: 'battery', words: 'On battery', colour: GREEN, time: '' });
  // A rising level on battery is noise: no "left" from it.
  assert.equal(stateOf({ ...BATS.low, history: ramp(10, 18, 60, null) }, NOW).time, '');
});

test('stateOf: an older page\'s {level, charging} only', () => {
  assert.deepEqual(pick(stateOf(BATS.old, NOW)), { kind: 'charging', words: 'Charging', colour: GREEN, time: '' });
  assert.deepEqual(pick(stateOf({ level: 18, charging: false }, NOW)), { kind: 'battery', words: 'On battery · Low', colour: ORANGE, time: '' });
});

const pick = ({ kind, words, colour, time }) => ({ kind, words, colour, time });
const all = (out) => [out.html, ...out.charts.map((c) => c(300, 120))].join('');

test('STYLE_NAMES matches the manifest options, in order; default ring', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/battery/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.deepEqual(manifest.settings.style.options, [['ring', 'Ring'], ['cell', 'Cell'], ['big', 'Big'], ['gauge', 'Gauge'], ['history', 'History'], ['details', 'Details'], ['segments', 'Segments'], ['strip', 'Strip']]);
  assert.equal(manifest.settings.style.default, 'ring');
  assert.equal(manifest.settings.style.preview, true);
  assert.equal(manifest.description, 'Tablet battery level, charging and history, in 8 styles');
});

test('the 8 styles at every size and state render clean, text at 2vmin or more, weights 300-600', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) for (const [k, b] of Object.entries(BATS)) {
    const out = STYLES[s](b, boxFor(gw, gh), VIEW), html = all(out), where = `${s} ${gw}x${gh} ${k}`;
    assert.deepEqual(out.charts, [], where);
    assert.doesNotMatch(html, /NaN|undefined|null|Infinity/, where);
    for (const [, v] of html.matchAll(/font-size:([\d.]+)vmin/g)) assert.ok(+v >= 2, `${where}: ${v}vmin`);
    assert.doesNotMatch(html, /font-size:[\d.]+em/, `${where}: em sizes need a max(2vmin, …)`);
    for (const [, v] of html.matchAll(/font-weight:(\d+)/g)) assert.ok(+v >= 300 && +v <= 600, `${where}: weight ${v}`);
    assert.match(html, new RegExp(`>${stateOf(b, NOW).level}%?<`), `${where}: the %`); // Details: "62%" in one node
  }
});

test('no line of text is wider than the cell', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) for (const [k, b] of Object.entries(BATS)) {
    const box = boxFor(gw, gh), W = box.w / box.u, html = STYLES[s](b, box, VIEW).html;
    for (const [, size, text] of html.matchAll(/font-size:([\d.]+)vmin[^>]*>([^<]+)</g)) assert.ok(textW(text, +size) <= W, `${s} ${gw}x${gh} ${k}: "${text}" at ${size}`);
  }
});

test('the state words show from 2 high, and the bolt only while charging', () => {
  for (const s of STYLE_NAMES.filter((x) => x !== 'details')) {
    assert.match(STYLES[s](BATS.held, boxFor(4, 4), VIEW).html, /Plugged in · Held/, s);
    assert.match(STYLES[s](BATS.low, boxFor(8, 4), VIEW).html, /On battery · Low[\s\S]*2 h 00 left/, s);
    assert.match(STYLES[s](BATS.full, boxFor(3, 2), VIEW).html, /Full/, s);
  }
  for (const s of STYLE_NAMES) assert.doesNotMatch(STYLES[s](BATS.held, boxFor(4, 4), VIEW).html, /M13 2/, `${s}: no bolt while held`);
  for (const s of ['ring', 'cell', 'big', 'gauge', 'strip']) {
    assert.match(STYLES[s]({ ...BATS.charging, level: 52, history: ramp(40, 52, 60, 'usb') }, boxFor(4, 4), VIEW).html, /M13 2/, `${s}: bolt`);
  }
});

test('one cell high: rings and dials are a small mark with the % beside it', () => {
  for (const s of ['ring', 'gauge']) for (const gw of [2, 3, 6, 9]) {
    const html = STYLES[s](BATS.low, boxFor(gw, 1), VIEW).html;
    assert.ok(html.indexOf('</svg>') < html.indexOf('>18<'), `${s} ${gw}x1`);
  }
});

test('low and critical colour the %, the ring and the dial', () => {
  for (const s of STYLE_NAMES) {
    assert.match(STYLES[s](BATS.low, boxFor(4, 4), VIEW).html, /#ff9f0a/, s);
    assert.match(STYLES[s](BATS.critical, boxFor(4, 4), VIEW).html, /#ff453a/, s);
  }
});

// The stroke path of the History chart (the area and the bolt also hold an M).
const line24 = (html) => (html.match(/<path d="([^"]+)" fill="none" stroke="#/) || [])[1];

test('History: the line breaks at a gap over 15 minutes, not at 15', () => {
  const gapped = [...ramp(90, 80, 120, null).map((p) => ({ ...p, t: p.t - 5 * 60 * MIN })), ...ramp(60, 55, 60, null)];
  assert.equal(line24(STYLES.history({ ...BATS.low, history: gapped }, boxFor(4, 4), VIEW).html).match(/M/g).length, 2);
  const steady = hist(Array.from({ length: 9 }, (_, i) => 60 - i), null, 15);
  assert.equal(line24(STYLES.history({ ...BATS.low, history: steady }, boxFor(4, 4), VIEW).html).match(/M/g).length, 1);
});

test('History: green bands only where the level rose while plugged', () => {
  assert.match(STYLES.history(BATS.charging, boxFor(4, 4), VIEW).html, /<rect /);
  assert.doesNotMatch(STYLES.history(BATS.held, boxFor(4, 4), VIEW).html, /<rect /, 'held flat: no band');
  // A slow charge, +1 % every 10 min over 2 h with a flat 5-min point between each rise: one band, not 12.
  const slow = hist(Array.from({ length: 25 }, (_, i) => 50 + Math.floor(i / 2)), 'ac');
  assert.equal(STYLES.history({ ...BATS.charging, level: 62, history: slow }, boxFor(4, 4), VIEW).html.match(/<rect /g).length, 1);
  // On battery, then plugged and rising: the band starts at the first rise, ends at the last.
  const [b] = STYLES.history({ ...BATS.charging, level: 54, history: [...hist([60, 58, 56, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54], null).map((p) => ({ ...p, t: p.t - 30 * MIN })), ...hist([54, 54, 56, 57, 57], 'ac').map((p) => ({ ...p, t: p.t - 10 * MIN })), { t: NOW, level: 57, plugged: 'ac' }] }, boxFor(4, 4), VIEW).html.match(/<rect [^>]+>/g);
  const x = (ago) => ((DAY - ago * MIN) / DAY * 100).toFixed(2);
  assert.match(b, new RegExp(`x="${x(25)}" y="0" width="${(x(15) - x(25)).toFixed(2)}"`), 'from 25 to 15 min ago');
  assert.match(STYLES.history(BATS.low, boxFor(4, 3), VIEW).html, /24 h ago[\s\S]*Now/);
});

test('History is Big under 1 h of history, one cell high, or without room', () => {
  for (const [b, box] of [[{ ...BATS.low, history: ramp(27, 18, 55, null) }, boxFor(4, 4)], [BATS.old, boxFor(4, 4)], [BATS.low, boxFor(6, 1)], [BATS.unknown, boxFor(8, 4)]]) {
    assert.deepEqual(STYLES.history(b, box, VIEW), STYLES.big(b, box, VIEW));
  }
  assert.notDeepEqual(STYLES.history(BATS.low, boxFor(4, 2), VIEW), STYLES.big(BATS.low, boxFor(4, 2), VIEW));
});

const rowsOf = (html) => [...html.matchAll(/>([^<]+)<\/span><span style="font-size:([\d.]+)vmin[^"]*?(?:;color:(#\w+))?">([^<]+)</g)].map(([, k, size, col, v]) => [k, v, col || '', +size]);

test('Details: the rows, health in orange when not good, a dash for missing values', () => {
  const got = (b) => rowsOf(STYLES.details(b, boxFor(4, 4), VIEW).html).map(([k, v, col]) => [k, v, col]);
  assert.deepEqual(got(BATS.critical), [['Level', '7%', RED], ['Power', 'Battery', ''], ['Status', 'Discharging', ''], ['Time left', '1 h 10', ''], ['Temperature', '27.4 °C', ''], ['Health', 'Overheat', ORANGE]]);
  assert.deepEqual(got(BATS.held).slice(1, 4), [['Power', 'Plugged in', ''], ['Status', 'Held', ''], ['Time left', '—', '']]);
  assert.deepEqual(got({ ...BATS.charging, level: 52, history: ramp(40, 52, 60, 'usb') })[3], ['Full in', '4 h 00', '']);
  assert.deepEqual(got(BATS.old).slice(1), [['Power', 'Plugged in', ''], ['Status', 'Charging', ''], ['Full in', '—', ''], ['Temperature', '—', ''], ['Health', '—', '']]);
  assert.deepEqual(got(BATS.unknown).slice(4), [['Temperature', '—', ''], ['Health', 'Unknown', ORANGE]]);
  assert.deepEqual(got({ ...BATS.low, plugged: 'toString', health: '<b>' }).slice(1, 2), [['Power', 'Battery', '']], 'no inherited key as a source');
  assert.match(STYLES.details({ ...BATS.low, health: '<b>' }, boxFor(4, 4), VIEW).html, /&lt;B&gt;/, 'escaped');
});

test('Details: the Status and time rows follow the state under the charge limiter', () => {
  const got = (b, now = NOW) => rowsOf(STYLES.details(b, boxFor(4, 4), { ...VIEW, now }).html).map(([k, v]) => [k, v]).slice(2, 4);
  const { levels, t, at, truth } = limiter(40);
  const falling = levels.findIndex((l, m) => m > 60 && !truth(m).rose && truth(m).ago > 0), climbing = levels.findIndex((l, m) => m > 60 && truth(m).rose && truth(m).ago === 0 && l === 59);
  assert.deepEqual(got(at(falling), t(falling)), [['Status', 'Held'], ['Time left', '—']]);
  assert.equal(got(at(climbing), t(climbing))[0][1], 'Charging');
  assert.match(got(at(climbing), t(climbing))[1].join(' '), /^Full in \d/);
  assert.deepEqual(got({ ...BATS.held, status: 'discharging', charging: false, history: flat(57, 20, 'ac') }), [['Status', 'Plugged in'], ['Time left', '—']]);
});

test('Details: as many rows as fit, the value always fits its column', () => {
  assert.equal(rowsOf(STYLES.details(BATS.full, boxFor(4, 1), VIEW).html).length, 1);
  assert.equal(rowsOf(STYLES.details(BATS.full, boxFor(4, 2), VIEW).html).length, 3);
  assert.equal(rowsOf(STYLES.details(BATS.full, boxFor(6, 2), VIEW).html).length, 6, 'two columns when wide');
  for (const [gw, gh] of SIZES) for (const b of Object.values(BATS)) {
    const box = boxFor(gw, gh), W = box.w / box.u, html = STYLES.details(b, box, VIEW).html, cols = +html.match(/repeat\((\d)/)[1];
    for (const [, v, , size] of rowsOf(html)) assert.ok(textW(v, size) <= (W - (cols - 1) * 3) / cols - 4, `${gw}x${gh}: ${v}`);
  }
});

test('Segments: lit to the level, the last one paler only while charging', () => {
  const lit = (html) => (html.match(/<i [^>]*#30d158/g) || []).length;
  assert.equal(lit(STYLES.segments(BATS.held, boxFor(4, 4), VIEW).html), 6);
  assert.doesNotMatch(STYLES.segments(BATS.held, boxFor(4, 4), VIEW).html, /opacity:\.55/);
  assert.match(STYLES.segments({ ...BATS.charging, level: 52, history: ramp(40, 52, 60, 'usb') }, boxFor(4, 4), VIEW).html, /opacity:\.55/);
});

test('Strip: the temperature when wide', () => {
  assert.match(STYLES.strip(BATS.full, boxFor(9, 1), VIEW).html, /32 °C/);
  assert.doesNotMatch(STYLES.strip(BATS.full, boxFor(2, 1), VIEW).html, /°C/);
});

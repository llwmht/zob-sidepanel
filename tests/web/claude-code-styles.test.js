import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES } from '../../web/widgets/claude-code/styles.js';
import { limits, WINDOW_MS } from '../../web/widgets/claude-code/format.js';
import { boxFor } from '../../web/widgets/draw.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();
const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4], [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const VIEW = { now: NOW, idPrefix: 'c0-', stale: false };

const W3 = [
  { key: 'five_hour', percent: 62, resetsAt: iso(NOW + 108 * MIN) },
  { key: 'seven_day', percent: 38, resetsAt: iso(NOW + 53 * 60 * MIN) },
  { key: 'seven_day_overage_included', percent: 6, resetsAt: iso(NOW + 74 * 60 * MIN), updatedAt: iso(NOW - 40 * MIN), stale: false },
];
const USAGE = {
  three: { source: 'probe', updatedAt: iso(NOW - MIN), stale: false, fiveHour: { percent: 62, resetsAt: W3[0].resetsAt }, sevenDay: { percent: 38, resetsAt: W3[1].resetsAt }, windows: W3 },
  // An older agent or the hud file: no windows.
  two: { source: 'hud', updatedAt: iso(NOW - MIN), stale: false, fiveHour: { percent: 92, resetsAt: null }, sevenDay: { percent: 80, resetsAt: iso(NOW + 3 * 24 * 60 * MIN) } },
  tokens: { source: 'tokens', updatedAt: iso(NOW), stale: false, fiveHour: { tokens: 12345 }, sevenDay: { tokens: 1234567 } },
  none: null,
};
const SESSIONS = [
  { id: 'a', project: 'zob-sidepanel', state: 'working', tool: 'Edit', detail: 'web/widgets/claude-code/styles.js', since: iso(NOW - 11 * MIN) },
  { id: 'b', project: 'a-very-long-project-name-that-goes-on', state: 'permission', tool: 'Bash', detail: 'git push origin m13', since: iso(NOW - 2 * MIN) },
  { id: 'c', project: 'notes', state: 'waiting', since: iso(NOW - 26 * MIN) },
  { id: 'd', project: 'infra', state: 'compacting', tool: null, detail: null, since: 'not a date' },
];
const clean = (out, where) => {
  for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where);
};

test('the first 8 styles, in the manifest order', () => {
  assert.deepEqual(STYLE_NAMES.slice(0, 8), ['overview', 'gauges', 'sessions', 'attention', 'timeline', 'budget', 'compact', 'board']);
});

test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/claude-code/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.equal(manifest.settings.style.default, 'overview');
});

test('every style at every size renders clean, with 3, 2, token or no limits and with or without sessions', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) for (const [u, usage] of Object.entries(USAGE)) for (const sessions of [SESSIONS, []]) {
    clean(STYLES[s]({ usage, sessions }, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh} ${u} ${sessions.length}`);
  }
});

test('stale usage and no claude at all render clean', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    clean(STYLES[s]({ usage: USAGE.three, sessions: SESSIONS }, boxFor(gw, gh), { ...VIEW, stale: true }), `${s} ${gw}x${gh} stale`);
    clean(STYLES[s](null, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh} null`);
  }
  assert.match(STYLES.overview({ usage: USAGE.three, sessions: [] }, boxFor(4, 4), { ...VIEW, stale: true }).html, /Updated 1 min ago/);
});

test('project, tool and detail are escaped', () => {
  const bad = [{ project: '<b>p', state: 'permission', tool: '<i>t', detail: '<s>d', since: iso(NOW) }, { project: '<b>q', state: 'working', since: iso(NOW) }];
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const out = STYLES[s]({ usage: USAGE.three, sessions: bad }, boxFor(gw, gh), VIEW);
    for (const h of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(h, /<b>p|<b>q|<i>t|<s>d/, `${s} ${gw}x${gh}`);
  }
});

test('svg ids start with the view prefix', () => {
  for (const s of STYLE_NAMES) {
    const out = STYLES[s]({ usage: USAGE.three, sessions: SESSIONS }, boxFor(8, 4), VIEW);
    for (const h of [out.html, ...out.charts.map((c) => c(300, 120))]) for (const [, id] of h.matchAll(/id="([^"]+)"/g)) assert.ok(id.startsWith('c0-'), `${s} ${id}`);
  }
});

test('Attention: all clear while every session works, the most urgent one first otherwise', () => {
  const working = SESSIONS.filter((s) => s.state === 'working');
  assert.match(STYLES.attention({ usage: USAGE.three, sessions: working }, boxFor(4, 4), VIEW).html, /All clear[\s\S]*1 session working · 5 h at 62%/);
  const html = STYLES.attention({ usage: USAGE.three, sessions: SESSIONS }, boxFor(4, 4), VIEW).html;
  assert.match(html, /Needs permission/);
  assert.ok(html.indexOf('a-very-long') < html.indexOf('notes'));
});

test('Rings, Rings only and Dials adapt to two limits', () => {
  for (const s of ['rings', 'ringsOnly', 'dials']) {
    const count = (usage) => (STYLES[s]({ usage, sessions: [] }, boxFor(8, 4), VIEW).html.match(/stroke-dasharray|<linearGradient/g) || []).length;
    assert.deepEqual([count(USAGE.three), count(USAGE.two)], [3, 2], s); // one ring or dial per limit
  }
});

test('Overview and Gauges show token counts when Claude gives no percentages', () => {
  assert.match(STYLES.overview({ usage: USAGE.tokens, sessions: [] }, boxFor(4, 4), VIEW).html, /5 h · 12 k tokens[\s\S]*No open sessions/);
  assert.match(STYLES.gauges({ usage: USAGE.none, sessions: [] }, boxFor(4, 4), VIEW).html, /No usage yet/);
});

test('Budget: the pace against the time gone', () => {
  const at = (percent, minLeft) => STYLES.budget({ usage: { ...USAGE.two, fiveHour: { percent, resetsAt: iso(NOW + minLeft * MIN) } }, sessions: [] }, boxFor(12, 8), VIEW).html;
  assert.match(at(30, 150), /On pace to last the window/); // half the time gone, 30 % used
  assert.match(at(62, 192), /hit the limit in/); // 36 % of the time gone
  assert.match(at(100, 60), /Limit reached/);
  assert.match(at(62, 192), /36% of time/);
});

test('limits: names, colours and the fallback to fiveHour and sevenDay', () => {
  const l = limits(USAGE.three);
  assert.deepEqual(l.map((x) => [x.key, x.name, x.short, x.colour]), [
    ['five_hour', 'Current session', '5 h', '#d97757'], ['seven_day', 'This week', '7 d', '#64d2ff'], ['seven_day_overage_included', 'Fable', 'Fable', '#bf5af2']]);
  assert.equal(l[2].note, 'Up to 50% of your weekly limit');
  assert.equal(l[0].resetsAt, NOW + 108 * MIN);
  assert.equal(l[2].updatedAt, NOW - 40 * MIN);
  const two = limits(USAGE.two);
  assert.deepEqual(two.map((x) => [x.key, x.percent, x.colour, x.resetsAt]), [['five_hour', 92, '#ff453a', null], ['seven_day', 80, '#ff9f0a', NOW + 3 * 24 * 60 * MIN]]);
  assert.deepEqual(limits(USAGE.tokens), []);
  assert.deepEqual(limits(null), []);
  assert.deepEqual(limits({ source: 'probe', fiveHour: null, sevenDay: { percent: 5 } }).map((x) => x.key), ['seven_day']);
});

test('Budget: too early to tell in the first tenth of the window; grey when stale', () => {
  const at = (percent, minLeft, view = VIEW) => STYLES.budget({ usage: { ...USAGE.two, fiveHour: { percent, resetsAt: iso(NOW + minLeft * MIN) } }, sessions: [] }, boxFor(12, 8), view).html;
  assert.match(at(20, 290), /Too early to tell/);
  assert.doesNotMatch(at(20, 290), /hit the limit/);
  assert.match(at(62, 192, { ...VIEW, stale: true }), /color:var\(--label-3\)">At this pace/);
});

test('Timeline says how many sessions it leaves out', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ project: 'p' + i, state: 'working', since: iso(NOW - i * MIN) }));
  const out = STYLES.timeline({ usage: USAGE.three, sessions: many }, boxFor(4, 3), VIEW);
  assert.match(out.charts[0](45 * 8, 20 * 8), /\+\d more/);
  assert.doesNotMatch(STYLES.timeline({ usage: USAGE.three, sessions: SESSIONS }, boxFor(8, 4), VIEW).charts[0](98 * 8, 33 * 8), /more/);
});

test('stale arcs are grey in Gauges, Rings, Rings only and Dials', () => {
  for (const s of ['gauges', 'rings', 'ringsOnly', 'dials']) {
    const html = STYLES[s]({ usage: USAGE.three, sessions: [] }, boxFor(8, 4), { ...VIEW, stale: true }).html;
    assert.doesNotMatch(html, /#d97757|#64d2ff|#bf5af2/, s);
    assert.match(html, /#8e8e93/, s);
  }
});

test('limits: windows with nothing valid fall back to fiveHour and sevenDay', () => {
  assert.deepEqual(limits({ ...USAGE.two, windows: [{ key: 'five_hour', percent: null }] }).map((x) => x.key), ['five_hour', 'seven_day']);
});

test('limits: an unknown key in words and grey, rounding, and the window\'s own stale', () => {
  const [x, y] = limits({ source: 'probe', windows: [{ key: 'seven_day_opus', percent: 12.6, resetsAt: 'soon' }, { key: 'five_hour', percent: 140, stale: true }, { key: 'x', percent: null }] });
  assert.deepEqual([x.name, x.short, x.colour, x.percent, x.resetsAt, x.note, x.stale], ['Seven day opus', 'Seven day opus', '#8e8e93', 13, null, '', false]);
  assert.deepEqual([y.percent, y.stale], [100, true]);
});

test('prototype-chain keys and states do not throw', () => {
  const w = limits({ windows: [{ key: 'constructor', percent: 5 }, { key: '__proto__', percent: 6 }] });
  assert.deepEqual(w.map((x) => x.name), ['Constructor', 'Proto']);
  const sessions = [{ id: 'x', project: 'p', state: 'toString', since: iso(NOW) }, { id: 'y', project: 'q', state: 'hasOwnProperty', since: iso(NOW) }];
  for (const name of STYLE_NAMES) {
    const out = STYLES[name]({ usage: USAGE.three, sessions }, boxFor(4, 3), VIEW);
    clean(out, name);
  }
});

const budget = (window, usage = USAGE.three, size = [12, 8], view = VIEW) => STYLES.budget({ usage, sessions: [] }, boxFor(...size), { ...view, window }).html;
const FABLE = 'seven_day_overage_included';
const weekAt = (percent, hoursLeft) => ({ ...USAGE.two, sevenDay: { percent, resetsAt: iso(NOW + hoursLeft * 60 * MIN) } });

test('Budget: the window setting offers every window with a pace, 5 h by default', async () => {
  const { settings } = JSON.parse(await readFile(new URL('../../web/widgets/claude-code/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(settings.window.options.map(([v]) => v), Object.keys(WINDOW_MS));
  assert.equal(settings.window.default, 'five_hour');
  for (const bad of [undefined, 'nope', 'constructor']) assert.equal(budget(bad), budget('five_hour'));
});

test('Budget: every window renders clean at every size', () => {
  for (const w of Object.keys(WINDOW_MS)) for (const size of SIZES) for (const [u, usage] of Object.entries(USAGE)) {
    clean({ html: budget(w, usage, size), charts: [] }, `${w} ${size} ${u}`);
  }
});

test('Budget: the week and Fable show what is lost at the reset', () => {
  assert.match(budget('seven_day'), /of 7 d used, 68% of the time gone[\s\S]*At this pace 44% is lost at reset[\s\S]*Current session 62%/);
  assert.match(budget(FABLE), /of Fable used, 56% of the time gone[\s\S]*At this pace 89% is lost at reset[\s\S]*This week 38%/);
  assert.match(budget('seven_day', USAGE.three, [3, 2]), /of 7 d/);
  assert.doesNotMatch(budget('five_hour'), /lost/);
});

test('Budget: the week too fast, just right, too early, used up, without Fable', () => {
  assert.match(budget('seven_day', weekAt(80, 84)), /you hit the limit in 21 h 00/);
  assert.match(budget('seven_day', weekAt(55, 84)), /you hit the limit in 2 d 20 h/); // 10 % too fast is most of a day early
  assert.match(budget('seven_day', weekAt(50, 84)), /On pace to last the window/);
  assert.match(budget('seven_day', weekAt(5, 160)), /Too early to tell/);
  assert.match(budget('seven_day', weekAt(100, 84)), /Limit reached/);
  assert.match(budget('seven_day', weekAt(0, 84)), /At this pace 100% is lost at reset/);
  assert.match(budget(FABLE, USAGE.two), /No usage yet/);
});

test('Budget: an old Fable reading is grey', () => {
  const windows = W3.map((w) => (w.key === FABLE ? { ...w, stale: true } : w));
  const html = budget(FABLE, { ...USAGE.three, windows });
  assert.match(html, /color:var\(--label-3\)">At this pace/);
  assert.match(html, /Updated 40 min ago/);
  assert.doesNotMatch(html, /#bf5af2/);
});

test('Budget: a week that has reset since the reading gives no verdict and no time gone', () => {
  for (const percent of [40, 100]) for (const size of SIZES) {
    const html = budget('seven_day', weekAt(percent, -2), size, { ...VIEW, stale: true });
    assert.match(html, new RegExp(`>${percent}<small`));
    assert.doesNotMatch(html, /lost|limit|on pace|this pace|of time|of the time/i, `${percent} ${size}`);
  }
});

test('a window that has reset since a still-fresh reading is drawn as old, with no verdict', () => {
  // Read 30 min ago (fresh for a probe), the 5 hours reset 8 min ago.
  const past = { ...USAGE.three, updatedAt: iso(NOW - 30 * MIN), fiveHour: { percent: 100, resetsAt: iso(NOW - 8 * MIN) },
    windows: [{ key: 'five_hour', percent: 100, resetsAt: iso(NOW - 8 * MIN) }, W3[1]] };
  for (const size of SIZES) assert.doesNotMatch(budget('five_hour', past, size), /limit reached|of time|of the time|Resets in 0 min/i, `${size}`);
  assert.match(budget('five_hour', past), /color:var\(--label-3\)[^>]*>100<[\s\S]*Updated 30 min ago/);
  const overview = STYLES.overview({ usage: past, sessions: [] }, boxFor(4, 4), VIEW).html;
  assert.match(overview, /Updated 30 min ago[\s\S]*Resets in 2 d 5 h/); // the week has not reset: still current
  assert.doesNotMatch(overview, /Resets in 0 min/);
});

test('no limit style draws a reset window in red or with "0 min"', () => {
  const past = { ...USAGE.two, updatedAt: iso(NOW - 20 * MIN), fiveHour: { percent: 100, resetsAt: iso(NOW - MIN) }, sevenDay: { percent: 90, resetsAt: iso(NOW - MIN) } };
  for (const s of ['overview', 'gauges', 'rings', 'dials']) {
    assert.doesNotMatch(STYLES[s]({ usage: past, sessions: [] }, boxFor(8, 4), VIEW).html, /#ff453a|Resets in 0 min|0 min left/, s);
  }
});

test('a 2 wide Budget still says when the weekly limit is hit', () => {
  const at = (percent) => ({ ...USAGE.two, sevenDay: { percent, resetsAt: iso(NOW + 84 * 60 * MIN) } });
  assert.match(budget('seven_day', at(80), [2, 3]), /Limit in 21 h 00/);
  assert.match(budget('seven_day', at(55), [2, 3]), /Limit in 2 d 20 h/);
});

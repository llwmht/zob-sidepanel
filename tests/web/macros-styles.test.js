import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, kindOf, isHold, fitGrid, STYLES } from '../../web/widgets/macros/styles.js';
import { boxFor } from '../../web/widgets/draw.js';

const SIZES = [[2, 1], [3, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4],
  [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const FOUR = ['grid', 'deck', 'keycaps', 'list'];
const VIEW = { idPrefix: 'm0-', note: null, pcName: 'BLADE-GODHEIM' };
// One of each kind, an unknown kind, a confirm-only program, a power kind without confirm and a missing icon.
const BASE = [
  ['Projects', 'folder', 'program'], ['GitHub', 'web', 'url'], ['Mute Teams', 'keys', 'keys'], ['Mic', 'mic', 'micToggle'],
  ['Speakers', 'speaker', 'audioOutput'], ['Screens off', 'screen', 'screensOff'], ['Lock', 'lock', 'lock'],
  ['Sleep', 'moon', 'sleep', true], ['Restart', 'restart', 'restart'], ['Shut down', 'power', 'shutdown', true],
  ['Odd', 'star', 'teleport'], ['Deploy', undefined, 'program', true],
];
const macros = (n) => Array.from({ length: n }, (_, i) => {
  const [name, icon, kind, confirm = false] = BASE[i % BASE.length];
  return { id: 'm' + i, name: i < BASE.length ? name : `${name} ${i}`, icon, kind, confirm };
});
const STATES = [];
for (const n of [1, 4, 12, 24]) STATES.push([`${n} on`, { macros: macros(n), mic: { muted: false } }], [`${n} muted`, { macros: macros(n), mic: { muted: true } }], [`${n} no mic`, { macros: macros(n) }]);

const keys = (html) => [...html.matchAll(/data-mac="([^"]*)"/g)].map((x) => x[1]);
const moreOf = (html) => { const x = html.match(/>\+(\d+)/); return x ? +x[1] : 0; };
// Whether a "+N" text sits inside a [data-mac] element (a tag scanner: self-closing tags push nothing).
const moreInKey = (html) => {
  const stack = [];
  for (const t of html.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (t[5] !== undefined) { if (/\+\d/.test(t[5]) && stack.includes(true)) return true; continue; }
    if (t[1]) stack.pop(); else if (!t[4]) stack.push(/data-mac=/.test(t[3]));
  }
  return false;
};

test('KINDS holds the table', () => {
  assert.deepEqual(KINDS.program, { group: 'Apps', colour: '#64d2ff', words: 'Program' });
  assert.deepEqual(KINDS.url, { group: 'Apps', colour: '#bf5af2', words: 'Web page' });
  assert.deepEqual(KINDS.keys, { group: 'Apps', colour: '#5e5ce6', words: 'Keys' });
  assert.deepEqual(KINDS.micToggle, { group: 'Audio', colour: '#30d158', words: 'Mic on' });
  assert.deepEqual(KINDS.audioOutput, { group: 'Audio', colour: '#30d158', words: 'Audio output' });
  assert.deepEqual(KINDS.screensOff, { group: 'System', colour: '#ff9f0a', words: 'Screens' });
  assert.deepEqual(KINDS.lock, { group: 'System', colour: '#ff9f0a', words: 'Lock' });
  for (const k of ['sleep', 'restart', 'shutdown']) assert.deepEqual(KINDS[k], { group: 'Power', colour: '#ff453a', words: 'Hold to run' });
});

test('kindOf: the muted mic turns red, unknown kinds are grey Apps', () => {
  assert.deepEqual(kindOf({ kind: 'micToggle' }, true), { group: 'Audio', colour: '#ff453a', words: 'Muted' });
  assert.deepEqual(kindOf({ kind: 'micToggle' }), KINDS.micToggle);
  assert.deepEqual(kindOf({ kind: 'teleport' }), { group: 'Apps', colour: '#8e8e93', words: '' });
  assert.deepEqual(kindOf({ kind: 'toString' }), { group: 'Apps', colour: '#8e8e93', words: '' });
  assert.deepEqual(kindOf({}), { group: 'Apps', colour: '#8e8e93', words: '' });
});

test('isHold: confirm or a power kind', () => {
  assert.equal(isHold({ kind: 'program', confirm: true }), true);
  for (const kind of ['sleep', 'restart', 'shutdown']) assert.equal(isHold({ kind, confirm: false }), true, kind);
  assert.equal(isHold({ kind: 'lock', confirm: false }), false);
  assert.equal(isHold({ kind: 'program' }), false);
});

test('fitGrid: the largest tiles, fewer and a "+N" slot when they would be too small', () => {
  const a = fitGrid(12, 40, 30, 1.2, 7);
  assert.ok(a.cols >= 3, JSON.stringify(a));
  assert.equal(a.shown, 12);
  assert.equal(a.more, 0);
  const b = fitGrid(24, 10, 5, 1, 4);
  assert.ok(b.more > 0, JSON.stringify(b));
  for (const [n, W, H, g, min, ratio] of [[12, 40, 30, 1.4, 9], [24, 10, 5, 1, 4], [1, 19, 4.6, 1.4, 4, 1.15], [24, 160, 90, 1.2, 7], [5, 3, 3, 1, 9], [0, 20, 20, 1, 7]]) {
    const r = fitGrid(n, W, H, g, min, ratio);
    assert.equal(r.shown + r.more, n, `${n} ${W}x${H}`);
    assert.ok(r.shown + (r.more ? 1 : 0) <= r.cols * r.rows, `${n} ${W}x${H} slots`);
    for (const v of [r.cols, r.rows, r.tileW, r.tileH]) assert.ok(Number.isFinite(v) && v > 0, `${n} ${W}x${H} ${JSON.stringify(r)}`);
  }
});

test('the four styles at every size and state: clean, every macro shown or counted, hold keys marked', () => {
  for (const s of FOUR) for (const [gw, gh] of SIZES) for (const [what, state] of STATES) {
    const where = `${s} ${gw}x${gh} ${what}`, out = STYLES[s](state, boxFor(gw, gh), VIEW);
    assert.doesNotMatch(out.html, /NaN|undefined|null|Infinity/, where);
    assert.deepEqual(out.charts, [], where);
    const ids = keys(out.html);
    assert.ok(ids.length >= 1, where);
    assert.equal(ids.length + moreOf(out.html), state.macros.length, where);
    assert.deepEqual(ids, state.macros.slice(0, ids.length).map((m) => m.id), where);
    for (const m of state.macros.slice(0, ids.length)) {
      const tag = out.html.match(new RegExp(`<[^>]*data-mac="${m.id}"[^>]*>`))[0];
      assert.equal(/ data-hold\b/.test(tag), isHold(m), `${where} ${m.id}`);
    }
    for (const [, v] of out.html.matchAll(/font-size:([\d.]+)vmin/g)) assert.ok(+v >= 2, `${where} font ${v}`);
    for (const [, v] of out.html.matchAll(/font-weight:(\d+)/g)) assert.ok(+v >= 300 && +v <= 600, `${where} weight ${v}`);
  }
});

test('the muted mic shows in every style', () => {
  for (const s of FOUR) for (const [gw, gh] of [[4, 4], [6, 2]]) {
    const ms = macros(4), on = STYLES[s]({ macros: ms, mic: { muted: false } }, boxFor(gw, gh), VIEW).html;
    assert.notEqual(on, STYLES[s]({ macros: ms, mic: { muted: true } }, boxFor(gw, gh), VIEW).html, `${s} ${gw}x${gh}`);
  }
});

test('ids, names and the PC name are escaped', () => {
  const bad = [{ id: 'a<"&', name: '<b>"&x', icon: 'lock', kind: 'lock', confirm: true }];
  for (const s of FOUR) for (const [gw, gh] of SIZES) {
    const { html } = STYLES[s]({ macros: bad, mic: { muted: false } }, boxFor(gw, gh), { ...VIEW, pcName: '<i>pc' });
    assert.match(html, /data-mac="a&lt;&quot;&amp;"/, `${s} ${gw}x${gh}`);
    assert.doesNotMatch(html, /<b>|<i>pc|"&x/, `${s} ${gw}x${gh}`);
  }
});

test('Grid: the title and PC name from 3x3, none without a PC name', () => {
  const st = { macros: macros(6), mic: { muted: false } };
  assert.match(STYLES.grid(st, boxFor(4, 4), VIEW).html, /Shortcuts[\s\S]*BLADE-GODHEIM/);
  assert.doesNotMatch(STYLES.grid(st, boxFor(6, 2), VIEW).html, /Shortcuts/);
  assert.match(STYLES.grid(st, boxFor(4, 4), { idPrefix: '', note: null }).html, /Shortcuts/);
});

test('List: the words, and "Hold" on hold macros', () => {
  const { html } = STYLES.list({ macros: macros(12), mic: { muted: true } }, boxFor(8, 8), VIEW);
  for (const w of ['Program', 'Web page', 'Keys', 'Muted', 'Audio output', 'Screens', 'Lock', 'Hold']) assert.match(html, new RegExp(`>${w}<`), w);
});

test('"+N" is never inside a key', () => {
  for (const s of FOUR) for (const [gw, gh] of SIZES) for (const [what, state] of STATES) {
    assert.equal(moreInKey(STYLES[s](state, boxFor(gw, gh), VIEW).html), false, `${s} ${gw}x${gh} ${what}`);
  }
});

test('Grid: 4 macros all show at 2x2 and 3x2', () => {
  for (const [gw, gh] of [[2, 2], [3, 2]]) {
    const { html } = STYLES.grid({ macros: macros(4), mic: { muted: false } }, boxFor(gw, gh), VIEW);
    assert.equal(keys(html).length, 4, `${gw}x${gh}`);
  }
});

test('List at 2x1 with a hold macro first shows its name and "+N" beside it', () => {
  const ms = [{ id: 's', name: 'Sleep', icon: 'moon', kind: 'sleep', confirm: true }, ...macros(23)];
  const { html } = STYLES.list({ macros: ms, mic: { muted: false } }, boxFor(2, 1), VIEW);
  assert.deepEqual(keys(html), ['s']);
  assert.match(html, />S[^<]*<\/div>/);
  assert.equal(moreOf(html), 23);
});

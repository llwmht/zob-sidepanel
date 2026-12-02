import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { words, shortWords, gridFor, oneLine, STYLES, STYLE_NAMES } from '../../web/widgets/computers/styles.js';
import { boxFor } from '../../web/widgets/draw.js';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const MIN = 60000;
const VIEW = { now: NOW, idPrefix: 'c0-' };
const SIZES = [[2, 1], [3, 1], [6, 1], [9, 1], [2, 2], [3, 2], [6, 2], [3, 4], [4, 4], [8, 4], [12, 8], [2, 8]];

const DESK = { id: 'desk', name: 'Desk PC', online: true, selected: true, cpu: 23, ram: 58, playing: { title: 'Midnight City', artist: 'M83' } };
const LAPTOP = { id: 'laptop', name: 'Laptop', online: true, selected: false, cpu: 8, ram: 41 };
const STUDIO = { id: 'studio', name: 'Studio', online: false, selected: false, seenAt: NOW - 130 * MIN };
const LIVING = { id: 'living', name: 'Living room', online: false, selected: false, error: 'Pair again (Settings)' };
// Offline with a stale load and music left in the data: none of it may show.
const STALE = { id: 'desk', name: 'Desk PC', online: false, selected: true, seenAt: NOW - 20 * MIN, cpu: 99, ram: 98, playing: { title: 'Stale song', artist: '' } };
const EIGHT = Array.from({ length: 8 }, (_, i) => ({
  id: `pc${i}`, name: i === 3 ? 'TV' : `Computer ${i + 1}`, online: i % 3 !== 2, selected: i === 5,
  ...(i % 3 !== 2 ? { cpu: 10 * i, ram: 30 + i, ...(i === 0 ? { playing: { title: 'Song', artist: '' } } : {}) } : { seenAt: NOW - i * 60 * MIN }),
}));
const OLD = [{ id: 'a', name: 'Desk PC', online: true, selected: true }, { id: 'b', name: 'Laptop', online: false, selected: false }, { id: 'c', name: 'Studio', online: true, selected: false }];
const SETS = {
  one: [DESK], two: [DESK, STUDIO], four: [DESK, LAPTOP, STUDIO, LIVING], eight: EIGHT,
  'selected offline': [STALE, LAPTOP], error: [LAPTOP, { ...LIVING, selected: true }], old: OLD,
};

test('words: the state of a PC', () => {
  assert.equal(words(DESK, NOW), 'Connected');
  assert.equal(words(LAPTOP, NOW), 'Online');
  assert.equal(words({ ...STUDIO, seenAt: NOW - 130 * MIN }, NOW), 'Offline · 2 h ago');
  assert.equal(words({ ...STUDIO, seenAt: NOW - 160 * MIN }, NOW), 'Offline · 2 h ago', 'rounded down');
  assert.equal(words({ ...STUDIO, seenAt: NOW - 30000 }, NOW), 'Offline · 1 min ago');
  assert.equal(words({ ...STUDIO, seenAt: NOW - 59 * MIN }, NOW), 'Offline · 59 min ago');
  assert.equal(words({ ...STUDIO, seenAt: NOW - 3 * 1440 * MIN }, NOW), 'Offline · 3 d ago');
  assert.equal(words({ ...STUDIO, seenAt: undefined }, NOW), 'Offline');
  assert.equal(words(LIVING, NOW), 'Pair again (Settings)');
  assert.equal(words(OLD[1], NOW), 'Offline');
});

test('shortWords: plain "Offline" or the error', () => {
  assert.equal(shortWords(STUDIO, NOW), 'Offline');
  assert.equal(shortWords(LIVING, NOW), 'Pair again (Settings)');
  assert.equal(shortWords(DESK, NOW), 'Connected');
});

test('gridFor: the largest grid that fits, null when none', () => {
  assert.deepEqual(gridFor(4, 60, 40, 2, 15, 6), { cols: 2, rows: 2, w: 29, h: 19 });
  assert.equal(gridFor(4, 20, 5, 2, 15, 6), null);
});

test('oneLine: the name first, then the state (short when long does not fit), the tail, the load', () => {
  const wide = oneLine(DESK, 90, 0, '<i>+2</i>', 3, VIEW);
  assert.match(wide, /Desk PC[\s\S]*Connected[\s\S]*CPU[\s\S]*23%[\s\S]*RAM[\s\S]*58%[\s\S]*\+2/);
  const narrow = oneLine(DESK, 34, 0, '<i>+2</i>', 3, VIEW);
  assert.match(narrow, /Connected[\s\S]*\+2/);
  assert.doesNotMatch(narrow, /CPU/);
  assert.match(oneLine(STUDIO, 90, 0, '', 0, VIEW), /Offline · 2 h ago/);
  const short = oneLine(STUDIO, 28, 0, '', 0, VIEW);
  assert.match(short, />Offline</);
  assert.doesNotMatch(short, /ago/);
  assert.doesNotMatch(oneLine(OLD[0], 90, 0, '', 0, VIEW), /CPU|RAM|undefined/);
});

const where = (s, gw, gh, k) => `${s} ${gw}x${gh} ${k}`;

test('STYLE_NAMES matches the manifest options, in order; default list', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/computers/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.deepEqual(manifest.settings.style.options, [['list', 'List'], ['cards', 'Cards'], ['tiles', 'Tiles'], ['status', 'Status'], ['switcher', 'Switcher'], ['focus', 'Focus'], ['dots', 'Dots'], ['strip', 'Strip']]);
  assert.equal(manifest.settings.style.default, 'list');
  assert.equal(manifest.settings.style.preview, true);
  assert.equal(manifest.description, 'Your paired PCs, which ones answer and what they do, in 8 styles');
  assert.equal(manifest.name, 'Computers');
});

test('the 8 styles at every size and set render clean, every PC drawn or counted in "+N"', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) for (const [k, list] of Object.entries(SETS)) {
    const out = STYLES[s](list, boxFor(gw, gh), VIEW), html = out.html, w = where(s, gw, gh, k);
    assert.deepEqual(out.charts, [], w);
    assert.doesNotMatch(html, /NaN|undefined|null|Infinity/, w);
    for (const [, v] of html.matchAll(/font-size:([\d.]+)vmin/g)) assert.ok(+v >= 2, `${w}: ${v}vmin`);
    assert.doesNotMatch(html, /font-size:[\d.]+em/, `${w}: em sizes need a max(2vmin, …)`);
    for (const [, v] of html.matchAll(/font-weight:(\d+)/g)) assert.ok(+v >= 300 && +v <= 600, `${w}: weight ${v}`);
    for (const [, st] of html.matchAll(/style="([^"]*)"/g)) assert.doesNotMatch(st, /\([^)]*;/, `${w}: a ; inside ( ) breaks the declaration: ${st}`);
    const drawn = new Set([...html.matchAll(/data-pc="([^"]*)"/g)].map((m) => m[1]));
    for (const id of drawn) assert.ok(list.some((pc) => pc.id === id), `${w}: ${id}`);
    const plus = [...html.matchAll(/>\+(\d+)/g)];
    assert.ok(plus.length <= 1, `${w}: one "+N"`);
    // Strip draws the selected PC alone; its "2 of 3 online" counts them all, or a "+N" when that does not fit.
    const of = html.match(/ of (\d+) online/);
    if (s === 'strip' && of) { assert.equal(plus.length, 0, w); assert.equal(+of[1], list.length, w); continue; }
    assert.equal(drawn.size + (plus.length ? +plus[0][1] : 0), list.length, `${w}: drawn ${[...drawn]} + ${plus.map((m) => m[1])}`);
  }
});

test('no load or music for an offline PC or an older app', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const stale = STYLES[s]([STALE], boxFor(gw, gh), VIEW).html, old = STYLES[s](OLD, boxFor(gw, gh), VIEW).html;
    assert.doesNotMatch(stale, /CPU|RAM|99%|Stale song/, where(s, gw, gh, 'stale'));
    assert.doesNotMatch(old, /CPU|RAM|\d%</, where(s, gw, gh, 'old'));
  }
});

test('the load, the music and the error show where there is room', () => {
  assert.match(STYLES.list([DESK, LAPTOP], boxFor(8, 4), VIEW).html, /CPU[\s\S]*23%/);
  assert.match(STYLES.cards([DESK, LAPTOP], boxFor(8, 4), VIEW).html, /CPU[\s\S]*RAM[\s\S]*Midnight City[\s\S]*M83/);
  assert.match(STYLES.cards([EIGHT[0]], boxFor(8, 4), VIEW).html, /Song<\/span><\/span>/, 'no " · " without an artist');
  assert.match(STYLES.cards([DESK, LAPTOP], boxFor(8, 4), VIEW).html, /data-pc="desk" style="[^"]*background:rgba\(255,255,255,\.12\);box-shadow:inset 0 0 0 1px rgba\(255,255,255,\.28\)/, 'the selected card filled and outlined');
  assert.match(STYLES.cards([LIVING, DESK], boxFor(8, 4), VIEW).html, /color:#ff9f0a[^>]*>Pair again \(Settings\)/);
  assert.match(STYLES.status(SETS.four, boxFor(4, 4), VIEW).html, />2<[\s\S]*computers online/);
  assert.match(STYLES.status([DESK, STUDIO], boxFor(4, 4), VIEW).html, /computer online/);
});

test('Cards falls back to List and Tiles to Dots when they do not fit', () => {
  assert.deepEqual(STYLES.cards(EIGHT, boxFor(2, 1), VIEW), STYLES.list(EIGHT, boxFor(2, 1), VIEW));
  assert.deepEqual(STYLES.tiles(EIGHT, boxFor(3, 1), VIEW), STYLES.dots(EIGHT, boxFor(3, 1), VIEW));
  assert.notDeepEqual(STYLES.tiles(SETS.four, boxFor(8, 4), VIEW), STYLES.dots(SETS.four, boxFor(8, 4), VIEW));
});

test('one cell high, List shows the selected PC with "+N"', () => {
  const html = STYLES.list(EIGHT, boxFor(3, 1), VIEW).html;
  assert.deepEqual([...html.matchAll(/data-pc="([^"]*)"/g)].map((m) => m[1]), ['pc5']);
  assert.match(html, />\+7</);
});

test('names, ids, errors and music are escaped', () => {
  const pc = { id: 'a<"&b', name: 'Mine <"&>', online: false, selected: true, error: '<b>' };
  const song = { ...DESK, id: 'x', selected: false, playing: { title: '<t>', artist: '<a>' } };
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const html = STYLES[s]([pc], boxFor(gw, gh), VIEW).html, w = where(s, gw, gh, 'escape');
    assert.match(html, /data-pc="a&lt;&quot;&amp;b"/, w);
    assert.match(html, /Mine &lt;&quot;&amp;&gt;/, w);
    assert.doesNotMatch(html, /<"&|<b>|Mine </, w);
    assert.doesNotMatch(STYLES[s]([pc, song], boxFor(gw, gh), VIEW).html, /<t>|<a>/, w);
  }
  assert.match(STYLES.cards([song], boxFor(8, 4), VIEW).html, /&lt;t&gt;[\s\S]*&lt;a&gt;/);
});

test('Strip: the selected PC, its state in green, how many answer', () => {
  const html = STYLES.strip([DESK, LAPTOP, STUDIO], boxFor(9, 1), VIEW).html;
  assert.match(html, /Desk PC[\s\S]*color:#30d158[^>]*>Connected[\s\S]*2 of 3 online/);
  assert.match(html, /Midnight City/, 'the music when very wide');
  assert.match(STYLES.strip(EIGHT, boxFor(2, 1), VIEW).html, />\+7</, '"+N" when the count does not fit');
});

test('Switcher: the selected segment white with black text, the others collapse to a "+N" when narrow', () => {
  const html = STYLES.switcher([DESK, LAPTOP, STUDIO], boxFor(6, 2), VIEW).html;
  assert.match(html, /data-pc="desk"[^>]*background:rgba\(255,255,255,\.9\);color:#000/);
  assert.doesNotMatch(html, /data-pc="laptop"[^>]*color:#000/);
  assert.match(html, /Connected/);
  const narrow = STYLES.switcher(EIGHT, boxFor(2, 1), VIEW).html;
  assert.match(narrow, /data-pc="pc5"/);
  assert.match(narrow, />\+\d+</);
});

test('Focus: the selected PC large, the others as chips or counted', () => {
  const html = STYLES.focus([DESK, LAPTOP, STUDIO], boxFor(8, 4), VIEW).html;
  assert.match(html, /Desk PC[\s\S]*color:#30d158[^>]*>Connected[\s\S]*CPU[\s\S]*RAM[\s\S]*Midnight City/);
  assert.match(html, /data-pc="laptop"[\s\S]*data-pc="studio"/);
  assert.match(STYLES.focus(EIGHT, boxFor(6, 1), VIEW).html, />\+7</, 'one cell high: one line with "+N"');
  // Between one line and a chip line: the others still counted.
  const mid = STYLES.focus([DESK, LAPTOP, STUDIO], { w: 60 * 8, h: 11 * 8, u: 8 }, VIEW).html;
  assert.match(mid, />\+2</);
  assert.doesNotMatch(STYLES.focus([LIVING], boxFor(4, 4), VIEW).html, /#30d158[^>]*>Pair again/, 'an error is not green');
});

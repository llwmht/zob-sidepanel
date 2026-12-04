import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, STYLE_NAMES } from '../../web/widgets/news/styles.js';
import { merge } from '../../web/widgets/news/model.js';
import { boxFor } from '../../web/widgets/draw.js';

const NOW = Date.UTC(2026, 11, 4, 9, 0);
const MIN = 60000;
const FEEDS = ['https://a.test/rss?token=SECRET', 'https://b.test/feed', 'https://c.test/atom'];
const it = (n, extra = {}) => ({ id: 'a' + n, title: `Story number ${n}`, link: `https://news.test/${n}`, published: NOW - (n * 40 + 5) * MIN, summary: `Summary ${n}`, image: `https://img.test/${n}.jpg`, ...extra });
// Three feeds; an item with no date, one with no image and one with no summary, so a missing field shows up.
const ROWS = [
  { title: 'Harbor Daily', fetchedAt: NOW, items: [it(0), it(3, { image: undefined }), it(6)] },
  { title: 'Open Circuit', fetchedAt: NOW, items: [it(1), it(4, { published: undefined }), it(7)] },
  { title: 'The Field Notes', fetchedAt: NOW, items: [it(2, { summary: undefined }), it(5), it(8)] },
];
const BUSY = merge(ROWS, FEEDS, NOW, 7);
const EMPTY = merge(FEEDS.map(() => ({ items: [], fetchedAt: NOW })), FEEDS, NOW, 7);
const STATES = {
  busy: BUSY,
  empty: EMPTY,
  failing: merge([ROWS[0], { error: 'Offline' }, ROWS[2]], FEEDS, NOW, 7),
  loading: merge(FEEDS.map(() => ({ loading: true })), FEEDS, NOW, 7),
  error: merge(FEEDS.map(() => ({ error: 'Offline' })), FEEDS, NOW, 7),
};
const SIZES = [[3, 1], [4, 2], [6, 3], [8, 4], [12, 1], [12, 4], [6, 6], [12, 8]];
const B84 = boxFor(8, 4);
const VIEW = { now: NOW, lastSeen: NOW - 100 * MIN, turn: 0 };
const ids = (html) => [...html.matchAll(/data-i="(\d+)"/g)].map((x) => Number(x[1]));

test('STYLE_NAMES lists the 8 styles in the manifest\'s order', () => {
  assert.deepEqual(STYLE_NAMES, ['list', 'cards', 'hero', 'ticker', 'mosaic', 'headlines', 'photo', 'bysource']);
  assert.deepEqual(Object.keys(STYLES), STYLE_NAMES);
});

test('allSizes: every style, size and state has no NaN, undefined or null, and no article link nor feed path', () => {
  for (const s of STYLE_NAMES) for (const [k, m] of Object.entries(STATES)) {
    for (const box of [...SIZES.map(([w, h]) => boxFor(w, h)), { w: 0, h: 0, u: 8 }]) {
      for (const view of [VIEW, { now: NOW, lastSeen: undefined, turn: 7 }]) {
        const html = STYLES[s](m, box, view).html;
        assert.doesNotMatch(html, /NaN|undefined|null/, `${s} ${k} ${box.w}x${box.h}`);
        assert.doesNotMatch(html, /SECRET|news\.test|\/rss|\/feed|\/atom/, `${s} ${k}`);
      }
    }
  }
});

test('every style shows the articles, each carrying its index in m.items', () => {
  for (const s of STYLE_NAMES) for (const [w, h] of SIZES) {
    const html = STYLES[s](BUSY, boxFor(w, h), VIEW).html;
    const found = ids(html);
    assert.ok(found.length > 0, `${s} ${w}x${h}`);
    for (const i of found) assert.ok(html.includes(BUSY.items[i].title), `${s} ${w}x${h} #${i}`);
  }
});

test('the states: loading, an error, nothing recent, a failing feed noted', () => {
  for (const s of STYLE_NAMES) {
    assert.match(STYLES[s](STATES.loading, B84, VIEW).html, /Loading news…/, s);
    assert.match(STYLES[s](STATES.error, B84, VIEW).html, /Offline/, s);
    assert.match(STYLES[s](EMPTY, B84, VIEW).html, /No recent articles/, s);
    assert.match(STYLES[s](STATES.failing, B84, VIEW).html, /b\.test: Offline/, s);
  }
});

test('escapes: titles and sources are text in every style and size', () => {
  const m = merge([{ title: '<i>Src', items: [it(0, { title: '<b>&"x"' })] }], FEEDS, NOW, 7);
  for (const s of STYLE_NAMES) {
    for (const [w, h] of SIZES) {
      const html = STYLES[s](m, boxFor(w, h), VIEW).html;
      assert.ok(!html.includes('<b>&"x"') && !html.includes('<i>Src'), `${s} ${w}x${h}`);
    }
    assert.ok(STYLES[s](m, B84, VIEW).html.includes('&lt;b&gt;&amp;&quot;x&quot;'), s);
  }
});

test('images: the escaped image over a gradient of the source, a gradient alone without one', () => {
  const m = merge([{ title: 'S', items: [it(0, { image: 'https://img.test/a.jpg?x=1&y="2"' }), it(1, { image: undefined })] }], FEEDS, NOW, 7);
  const html = STYLES.cards(m, B84, VIEW).html;
  assert.ok(html.includes('src="https://img.test/a.jpg?x=1&amp;y=&quot;2&quot;"'));
  assert.equal(html.split('<img').length - 1, 1);
  assert.equal(html.split('nw-img').length - 1, 2);
  assert.match(html, /linear-gradient\(135deg,hsl\(\d+/);
});

test('listStyle: the new dot only on items newer than lastSeen, none before a first lastSeen', () => {
  const html = STYLES.list(BUSY, boxFor(8, 8), VIEW).html;
  const rows = html.split('data-i="').slice(1);
  for (const r of rows) {
    const i = Number(r.split('"')[0]), item = BUSY.items[i];
    assert.equal(r.split('data-i')[0].includes('nw-new'), item.published > VIEW.lastSeen, `#${i}`);
  }
  assert.ok(rows.some((r) => r.includes('nw-new')) && rows.some((r) => !r.includes('nw-new')));
  assert.doesNotMatch(STYLES.list(BUSY, boxFor(8, 8), { now: NOW, lastSeen: undefined, turn: 0 }).html, /nw-new/);
  assert.equal(ids(STYLES.list(BUSY, B84, { now: NOW, turn: 0 }).html).length, 4, 'four rows at 8x4, as the mockup');
});

test('tickerStyle: one line of every article, the tape twice for the loop, no ages', () => {
  for (const [w, h] of SIZES) {
    const html = STYLES.ticker(BUSY, boxFor(w, h), VIEW).html;
    assert.equal(html.split('class="nw-lane"').length - 1, 1, `${w}x${h}`);
    assert.equal(ids(html).length, BUSY.items.length * 2);
    assert.doesNotMatch(html, / min| h</);
    assert.ok(html.includes('<span class="nw-s">Harbor Daily</span>Story number 0'), 'the source before each title');
  }
});

test('heroStyle and photoStyle: items[turn % n] large', () => {
  const n = BUSY.items.length;
  for (const turn of [0, 4, n + 2]) {
    for (const s of ['hero', 'photo']) {
      const html = STYLES[s](BUSY, B84, { ...VIEW, turn });
      const big = html.html.match(/class="nw-big[^"]*" data-i="(\d+)"/);
      assert.ok(big, s);
      assert.equal(Number(big[1]), turn % n, `${s} ${turn}`);
      assert.ok(html.html.includes(BUSY.items[turn % n].title));
    }
  }
  assert.match(STYLES.photo(BUSY, B84, { ...VIEW, turn: 1 }).html, new RegExp(`2/${n}`));
  // The hero's list beside it: the next ones, never the hero again.
  const side = ids(STYLES.hero(BUSY, B84, { ...VIEW, turn: 4 }).html);
  assert.deepEqual(side.slice(0, 3), [4, 5, 6]);
});

test('bysourceStyle: one column per feed, at most 4, each with its own articles', () => {
  const html = STYLES.bysource(BUSY, B84, VIEW).html;
  const cols = html.split('class="nw-col"').slice(1);
  assert.equal(cols.length, 3);
  for (const c of cols) {
    const src = BUSY.items[ids(c)[0]].source;
    assert.ok(c.includes(src));
    for (const i of ids(c)) assert.equal(BUSY.items[i].source, src);
  }
  const six = ['A', 'B', 'C', 'D', 'E', 'F'];
  const many = merge(six.map((t, k) => ({ title: t, items: [it(k, { link: 'https://n.test/' + k })] })), six.map((t) => 'https://' + t + '.test'), NOW, 7);
  assert.equal(STYLES.bysource(many, B84, VIEW).html.split('class="nw-col"').length - 1, 4);
});

test('cardsStyle: two cards stacked at 4x4, three side by side at 8x4, no title line at 4x2', () => {
  assert.equal(ids(STYLES.cards(BUSY, boxFor(4, 4), VIEW).html).length, 2);
  assert.equal(ids(STYLES.cards(BUSY, B84, VIEW).html).length, 3);
  assert.doesNotMatch(STYLES.cards(BUSY, boxFor(4, 2), { ...VIEW, title: 'Moto' }).html, /nw-head/);
  assert.match(STYLES.cards(BUSY, boxFor(4, 4), { ...VIEW, title: 'Moto' }).html, /nw-head/);
});

test('long words: a title with a word wider than a narrow column goes on one line with an ellipsis', () => {
  const m = merge([{ title: 'S', items: [it(0, { title: 'Supercalifragilisticexpialidocious-and-more-of-it' })] }, { title: 'T', items: [it(1)] }], FEEDS, NOW, 7);
  for (const s of ['bysource', 'cards']) {
    const html = STYLES[s](m, boxFor(4, 4), VIEW).html;
    assert.match(html, /class="nw-t nw-one"[^>]*>Supercali/, s);
  }
});

test('one cell high: every style is one line of articles, with no picture', () => {
  for (const s of STYLE_NAMES) for (const w of [3, 12]) {
    const html = STYLES[s](BUSY, boxFor(w, 1), VIEW).html;
    assert.doesNotMatch(html, /<img|nw-img/, `${s} ${w}x1`);
    assert.ok(ids(html).length > 0, `${s} ${w}x1`);
  }
});

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../../web/widgets/news/widget.js';

const NOW = Date.UTC(2026, 11, 4, 9, 0);
const MIN = 60000;

// Just enough DOM for widget.js: elements with children, text, HTML, classes and listeners, sized like an 8x4 cell.
function fakeEl() {
  const e = {
    children: [], parentNode: null, className: '', clientWidth: 785, clientHeight: 322, html: '', text: '', style: {}, on: {},
    appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
    append(...cs) { for (const c of cs) e.appendChild(c); },
    replaceChildren(...cs) { e.children = []; e.html = ''; e.text = ''; e.append(...cs); },
    addEventListener(type, fn) { e.on[type] = fn; },
    classList: { toggle(c, on) { e.classes = Object.assign(e.classes || {}, { [c]: on }); } },
    get textContent() { return e.text + e.html.replace(/<[^>]+>/g, '') + e.children.map((c) => c.textContent).join(''); },
    set textContent(v) { e.children = []; e.html = ''; e.text = String(v); },
    get innerHTML() { return e.html; },
    set innerHTML(v) { e.children = []; e.text = ''; e.html = v; },
  };
  return e;
}
globalThis.document = { createElement: fakeEl };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.innerWidth = 1920;
globalThis.innerHeight = 1200;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };

const FEEDS = ['https://a.test/rss', 'https://b.test/feed'];
const ok = (feeds) => feeds.map((f, i) => ({ title: 'Source ' + i, fetchedAt: NOW, items: [{ id: 'x' + i, title: 'Headline ' + i, link: 'https://n.test/' + i, published: NOW - (i + 1) * 10 * MIN, image: 'https://img.test/' + i + '.jpg' }] }));

function setup(settings, { answer = ok, active = true, overlay = true } = {}) {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: NOW });
  const calls = [], opened = [], shows = [];
  const ctx = {
    settings,
    active: () => active,
    bridge: { call: (method, p) => { calls.push([method, p]); return Promise.resolve(answer(p.feeds, calls.length)); } },
    onShow: (fn) => { shows.push(fn); return () => {}; },
  };
  if (overlay) ctx.overlay = () => () => {};
  const cell = fakeEl();
  const unmount = mount(cell, ctx, (...a) => opened.push(a));
  return { ctx, calls, cell, opened, shows, unmount, root: cell.children[0] };
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const tap = (root, i) => root.on.click({ target: { closest: (sel) => (sel === '[data-i]' && i !== null ? { dataset: { i: String(i) } } : null) } });
afterEach(() => { mock.timers.reset(); store.clear(); });

test('no feed set: asks for one and calls nothing', async () => {
  const { calls, cell, unmount } = setup({ style: 'list', feeds: [] });
  await flush();
  assert.match(cell.textContent, /Add feeds in the editor/);
  assert.equal(calls.length, 0);
  unmount();
});

test('feeds set: one news.items call with the feeds, then the articles', async () => {
  const { calls, cell, unmount } = setup({ style: 'list', feeds: FEEDS });
  await flush();
  assert.deepEqual(calls, [['news.items', { feeds: FEEDS }]]);
  assert.match(cell.textContent, /Headline 0/);
  assert.match(cell.textContent, /Headline 1/);
  unmount();
});

test('refreshes every 5 min while on screen, never while off it', async () => {
  const on = setup({ style: 'list', feeds: FEEDS });
  await flush();
  mock.timers.tick(4 * MIN);
  await flush();
  assert.equal(on.calls.length, 1);
  mock.timers.tick(MIN);
  await flush();
  assert.equal(on.calls.length, 2);
  on.unmount();
  mock.timers.reset();

  const off = setup({ style: 'list', feeds: FEEDS }, { active: false });
  await flush();
  mock.timers.tick(20 * MIN);
  await flush();
  assert.equal(off.calls.length, 0);
  off.unmount();
});

test('a loading feed asks again after 3 s', async () => {
  const { calls, cell, unmount } = setup({ style: 'list', feeds: FEEDS }, { answer: (feeds, n) => (n === 1 ? feeds.map(() => ({ loading: true })) : ok(feeds)) });
  await flush();
  assert.match(cell.textContent, /Loading news…/);
  mock.timers.tick(3000);
  await flush();
  assert.equal(calls.length, 2);
  assert.match(cell.textContent, /Headline 0/);
  unmount();
});

test('shown: stores lastSeen (the newest article) after 2 s on screen, under a key of its own', async () => {
  const { shows, unmount } = setup({ style: 'list', feeds: FEEDS, title: 'Moto' });
  await flush();
  assert.equal(shows.length, 1);
  shows[0]();
  mock.timers.tick(1000);
  assert.equal(store.size, 0);
  mock.timers.tick(1000);
  assert.equal(store.size, 1);
  const [[key, value]] = [...store];
  assert.match(key, /^news\.lastSeen\.[0-9a-z]+$/);
  assert.doesNotMatch(key, /a\.test/);
  assert.equal(Number(value), NOW - 10 * MIN);
  unmount();
});

test('the new dot: every article before a first lastSeen is not new; a stored one marks the newer ones', async () => {
  const first = setup({ style: 'list', feeds: FEEDS });
  await flush();
  assert.doesNotMatch(first.root.children[0].innerHTML, /nw-new/);
  first.unmount();
  mock.timers.reset();
  const key = 'news.lastSeen.';
  // The same settings give the same key: store a lastSeen between the two articles.
  const again = setup({ style: 'list', feeds: FEEDS });
  await flush();
  again.shows[0]();
  mock.timers.tick(2000);
  const k = [...store.keys()][0];
  assert.ok(k.startsWith(key));
  store.set(k, String(NOW - 15 * MIN));
  again.unmount();
  mock.timers.reset();
  const third = setup({ style: 'list', feeds: FEEDS });
  await flush();
  assert.equal(third.root.children[0].innerHTML.split('nw-new').length - 1, 1);
  third.unmount();
});

test('a tap on an article opens the reader when the panel has an overlay and the page is on screen', async () => {
  const { ctx, root, opened, unmount } = setup({ style: 'list', feeds: FEEDS });
  await flush();
  tap(root, 1);
  assert.equal(opened.length, 1);
  const [c, items, i] = opened[0];
  assert.equal(c, ctx);
  assert.equal(i, 1);
  assert.equal(items[1].title, 'Headline 1');
  tap(root, null);
  ctx.active = () => false;
  tap(root, 0);
  assert.equal(opened.length, 1);
  unmount();
  mock.timers.reset();

  const editor = setup({ style: 'list', feeds: FEEDS }, { overlay: false });
  await flush();
  tap(editor.root, 0);
  assert.equal(editor.opened.length, 0);
  editor.unmount();
});

test('hero turns every 10 s while on screen', async () => {
  const { root, unmount } = setup({ style: 'hero', feeds: FEEDS });
  await flush();
  const big = () => root.children[0].innerHTML.match(/class="nw-big[^"]*" data-i="(\d+)"/)[1];
  assert.equal(big(), '0');
  mock.timers.tick(10000);
  assert.equal(big(), '1');
  unmount();
});

test('an image that fails is drawn as none from then on, the reader still gets it', async () => {
  const { root, opened, unmount } = setup({ style: 'list', feeds: FEEDS });
  await flush();
  const html = () => root.children[0].innerHTML;
  assert.ok(html().includes('src="https://img.test/0.jpg"'));
  root.on.error({ target: { tagName: 'IMG', getAttribute: (a) => (a === 'src' ? 'https://img.test/0.jpg' : null), remove() {} } });
  mock.timers.tick(60000); // the minute's re-render
  assert.ok(!html().includes('img.test/0.jpg'));
  assert.ok(html().includes('src="https://img.test/1.jpg"'));
  tap(root, 0);
  assert.equal(opened[0][1][0].image, 'https://img.test/0.jpg');
  unmount();
});

test('a failed image no longer among the articles is forgotten: back later, it is asked for again', async () => {
  const noFirst = (feeds) => ok(feeds).map((r, i) => (i ? r : { ...r, items: [{ ...r.items[0], image: undefined }] }));
  const { root, unmount } = setup({ style: 'list', feeds: FEEDS }, { answer: (feeds, n) => (n === 2 ? noFirst(feeds) : ok(feeds)) });
  await flush();
  const html = () => root.children[0].innerHTML;
  root.on.error({ target: { tagName: 'IMG', getAttribute: (a) => (a === 'src' ? 'https://img.test/0.jpg' : null), remove() {} } });
  mock.timers.tick(5 * 60000); // refresh: the image is gone from the articles
  await flush();
  assert.ok(!html().includes('img.test/0.jpg'));
  mock.timers.tick(5 * 60000); // refresh: it is back
  await flush();
  assert.ok(html().includes('src="https://img.test/0.jpg"'));
  unmount();
});

test('shown: Hero waits a full turn after a show, and lastSeen counts from the first render with articles', async () => {
  const { root, shows, unmount } = setup({ style: 'hero', feeds: FEEDS }, { answer: (feeds, n) => (n === 1 ? feeds.map(() => ({ loading: true })) : ok(feeds)) });
  await flush();
  mock.timers.tick(5000); // the second answer arrives at 3 s
  await flush();
  shows[0]();
  const big = () => root.children[0].innerHTML.match(/class="nw-big[^"]*" data-i="(\d+)"/)[1];
  const at = big();
  mock.timers.tick(9000);
  assert.equal(big(), at);
  mock.timers.tick(1000);
  assert.notEqual(big(), at);
  unmount();
  mock.timers.reset();
  store.clear();

  const late = setup({ style: 'list', feeds: FEEDS }, { answer: (feeds, n) => (n === 1 ? feeds.map(() => ({ loading: true })) : ok(feeds)) });
  await flush();
  late.shows[0]();
  mock.timers.tick(2000); // still loading: nothing seen yet
  assert.equal(store.size, 0);
  mock.timers.tick(1000); // the articles arrive at 3 s
  await flush();
  mock.timers.tick(1000);
  assert.equal(store.size, 0);
  mock.timers.tick(1000);
  assert.equal(store.size, 1);
  late.unmount();
});

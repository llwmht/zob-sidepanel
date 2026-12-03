process.env.TZ = 'Europe/Paris';
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../../web/widgets/calendar/widget.js';
import { windowFor } from '../../web/widgets/calendar/model.js';

const NOW = new Date(2026, 11, 3, 9, 13).getTime();

// Just enough DOM for widget.js: elements with children, text and HTML, sized like an 8x4 cell.
function fakeEl() {
  const e = {
    children: [], parentNode: null, className: '', clientWidth: 785, clientHeight: 322, html: '', text: '',
    appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
    append(...cs) { for (const c of cs) e.appendChild(c); },
    replaceChildren(...cs) { e.children = []; e.html = ''; e.text = ''; e.append(...cs); },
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

const LINKS = { style: 'today', cal1Url: 'https://a.test/home.ics', cal1Name: 'Home', cal3Url: 'webcal://b.test/work', cal3Name: 'Work' };
const ok = (feeds) => feeds.map(() => ({ events: [{ start: NOW + 47 * 60000, end: NOW + 107 * 60000, allDay: false, title: 'Client Durand' }], fetchedAt: NOW, skipped: 0 }));

function setup(settings, answer = ok, active = true) {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: NOW });
  const calls = [];
  const ctx = { settings, active: () => active, bridge: { call: (method, p) => { calls.push([method, p]); return Promise.resolve(answer(p.feeds, calls.length)); } } };
  const cell = fakeEl();
  return { calls, cell, unmount: mount(cell, ctx) };
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
afterEach(() => mock.timers.reset());

test('no link set: asks for one and calls nothing', async () => {
  const { calls, cell, unmount } = setup({ style: 'today', cal1Url: '  ' });
  await flush();
  assert.match(cell.textContent, /Add a calendar link in the editor/);
  assert.equal(calls.length, 0);
  unmount();
});

test('links set: one calendar.events call for the window, links as they are, then the events', async () => {
  const { calls, cell, unmount } = setup(LINKS);
  await flush();
  assert.deepEqual(calls, [['calendar.events', { feeds: ['https://a.test/home.ics', 'webcal://b.test/work'], ...windowFor(NOW) }]]);
  assert.match(cell.textContent, /Client Durand/);
  assert.doesNotMatch(cell.textContent, /a\.test|b\.test/);
  unmount();
});

test('a loading feed asks again after 3 s; a settled one does not within 5 s', async () => {
  const loading = setup(LINKS, (feeds, n) => (n === 1 ? feeds.map(() => ({ loading: true })) : ok(feeds)));
  await flush();
  assert.match(loading.cell.textContent, /Loading calendars…/);
  mock.timers.tick(3000);
  await flush();
  assert.equal(loading.calls.length, 2);
  assert.match(loading.cell.textContent, /Client Durand/);
  loading.unmount();
  mock.timers.reset();

  const settled = setup(LINKS);
  await flush();
  mock.timers.tick(5000);
  await flush();
  assert.equal(settled.calls.length, 1);
  settled.unmount();
});

test('a failed call keeps the last render and retries after 2 min', async () => {
  const { calls, cell, unmount } = setup(LINKS, (feeds, n) => (n === 2 ? Promise.reject(new Error('timeout')) : ok(feeds)));
  await flush();
  mock.timers.tick(5 * 60000);
  await flush();
  assert.equal(calls.length, 2);
  assert.match(cell.textContent, /Client Durand/);
  mock.timers.tick(60000);
  await flush();
  assert.equal(calls.length, 2);
  mock.timers.tick(60000);
  await flush();
  assert.equal(calls.length, 3);
  unmount();
});

test('not on screen: no call', async () => {
  const { calls, unmount } = setup(LINKS, ok, false);
  await flush();
  mock.timers.tick(10 * 60000);
  await flush();
  assert.equal(calls.length, 0);
  unmount();
});

test('a reply that is not a list keeps the last render, later renders still work, and retries after 2 min', async () => {
  for (const bad of [null, {}, { error: 'x' }]) {
    const { calls, cell, unmount } = setup(LINKS, (feeds, n) => (n === 2 ? bad : ok(feeds)));
    await flush();
    mock.timers.tick(5 * 60000);
    await flush();
    assert.equal(calls.length, 2);
    mock.timers.tick(60000); // a re-render with the last good rows
    await flush();
    assert.match(cell.textContent, /Client Durand/, JSON.stringify(bad));
    mock.timers.tick(60000);
    await flush();
    assert.equal(calls.length, 3);
    unmount();
    mock.timers.reset();
  }
});

test('an unnamed calendar is its host or "Calendar N": no part of a link is ever rendered', async () => {
  const links = { style: 'today', cal1Url: 'https://a.test/private-SECRET/home.ics', cal1Name: 'Home', cal2Url: 'private-SECRET.test/basic.ics?token=KEY' };
  globalThis.innerHeight = 800; // 1vmin = 8px: the body is a true 8x4, which has the legend
  const { cell, unmount } = setup(links, (feeds) => [ok(feeds)[0], { error: 'Link refused (403)' }]);
  await flush();
  const text = cell.textContent;
  globalThis.innerHeight = 1200;
  assert.match(text, /Calendar 2: Link refused \(403\)/);
  assert.equal(text.split('Calendar 2').length - 1, 2, 'in the legend and the note');
  assert.doesNotMatch(text, /SECRET|KEY|basic|a\.test/);
  unmount();
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pick, readNumber, formatNumber, shortNumber, levelOf, load } from '../../web/widgets/json-value/model.js';
import { mount } from '../../web/widgets/json-value/widget.js';

const MIN = 60000;
const ok = (value) => ({ status: 200, contentType: 'application/json', text: JSON.stringify(value) });
/** A bridge that gives `answers` in turn (an Error rejects) and records the calls. */
function fakeBridge(...answers) {
  const calls = [];
  return { calls, call: (method, params) => {
    calls.push([method, params]);
    const a = answers[calls.length - 1];
    return a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
  } };
}

test('pick follows dots and list indexes, own keys only', () => {
  const json = { data: [{ value: 0 }, { value: null }], name: 'abc' };
  assert.equal(pick(json, 'data.0.value'), 0);
  assert.equal(pick(json, 'data.1.value'), null);
  assert.equal(pick(42, ''), 42);
  for (const path of ['data.2.value', 'data.1.value.x', 'name.0', 'nope', 'toString', 'data.', '__proto__.x']) {
    assert.equal(pick(json, path), undefined, path);
  }
});

test('readNumber takes numbers and numbers sent as text, and says what is wrong otherwise', () => {
  assert.equal(readNumber(ok({ v: 0 }), 'v'), 0);
  assert.equal(readNumber(ok({ v: ' 40.5 ' }), 'v'), 40.5);
  assert.equal(readNumber({ status: 200, text: '12' }, ''), 12);
  assert.throws(() => readNumber({ status: 404, text: '{"v":1}' }, 'v'), { message: 'HTTP 404' });
  assert.throws(() => readNumber({ status: 200, text: '<html>' }, 'v'), { message: 'The answer is not JSON' });
  assert.throws(() => readNumber(ok({ v: 1 }), 'w'), { message: 'Nothing at this path' });
  for (const v of ['', ' ', 'high', null, true, [], [5], {}]) {
    assert.throws(() => readNumber(ok({ v }), 'v'), { message: 'Not a number at this path' }, JSON.stringify(v));
  }
});

test('formatNumber: automatic decimals keep small numbers, set ones are kept in range', () => {
  assert.equal(formatNumber(1234567.891), '1,234,567.89');
  assert.equal(formatNumber(40), '40');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(0.00012345), '0.000123');
  assert.equal(formatNumber(-3.5, null), '−3.5');
  assert.equal(formatNumber(3.14159, 3), '3.142');
  assert.equal(formatNumber(2, 1), '2.0');
  assert.equal(formatNumber(2.6, -4), '3');
  assert.equal(formatNumber(2, 500), '2.0000000000');
  assert.equal(formatNumber(-0.4, 0), '0');
  assert.equal(formatNumber(-0.4, 1), '−0.4');
});

test('shortNumber stays short at any size', () => {
  assert.equal(shortNumber(123456789.12), '123.46M');
  assert.equal(shortNumber(-8.1e20), '−8.1E20');
  assert.equal(shortNumber(1.5e-7), '1.5E−7');
  assert.equal(shortNumber(0.5), '0.5');
  assert.equal(shortNumber(0), '0');
});

test('levelOf: thresholds are included, an unset one never matches', () => {
  assert.equal(levelOf(20, 20, 80), 'low');
  assert.equal(levelOf(80, 20, 80), 'high');
  assert.equal(levelOf(50, 20, 80), '');
  assert.equal(levelOf(0, null, undefined), '');
  assert.equal(levelOf(5, null, null), '');
});

test('load asks at most every 5 minutes and shares its answer', async () => {
  const b = fakeBridge(ok(1), ok(2));
  const url = 'https://api.example/gentle';
  const first = load(b, url, '', 0);
  assert.equal(load(b, url, '', 1), first, 'a second widget waits for the same answer');
  await first;
  await load(b, url, '', 5 * MIN - 1);
  assert.equal(b.calls.length, 1);
  assert.deepEqual((await load(b, url, '', 5 * MIN)).points, [1, 2]);
  assert.deepEqual(b.calls[0], ['net.fetch', { url }]);
});

test('load makes one call for several numbers of the same address', async () => {
  const b = fakeBridge(ok({ a: 1, b: 2 }), new Error('Offline'), ok({ a: 3, b: 4 }));
  const both = (now) => Promise.all(['a', 'b'].map((path) => load(b, 'https://api.example/both', path, now)
    .then(({ points, error }) => ({ points, error }))));
  await both(0);
  assert.deepEqual(await both(MIN), [{ points: [1], error: '' }, { points: [2], error: '' }], 'the same reply adds no point');
  assert.equal(b.calls.length, 1);
  assert.deepEqual(await both(5 * MIN), [{ points: [1], error: 'Offline' }, { points: [2], error: 'Offline' }]);
  assert.deepEqual(await both(6 * MIN), [{ points: [1, 3], error: '' }, { points: [2, 4], error: '' }]);
  assert.equal(b.calls.length, 3);
});

test('load keeps the last number on an error; only Offline is asked again after a minute', async () => {
  const b = fakeBridge(ok(7), new Error('Offline'), { status: 429, text: '' }, ok(8));
  const at = (now) => load(b, 'https://api.example/errors', '', now);
  await at(0);
  assert.deepEqual(await at(5 * MIN).then(({ points, error }) => ({ points, error })), { points: [7], error: 'Offline' });
  assert.equal((await at(6 * MIN)).error, 'HTTP 429');
  await at(8 * MIN);
  assert.equal(b.calls.length, 3, 'a refusal waits the full 5 minutes');
  const last = await at(11 * MIN);
  assert.equal(last.error, '');
  assert.deepEqual(last.points, [7, 8]);
});

test('load words the bridge errors for the panel', async () => {
  const cases = [['Private address', 'Private address'], ['bridge unavailable', 'Check it on the tablet'], ['bridge timeout: net.fetch', 'Too slow']];
  for (const [message, shown] of cases) assert.equal((await load(fakeBridge(new Error(message)), 'https://e.example/' + shown, '', 0)).error, shown);
  assert.equal((await load(fakeBridge(new TypeError('Failed to fetch')), 'https://e.example/cors', '', 0)).error, 'Check it on the tablet');
});

test('load keeps the last 288 points', async () => {
  const b = { call: () => Promise.resolve(ok(1)) };
  let e;
  for (let i = 0; i < 300; i++) e = await load(b, 'https://api.example/day', '', i * 5 * MIN);
  assert.equal(e.points.length, 288);
});

// Just enough DOM for json-value/widget.js: a tree with text.
function fakeEl() {
  const e = {
    children: [], own: '', clientWidth: 608, clientHeight: 270, html: '',
    style: { setProperty() {} }, classList: { toggle() {} },
    append(...cs) { e.children.push(...cs); },
    appendChild(c) { e.children.push(c); return c; },
    replaceChildren(...cs) { e.children = cs; },
    set textContent(v) { e.own = String(v); },
    get text() { return [e.own, ...e.children.map((c) => c.text)].filter(Boolean).join('|'); },
    set innerHTML(v) { e.html = v; },
  };
  return e;
}
globalThis.document = { createElement: fakeEl };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.cancelAnimationFrame = () => {};
globalThis.innerWidth = 1920;
globalThis.innerHeight = 1200;
const settle = () => new Promise((r) => setImmediate(r));

function mounted(settings, bridge, more) {
  const cell = fakeEl();
  const ctx = { settings, bridge, active: () => true, ...more };
  return { cell, unmount: mount(cell, ctx) };
}

test('the widget shows the number, its unit and its level; settings stay text', async () => {
  const b = fakeBridge(ok({ fee: 90 }));
  const { cell, unmount } = mounted({ url: 'https://api.example/fee', path: ' fee ', label: '<b>Fee', unit: 'sat', high: 80 }, b);
  try {
    assert.match(cell.text, /Loading…/);
    await settle();
    assert.equal(cell.text, '<b>Fee|High|90|sat');
  } finally { unmount(); }
});

test('on one line, a number that could not be refreshed says why', async () => {
  const url = 'https://api.example/stale';
  await load(fakeBridge(ok(7)), url, '', Date.now() - 6 * MIN);
  const { cell, unmount } = mounted({ url, label: 'Fee', style: 'line', high: 5 }, fakeBridge(new Error('Offline')));
  try {
    await settle();
    assert.equal(cell.text, 'Fee|Offline|7');
  } finally { unmount(); }
});

test('coming back to the page or drawing it again asks nothing new', async () => {
  const b = fakeBridge(ok(5));
  const settings = { url: 'https://api.example/warm', style: 'chart' };
  let warm;
  const one = mounted(settings, b, { onWarm: (fn) => { warm = fn; return () => {}; } });
  await settle();
  warm(); warm();
  await settle();
  one.unmount();
  const two = mounted(settings, b);
  await settle();
  two.unmount();
  assert.equal(two.cell.text, 'api.example|5');
  assert.equal(b.calls.length, 1);
});

test('miniatures show a sample and ask nothing; so does a widget without an address', async () => {
  const b = fakeBridge();
  const mini = mounted({ url: 'https://api.example/mini', label: 'Index' }, b, { mini: true });
  assert.equal(mini.cell.text, 'Index|64');
  mini.unmount();
  const empty = mounted({}, b);
  assert.match(empty.cell.text, /Set an https address in the editor/);
  empty.unmount();
  await settle();
  assert.equal(b.calls.length, 0);
});

test('an answer after the widget is gone draws nothing', async () => {
  const { cell, unmount } = mounted({ url: 'https://api.example/gone' }, fakeBridge(ok(3)));
  unmount();
  const before = cell.text;
  await settle();
  assert.equal(cell.text, before);
});

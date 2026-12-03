import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../../web/widgets/markets/widget.js';

// Just enough DOM for markets/widget.js: elements with children, classes, listeners and HTML.
function fakeEl() {
  const classes = new Set();
  const e = {
    children: [], style: {}, clientWidth: 1880, clientHeight: 120, html: '', text: '',
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    get className() { return [...classes].join(' '); },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
    appendChild(c) { e.children.push(c); return c; },
    append(...cs) { cs.forEach((c) => e.appendChild(c)); },
    replaceChildren(...cs) { e.children = []; e.append(...cs); },
    addEventListener() {},
    querySelectorAll: () => [],
    set textContent(v) { e.children = []; e.text = String(v); },
    set innerHTML(v) { e.html = v; },
  };
  return e;
}
globalThis.document = { createElement: fakeEl };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.innerWidth = 1920;
globalThis.innerHeight = 1200;

test('the Ticker starts as soon as its page shows, not at the next 5 s check', () => {
  let active = false;
  let shown = null;
  const ctx = {
    settings: { style: 'ticker', symbols: 'AAPL' },
    active: () => active,
    bridge: { call: () => new Promise(() => {}) },
    onShow: (fn) => { shown = fn; return () => { shown = null; }; },
  };
  const cell = fakeEl();
  const unmount = mount(cell, ctx);
  try {
    const root = cell.children[0];
    assert.ok(root.classList.contains('mk-paused'), 'paused while its page is hidden');
    assert.equal(typeof shown, 'function', 'the widget listens for its page showing');
    active = true; // the panel shows the page…
    shown(); // …and tells the widgets at once
    assert.ok(!root.classList.contains('mk-paused'), 'the tape runs from the first frame the page is seen');
  } finally {
    unmount(); // clears the 5 s timer, or the test never ends
  }
  assert.equal(shown, null, 'unmount stops listening');
});

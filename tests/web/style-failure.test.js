// A style that throws must reach the self-test as an error, not read as a missing battery or PC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const W = '../../web/widgets/';
function fakeEl() {
  const e = { children: [], own: '', clientWidth: 608, clientHeight: 270, style: { setProperty() {} }, classList: { toggle() {}, add() {} }, dataset: {},
    append(...cs) { e.children.push(...cs); }, appendChild(c) { e.children.push(c); return c; }, replaceChildren(...cs) { e.children = cs; },
    addEventListener() {}, contains() { return false; }, querySelectorAll() { return []; },
    set textContent(v) { e.own = String(v); e.children = []; }, get textContent() { return e.own; },
    get text() { return [e.own, ...e.children.map((c) => c.text)].filter(Boolean).join('|'); }, set innerHTML(v) {} };
  return e;
}
globalThis.document = { createElement: fakeEl, activeElement: null };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.cancelAnimationFrame = () => {};
globalThis.innerWidth = 1920; globalThis.innerHeight = 1200;
const answers = { battery: { level: 80, status: 'discharging', plugged: 'none', history: [] }, 'pc.state': { online: true, name: 'PC', claude: { sessions: [] }, macros: [{ id: 'a', name: 'A' }] }, 'pc.list': [{ id: 'a', name: 'PC', online: true, selected: true }] };
for (const type of ['battery', 'claude-code', 'computers', 'macros']) {
  test(type + ': a style that throws is not shown as "unavailable"', async () => {
    const { mount } = await import(W + type + '/widget.js');
    const { STYLES } = await import(W + type + '/styles.js');
    const kept = { ...STYLES };
    for (const k of Object.keys(STYLES)) STYLES[k] = () => { throw new TypeError('style broke'); };
    const cell = fakeEl();
    let warm;
    const unmount = mount(cell, { settings: {}, bridge: { call: async (m) => answers[m] }, active: () => false, onWarm: (fn) => { warm = fn; return () => {}; } });
    try {
      await assert.rejects(warm(), /style broke/);
    } finally { unmount(); Object.assign(STYLES, kept); }
  });
}

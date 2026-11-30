import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlassLayer } from '../../web/shared/glass-layer.js';
import { DEFAULT_LOOK } from '../../web/shared/look.js';

// A document with no WebGL (and no 2D either): getContext always returns null.
function fakeHost() {
  const doc = {
    defaultView: { devicePixelRatio: 1 },
    createElement: () => ({ style: {}, getContext: () => null, addEventListener() {}, removeEventListener() {} }),
  };
  const classes = new Set();
  return {
    ownerDocument: doc,
    style: {},
    clientWidth: 960,
    clientHeight: 600,
    children: [],
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    insertBefore(el) { this.children.unshift(el); },
    removeChild(el) { this.children = this.children.filter((c) => c !== el); },
    get firstChild() { return this.children[0] || null; },
  };
}

test('fallsBackToSolidWithoutWebgl', async () => {
  const host = fakeHost();
  const layer = createGlassLayer(host, { look: DEFAULT_LOOK, loadImage: async () => null });
  assert.equal(host.classList.contains('solid'), true);
  assert.equal(host.children[0].className, 'glass');
  layer.redraw([]);
  await new Promise((r) => setTimeout(r, 10));
  layer.destroy();
  assert.equal(host.children.length, 0);
});

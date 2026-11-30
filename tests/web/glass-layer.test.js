import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlassLayer } from '../../web/shared/glass-layer.js';
import { DEFAULT_LOOK } from '../../web/shared/look.js';

// A 2D context that accepts every call; enough for the wallpaper generators.
function fake2d() {
  const noop = () => ({ addColorStop() {} });
  return new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop),
  });
}

// A document with a 2D canvas but no WebGL: getContext('webgl') returns null.
function fakeHost() {
  const doc = {
    defaultView: { devicePixelRatio: 1 },
    createElement: () => ({
      style: {},
      getContext: (kind) => (kind === '2d' ? fake2d() : null),
      toDataURL: () => 'data:image/jpeg;base64,AAAA',
      addEventListener() {},
      removeEventListener() {},
    }),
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
  // The generated wallpaper was drawn with the host's document and became the solid background.
  assert.equal(host.style.backgroundImage, 'url("data:image/jpeg;base64,AAAA")');
  layer.destroy();
  assert.equal(host.children.length, 0);
});

test('solid mode shows the uploaded image as the background', async () => {
  const host = fakeHost();
  const look = { wallpaper: { kind: 'image', name: 'strands', seed: 7 }, glass: DEFAULT_LOOK.glass, solid: true };
  createGlassLayer(host, { look, loadImage: async () => ({ src: '/wallpaper', width: 1920, height: 1200 }) });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(host.classList.contains('solid'), true);
  assert.equal(host.style.backgroundImage, 'url("/wallpaper")');
});

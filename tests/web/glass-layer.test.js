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

// A WebGL context where every call succeeds; counts loseContext().
function fakeGl(gl) {
  const lose = { loseContext: () => { gl.lost++; } };
  return new Proxy({}, {
    get: (t, k) => (k === 'getShaderParameter' || k === 'getProgramParameter' ? () => true
      : k === 'getExtension' ? (name) => (name === 'WEBGL_lose_context' ? lose : null) : () => null),
  });
}

// A document with a 2D canvas; WebGL only with `webgl` (getContext('webgl') returns null otherwise).
// The canvases record their listeners (`canvas.on`) and WebGL use (`gl.made`, `gl.lost`).
function fakeHost(webgl) {
  const gl = { made: 0, lost: 0 };
  const made = []; // every canvas created, to see the wallpapers drawn
  const doc = {
    defaultView: { devicePixelRatio: 1 },
    createElement: () => {
      const on = {};
      const el = {
        style: {},
        on,
        ownerDocument: doc,
        getContext: (kind) => (kind === '2d' ? fake2d() : webgl ? (gl.made++, fakeGl(gl)) : null),
        toDataURL: () => 'data:image/jpeg;base64,AAAA',
        addEventListener(type, fn) { on[type] = fn; },
        removeEventListener(type) { delete on[type]; },
      };
      made.push(el);
      return el;
    },
  };
  const classes = new Set();
  return {
    gl,
    made,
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

test('a lost WebGL context shows solid panes until it is restored', async () => {
  const host = fakeHost(true);
  const layer = createGlassLayer(host, { look: DEFAULT_LOOK, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 10));
  const canvas = host.children[0];
  assert.equal(host.classList.contains('solid'), false);
  let prevented = false;
  canvas.on.webglcontextlost({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true); // without it the browser never restores the context
  assert.equal(host.classList.contains('solid'), true);
  canvas.on.webglcontextrestored({});
  assert.equal(host.classList.contains('solid'), false);
  layer.destroy();
  assert.equal(host.gl.lost, 1); // destroy gives the context back
  assert.deepEqual(Object.keys(canvas.on), []);
});

test('Reduce Transparency builds no WebGL context until it is turned off', async () => {
  const host = fakeHost(true);
  const solid = Object.assign({}, DEFAULT_LOOK, { solid: true });
  const layer = createGlassLayer(host, { look: solid, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(host.gl.made, 0);
  assert.equal(host.classList.contains('solid'), true);
  layer.setLook(Object.assign({}, DEFAULT_LOOK, { solid: false }));
  assert.equal(host.gl.made, 1);
  assert.equal(host.classList.contains('solid'), false);
});

test('an animated wallpaper is drawn again, small, until the layer is destroyed; a still one once', async () => {
  const wide = (host) => host.made.filter((c) => c.width === 480).length;
  const host = fakeHost(true);
  const look = Object.assign({}, DEFAULT_LOOK, { wallpaper: { kind: 'generated', name: 'aurora', seed: 7 } });
  const layer = createGlassLayer(host, { look, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 300));
  const drawn = wide(host);
  assert.ok(drawn >= 3, `${drawn} frames in 300 ms`);
  layer.destroy();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(wide(host), drawn, 'no frame after destroy');
  const still = fakeHost(true);
  createGlassLayer(still, { look: DEFAULT_LOOK, loadImage: async () => null }).destroy();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(wide(still), 0);
});

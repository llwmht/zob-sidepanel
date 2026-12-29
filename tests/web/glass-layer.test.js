import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlassLayer } from '../../web/shared/glass-layer.js';
import { DEFAULT_LOOK } from '../../web/shared/look.js';

// A 2D context that accepts every call; enough for the wallpaper generators.
// `stats.drawn` counts full-size wallpapers drawn (their grain pass reads the whole canvas).
function fake2d(stats) {
  const noop = () => ({ addColorStop() {} });
  return new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => {
      if (w >= 960) stats.drawn = (stats.drawn || 0) + 1;
      const data = new Uint8ClampedArray(w * h * 4);
      // `stats.split`: the left half white, the right half black (to tell bright panes from dark ones).
      if (stats.split) for (let i = 0; i < w * h; i++) if (i % w < w / 2) data.fill(255, i * 4, i * 4 + 3);
      return { data };
    } : noop),
  });
}

// A WebGL context where every call succeeds; counts loseContext().
function fakeGl(gl) {
  const lose = { loseContext: () => { gl.lost++; } };
  return new Proxy({}, {
    get: (t, k) => (k === 'getShaderParameter' || k === 'getProgramParameter' ? () => true
      : k === 'getExtension' ? (name) => (name === 'WEBGL_lose_context' ? lose : null)
        : k === 'drawArrays' ? () => { gl.draws = (gl.draws || 0) + 1; } : () => null),
  });
}

// A document with a 2D canvas; WebGL only with `webgl` (getContext('webgl') returns null otherwise).
// The canvases record their listeners (`canvas.on`) and WebGL use (`gl.made`, `gl.lost`).
function fakeHost(webgl, split) {
  const gl = { made: 0, lost: 0, split };
  const made = []; // every canvas created, to see the wallpapers drawn
  const doc = {
    defaultView: { devicePixelRatio: 1, getComputedStyle: () => ({ borderTopLeftRadius: '10px' }) },
    createElement: () => {
      const on = {};
      const el = {
        style: {},
        on,
        ownerDocument: doc,
        getContext: (kind) => (kind === '2d' ? fake2d(gl) : webgl ? (gl.made++, fakeGl(gl)) : null),
        toDataURL: () => 'data:image/jpeg;base64,AAAA',
        clientWidth: 960,
        clientHeight: 600,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 }),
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

test('an animated wallpaper is drawn once, then the glass ripples it until the layer is destroyed', async () => {
  const host = fakeHost(true);
  const look = Object.assign({}, DEFAULT_LOOK, { wallpaper: { kind: 'generated', name: 'aurora', seed: 7 } });
  const layer = createGlassLayer(host, { look, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 300));
  const frames = host.gl.draws || 0, canvases = host.made.length;
  assert.ok(frames >= 5, `${frames} glass frames in 300 ms`);
  layer.destroy();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(host.gl.draws, frames, 'no frame after destroy');
  assert.equal(host.made.length, canvases, 'the wallpaper is not drawn again');
  const still = fakeHost(true);
  createGlassLayer(still, { look: DEFAULT_LOOK, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok((still.gl.draws || 0) <= 1, 'a still wallpaper is drawn once');
});

test('setLook resolves once the new wallpaper is drawn, and a wallpaper seen before is not drawn again', async () => {
  const host = fakeHost(true);
  const layer = createGlassLayer(host, { look: DEFAULT_LOOK, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 20));
  const look = (name) => Object.assign({}, DEFAULT_LOOK, { wallpaper: { kind: 'generated', name, seed: 7 } });
  await layer.setLook(look('waves'));
  assert.equal(host.gl.drawn, 2, 'strands, then waves');
  await layer.setLook(DEFAULT_LOOK);
  await layer.setLook(look('waves'));
  assert.equal(host.gl.drawn, 2, 'strands and waves came from the cache');
  layer.destroy();
});

test('moving panes keep the brightness measured at rest; off-screen and glass-off cells are safe', async () => {
  const host = fakeHost(true, true);
  const layer = createGlassLayer(host, { look: DEFAULT_LOOK, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 50));
  const cell = (x, glass) => ({ x, dataset: glass ? { glass } : {}, getBoundingClientRect() { return { left: this.x, top: 100, width: 200, height: 150 }; } });
  const a = cell(40), dark = cell(700);
  const atRest = layer.redraw([a, dark]);
  const bright = atRest[0].dim, black = atRest[1].dim;
  assert.notEqual(bright, black, 'the fake wallpaper is bright on the left, black on the right');
  a.x = 700; // the slide carries the bright pane over the black half
  assert.equal(layer.redraw([a], { moving: true })[0].dim, bright, 'the dim measured at rest is kept');
  assert.equal(layer.redraw([a])[0].dim, black, 'a normal redraw measures again');
  const b = cell(700);
  layer.measure([b]); // the arriving page, measured before its slide
  b.x = 40;
  assert.equal(layer.redraw([b], { moving: true })[0].dim, black);
  const off = cell(-800), frame = cell(300, 'off');
  const moving = layer.redraw([off, frame], { moving: true });
  assert.equal(moving.length, 1, 'a glass-off cell has no pane');
  assert.equal(moving[0].x, -800);
  layer.destroy();
});

test('during a slide the moving redraws replace the animated wallpaper frames (one GPU draw per frame, not two)', async (t) => {
  const host = fakeHost(true);
  const look = Object.assign({}, DEFAULT_LOOK, { wallpaper: { kind: 'generated', name: 'aurora', seed: 7 } });
  const layer = createGlassLayer(host, { look, loadImage: async () => null });
  await new Promise((r) => setTimeout(r, 100));
  const cell = { dataset: {}, getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 100 }) };
  layer.redraw([cell]);
  const before = host.gl.draws || 0;
  let moving = 0;
  let now = Date.now(); // the slide's own clock: a stalled machine must not look like a slide that ended
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 10; i++) { now += 16; layer.redraw([cell], { moving: true }); moving++; await new Promise((r) => setTimeout(r, 16)); }
  const during = (host.gl.draws || 0) - before;
  layer.destroy();
  assert.equal(during, moving, `${during} draws for ${moving} slide frames`);
});

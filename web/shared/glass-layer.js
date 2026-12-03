// Mounts the glass behind a grid of cells: one canvas drawing the wallpaper and a pane under each cell.
// Without WebGL (or with look.solid) the host gets the class `solid` and the wallpaper as a CSS background.
// Used by the panel and, later, by the editor's stage.
import { Glass } from './glass.js';
import { makeWallpaper, ANIMATED } from './wallpapers.js';
import { autoDim, percentile, relativeLuminance } from './look.js';

const LUM_SCALE = 1 / 8;
// Animated wallpapers ripple on the GPU (no redraw, no upload): only the glass is drawn again, 30 times a second.
const ANIM_FPS = 30;

export function createGlassLayer(host, opts) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const loadImage = opts.loadImage || (() => Promise.resolve(null));
  let look = opts.look;
  let glass = null;
  let wall = null;      // the wallpaper at device resolution (canvas or image)
  let lum = null;       // { w, h, values }: luminance of a 1/8 copy of the blurred wallpaper
  let dims = {};        // pane rect -> L90, so a page change does not sort pixels again
  let cells = [];
  let wallKey = '';
  let destroyed = false;
  let anim = 0;         // the animated wallpaper's timer
  let panes = [];       // the panes last measured, drawn again on each animation frame
  const made = new Map(); // the last few generated wallpapers by key, so pages that switch wallpaper go back instantly

  const canvas = doc.createElement('canvas');
  canvas.className = 'glass';
  host.insertBefore(canvas, host.firstChild);

  // Reduce Transparency never draws glass: no WebGL context or textures until it is turned off.
  const start = () => {
    if (look.solid) return;
    try { glass = new Glass(canvas, look.glass); } catch (e) { glass = null; }
    upload();
  };
  const isSolid = () => look.solid || !glass;

  function applyMode() {
    host.classList.toggle('solid', isSolid());
    let bg = '';
    if (isSolid() && wall) {
      try { bg = 'url("' + (wall.src || wall.toDataURL('image/jpeg', 0.9)) + '")'; } catch (e) { /* no wallpaper: black */ }
    }
    host.style.backgroundImage = bg;
  }

  // Auto dim needs pixels of the blurred wallpaper; read once per wallpaper or blur change.
  function measure() {
    lum = null;
    dims = {};
    const src = glass && glass.frost;
    if (!src) return;
    try {
      const w = Math.max(1, Math.round(src.width * LUM_SCALE)), h = Math.max(1, Math.round(src.height * LUM_SCALE));
      const c = doc.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.drawImage(src, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data;
      const values = new Float32Array(w * h);
      for (let i = 0; i < values.length; i++) values[i] = relativeLuminance(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      lum = { w, h, values };
    } catch (e) { lum = null; /* no pixel access: the dim setting applies as is */ }
  }

  function paneDim(p) {
    const setting = look.glass.dim;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!lum || !cw || !ch) return setting;
    const key = [p.x, p.y, p.w, p.h, cw, ch].map(Math.round).join(',');
    if (!(key in dims)) dims[key] = l90(p, cw, ch);
    return autoDim(setting, dims[key]);
  }

  function l90(p, cw, ch) {
    const x0 = Math.max(0, Math.floor(p.x / cw * lum.w)), x1 = Math.min(lum.w, Math.ceil((p.x + p.w) / cw * lum.w));
    const y0 = Math.max(0, Math.floor(p.y / ch * lum.h)), y1 = Math.min(lum.h, Math.ceil((p.y + p.h) / ch * lum.h));
    const under = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) under.push(lum.values[y * lum.w + x]);
    return percentile(under, 0.9);
  }

  function upload() {
    if (!glass || !wall) return;
    glass.setWallpaper(wall);
    measure();
  }

  function loadWallpaper() {
    const wp = look.wallpaper;
    wallKey = JSON.stringify(wp);
    const key = wallKey;
    // Drawn at the host's device resolution.
    const motion = wp.kind === 'generated' && !win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? ANIMATED[wp.name] : null;
    const generate = (name, seed) => {
      const dpr = win.devicePixelRatio || 1, W = Math.round((host.clientWidth || 960) * dpr), H = Math.round((host.clientHeight || 600) * dpr);
      const k = [name, seed, W, H].join();
      if (!made.has(k)) {
        made.set(k, makeWallpaper(name, W, H, seed, doc));
        if (made.size > 4) made.delete(made.keys().next().value); // about 9 MB each at 1920 x 1200
      }
      return made.get(k);
    };
    clearInterval(anim);
    if (glass) glass.setWarp(null, 0);
    // An image without a stored file falls back to the last generated wallpaper (name and seed are kept).
    const pending = wp.kind === 'image'
      ? loadImage().then((img) => img || generate(wp.name, wp.seed))
      : Promise.resolve().then(() => generate(wp.name, wp.seed));
    return pending.then((w) => {
      if (destroyed || key !== wallKey) return;
      wall = w;
      upload();
      applyMode();
      redraw(cells);
      if (motion) animate(motion);
    }).catch(() => { /* no wallpaper: the panes stay on black */ });
  }

  // Ripples the wallpaper and draws the glass again; idle while hidden (another app, night) or solid.
  function animate(motion) {
    const t0 = Date.now();
    anim = setInterval(() => {
      if (destroyed || doc.hidden || host.style.visibility === 'hidden' || isSolid()) return;
      glass.setWarp(motion, (Date.now() - t0) / 1000);
      if (Date.now() - movedAt < 100) return; // a page slide draws every frame already, with this warp
      glass.draw(panes);
    }, 1000 / ANIM_FPS);
  }

  // Each cell's corner radius and dim at its resting place: a page slide redraws every frame without measuring again.
  const rest = new WeakMap();
  let movedAt = 0; // the last redraw of moving panes

  function paneOf(el, base, moving) {
    const b = el.getBoundingClientRect();
    const p = { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height };
    const known = moving && rest.get(el);
    if (known) return Object.assign(p, known);
    p.r = Math.min(parseFloat(win.getComputedStyle(el).borderTopLeftRadius) || 0, b.width / 2, b.height / 2);
    p.dim = paneDim(p);
    rest.set(el, { r: p.r, dim: p.dim });
    return p;
  }

  /** Draws a pane under each cell. `opts.moving`: the cells are sliding, so each keeps its resting radius and dim. */
  function redraw(cellEls, opts) {
    cells = cellEls || [];
    if (destroyed || isSolid() || !wall) return;
    const dpr = win.devicePixelRatio || 1;
    const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const base = canvas.getBoundingClientRect(), moving = !!(opts && opts.moving);
    if (moving) movedAt = Date.now();
    panes = cells.filter((el) => el.dataset.glass !== 'off').map((el) => paneOf(el, base, moving)).filter((p) => p.w > 0 && p.h > 0);
    glass.draw(panes);
    return panes;
  }

  /** Measures cells at their resting place without drawing: the arriving page, just before it slides in. */
  function measureAtRest(cellEls) {
    if (destroyed || isSolid() || !wall) return;
    const base = canvas.getBoundingClientRect();
    for (const el of cellEls || []) if (el.dataset.glass !== 'off') paneOf(el, base, false);
  }

  function setLook(next) {
    const reblur = next.glass.blur !== look.glass.blur || next.glass.saturation !== look.glass.saturation;
    look = next;
    if (!glass) start();
    else {
      glass.setOptions(look.glass);
      if (reblur) measure();
    }
    applyMode();
    if (JSON.stringify(look.wallpaper) !== wallKey) return loadWallpaper();
    redraw(cells);
    return Promise.resolve();
  }

  // The GPU may drop the context (driver reset, hours on): solid panes meanwhile, then rebuild everything.
  const onLost = (e) => { e.preventDefault(); glass = null; applyMode(); };
  const onRestored = () => { start(); applyMode(); redraw(cells); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  start();
  applyMode();
  loadWallpaper();

  return {
    redraw,
    measure: measureAtRest,
    setLook,
    /** Loads the wallpaper again (an uploaded image changed under the same look). */
    reload: loadWallpaper,
    destroy() {
      destroyed = true;
      clearInterval(anim);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      // Browsers cap live contexts; give this one back now instead of at garbage collection.
      const lose = glass && glass.gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      glass = null;
      host.removeChild(canvas);
      host.classList.remove('solid');
      host.style.backgroundImage = '';
    },
  };
}

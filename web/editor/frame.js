// The tablet inside the editor: one page of real widgets over the real glass, fed by the sample bridge.
// It runs in an iframe sized like the tablet's screen, so vmin units and fitText match the device; the editor
// scales the iframe down and calls window.frame.
import { renderPage } from '../shared/render.js';
import { createGlassLayer } from '../shared/glass-layer.js';
import { sampleBridge } from './sample-bridge.js';

const mini = location.search.indexOf('mini') >= 0;
const sample = mini || location.search.indexOf('sample') >= 0; // sample data only, no network: thumbnails and the style gallery
if (mini) document.documentElement.classList.add('mini');

const pageEl = document.querySelector('.page');
const dots = document.getElementById('dots');
let unmount = null;
let glass = null;
let lookKey = '';
let queued = false;

const makeCtx = (w) => ({ settings: w.settings, fetch: (url, opts) => fetch(url, opts), bridge: sampleBridge, active: () => true, mini: sample });

function loadWallpaperImage() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/wallpaper?v=' + Date.now(); // a new upload keeps the URL: skip the image cache
  });
}

/** One glass draw per frame at most (a drag moves a cell on every pointer move). */
function redraw() {
  if (!glass || queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const cells = Array.from(pageEl.children);
    glass.redraw(dots.hidden ? cells : cells.concat([dots]));
  });
}

// The layer gets its own copy: the editor edits its look in place, and the layer compares old and new.
function mountGlass(look) {
  lookKey = JSON.stringify(look);
  glass = createGlassLayer(document.getElementById('glass-host'), { look: JSON.parse(lookKey), loadImage: loadWallpaperImage });
}

const place = (el, w) => {
  el.style.gridColumn = (w.x + 1) + ' / span ' + w.w;
  el.style.gridRow = (w.y + 1) + ' / span ' + w.h;
};

window.frame = {
  /** Shows a page. opts: {look, count, index} for the stage; nothing for a gallery miniature. */
  render(page, opts) {
    const o = opts || {};
    if (unmount) unmount();
    unmount = renderPage(pageEl, page, makeCtx);
    dots.hidden = !(o.count > 1);
    dots.innerHTML = '';
    for (let i = 0; i < (o.count || 0); i++) dots.appendChild(document.createElement('i')).className = i === o.index ? 'on' : '';
    if (!mini && o.look) {
      if (!glass) mountGlass(o.look);
      else window.frame.setLook(o.look);
    }
    redraw();
  },
  /** Applies a look (wallpaper, glass, solid) when it differs from the one shown. */
  setLook(look) {
    const key = JSON.stringify(look);
    if (!glass || key === lookKey) return;
    lookKey = key;
    glass.setLook(JSON.parse(key));
  },
  /** Loads the uploaded image again (same look, new file). */
  reloadWallpaper() {
    if (glass) glass.reload();
  },
  /** Moves or resizes one cell without mounting its widget again. */
  place(id, w) {
    const cell = pageEl.querySelector('.cell[data-widget-id="' + CSS.escape(id) + '"]');
    if (cell) { place(cell, w); redraw(); }
  },
  /** The first cell's box in frame pixels (a miniature is cropped to it). */
  cellRect() {
    const cell = pageEl.querySelector('.cell');
    return cell ? cell.getBoundingClientRect() : null;
  },
  destroy() {
    if (unmount) unmount();
    unmount = null;
    if (glass) glass.destroy();
    glass = null;
  },
};

window.addEventListener('resize', redraw);
pageEl.addEventListener('glasschange', redraw);

// The stage: the tablet in a device frame, drawn by frame.html (real widgets, real glass, sample data),
// with the move/resize overlay on top and grid guides while dragging. Snaps to the panel's 12 x 8 grid.
import { GRID } from '../panel/layout.js';
import { moveWidget, resizeWidget } from './model.js';

// The panel page's geometry in vmin (web/panel/panel.css): gap, side and top padding, bottom padding.
const GAP = 2;
const PAD = 2;
const PAD_BOTTOM = 5.2;

function place(el, w) {
  el.style.gridColumn = (w.x + 1) + ' / span ' + w.w;
  el.style.gridRow = (w.y + 1) + ' / span ' + w.h;
}

export function createStage(ed, wrap) {
  const { state } = ed;
  const device = document.createElement('div');
  device.className = 'device';
  const screen = document.createElement('div');
  screen.className = 'screen';
  const iframe = document.createElement('iframe');
  iframe.className = 'frame';
  iframe.title = 'Tablet preview';
  iframe.tabIndex = -1;
  iframe.src = 'frame.html';
  const guides = document.createElement('div');
  guides.className = 'grid guides';
  for (let i = 0; i < GRID.cols * GRID.rows; i++) guides.appendChild(document.createElement('i'));
  const overlay = document.createElement('div');
  overlay.className = 'grid overlay';
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) ed.select(null); });
  screen.append(iframe, guides, overlay);
  device.appendChild(screen);
  wrap.appendChild(device);

  let frame = null;
  let renderedKey = '';
  let dragging = false;

  // The iframe keeps the tablet's own viewport (so vmin and px match it) and is scaled to fit.
  function fit() {
    const dw = state.device.width, dh = state.device.height;
    const bezel = 20;
    const w = Math.max(100, Math.min(wrap.clientWidth - bezel, (wrap.clientHeight - bezel) * dw / dh));
    const k = w / dw;
    screen.style.width = w + 'px';
    screen.style.height = (dh * k) + 'px';
    screen.style.setProperty('--vm', (Math.min(dw, dh) * k / 100) + 'px');
    iframe.style.width = dw + 'px';
    iframe.style.height = dh + 'px';
    iframe.style.transform = 'scale(' + k + ')';
  }
  fit();
  window.addEventListener('resize', fit);

  iframe.addEventListener('load', () => { frame = iframe.contentWindow.frame; renderedKey = ''; draw(); });

  // Widgets mount again only when the page changes; a look change (Glass sliders) only redraws the glass.
  // The page's duration is left out: a Shown-for edit does not remount the widgets.
  const pageKey = () => JSON.stringify([ed.currentPage().widgets, state.layout.pages.length, state.page]);

  function draw() {
    drawFrame();
    drawOverlay();
  }

  /** The tablet only: a field edit changes no geometry or name, and a drag may hold capture on an overlay box. */
  function drawFrame() {
    if (frame) {
      const key = pageKey();
      // The page's own wallpaper, when it has one, as the tablet shows it.
      const base = state.layout.settings.look, own = ed.currentPage().wallpaper;
      const look = own ? Object.assign({}, base, { wallpaper: own }) : base;
      if (key !== renderedKey) frame.render(ed.currentPage(), { look, count: state.layout.pages.length, index: state.page });
      else frame.setLook(look);
      renderedKey = key;
    }
  }

  function drawOverlay() {
    overlay.textContent = '';
    for (const w of ed.currentPage().widgets) {
      const box = document.createElement('div');
      box.className = 'hit' + (w.id === state.selected ? ' selected' : '');
      box.dataset.id = w.id;
      box.tabIndex = 0;
      const name = ed.manifestOf(w.type).name;
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', name);
      place(box, w);
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = name;
      const grip = document.createElement('div');
      grip.className = 'grip';
      grip.title = 'Drag to resize';
      box.append(tag, grip);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ed.select(w.id); } });
      overlay.appendChild(box);
      wireDrag(box, w.id, false);
      wireDrag(grip, w.id, true);
    }
  }

  /** Changes the selection without rebuilding the boxes (a drag may hold pointer capture on one). */
  function markSelected() {
    for (const box of overlay.querySelectorAll('.hit')) box.classList.toggle('selected', box.dataset.id === state.selected);
  }

  /** Drag a box to move it, or its grip to resize it; one undo step per drag. */
  function wireDrag(el, id, resizing) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      ed.select(id);
      el.setPointerCapture(e.pointerId);
      dragging = true;
      const r = screen.getBoundingClientRect();
      const vm = Math.min(r.width, r.height) / 100;
      const trackX = (r.width - 2 * PAD * vm + GAP * vm) / GRID.cols;
      const trackY = (r.height - (PAD + PAD_BOTTOM) * vm + GAP * vm) / GRID.rows;
      const page = ed.currentPage();
      const start = page.widgets.find((w) => w.id === id);
      let last = start;
      let changed = false;
      const x0 = e.clientX, y0 = e.clientY;
      const onMove = (ev) => {
        const dx = (ev.clientX - x0) / trackX, dy = (ev.clientY - y0) / trackY;
        const next = resizing ? resizeWidget(start, start.w + dx, start.h + dy) : moveWidget(start, start.x + dx, start.y + dy);
        if (next.x === last.x && next.y === last.y && next.w === last.w && next.h === last.h) return;
        if (!changed) { ed.beginChange(); changed = true; screen.classList.add('dragging'); }
        last = next;
        page.widgets = page.widgets.map((w) => (w.id === id ? next : w));
        const box = overlay.querySelector('.hit[data-id="' + CSS.escape(id) + '"]');
        if (box) place(box, next);
        if (frame) frame.place(id, next);
      };
      // A drag ends on release, and also when the pointer is lost (window switch, cancelled touch).
      const ends = ['pointerup', 'pointercancel', 'lostpointercapture'];
      const onUp = () => {
        el.removeEventListener('pointermove', onMove);
        for (const t of ends) el.removeEventListener(t, onUp);
        screen.classList.remove('dragging');
        dragging = false;
        if (!changed) return;
        renderedKey = pageKey(); // the frame already shows the new place: no remount
        ed.refresh();
      };
      el.addEventListener('pointermove', onMove);
      for (const t of ends) el.addEventListener(t, onUp);
    });
  }

  const reloadWallpaper = () => { if (frame) frame.reloadWallpaper(); };

  return { draw, drawFrame, drawOverlay, markSelected, reloadWallpaper, dragging: () => dragging };
}

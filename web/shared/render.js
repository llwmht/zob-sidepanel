// Renders a page of widgets into a grid element. Shared by the panel and the editor's preview.
import { isValidWidgetType } from '../panel/widget-type.js';

export function cellError(cell, text) {
  cell.textContent = '';
  const div = document.createElement('div');
  div.className = 'cell-error';
  div.textContent = text;
  cell.appendChild(div);
}

const manifests = {};
const noGlass = {}; // types whose manifest says "glass": false, once known

/** A type's manifest, fetched once; a failed fetch is tried again next time. */
function manifest(type) {
  if (!manifests[type]) {
    manifests[type] = fetch(new URL('../widgets/' + type + '/manifest.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((m) => { if (m.glass === false) noGlass[type] = true; return m; });
    manifests[type].catch(() => { delete manifests[type]; });
  }
  return manifests[type];
}

/** Loads the manifests of `types` so their cells are marked before the first glass draw. Never rejects. */
export function loadManifests(types) {
  return Promise.all(types.filter(isValidWidgetType).map((t) => manifest(t).catch(() => null)));
}

/**
 * Cells of a widget whose manifest says "glass": false get data-glass="off" and no pane: at once when the
 * manifest is known, else when it arrives (the mount never waits for it).
 */
function markGlass(cell, type) {
  if (noGlass[type]) { cell.dataset.glass = 'off'; return; }
  manifest(type).then(() => {
    if (!noGlass[type]) return;
    cell.dataset.glass = 'off';
    cell.dispatchEvent(new Event('glasschange', { bubbles: true }));
  }, () => { /* no manifest: the widget keeps its pane */ });
}

/** Mounts one widget; resolves to its unmount function. A failure only affects this cell. */
export async function mountWidget(cell, widget, ctx) {
  if (!isValidWidgetType(widget.type)) {
    cellError(cell, 'Unknown widget type: ' + widget.type);
    return () => {};
  }
  markGlass(cell, widget.type);
  try {
    const mod = await import('../widgets/' + widget.type + '/widget.js');
    const unmount = await mod.mount(cell, ctx);
    return typeof unmount === 'function' ? unmount : () => {};
  } catch (e) {
    cellError(cell, 'Widget ' + widget.type + ' failed: ' + (e && e.message ? e.message : e));
    return () => {};
  }
}

/** Fills `pageEl` with one cell per widget. Returns a function that unmounts every widget and empties it. */
export function renderPage(pageEl, page, makeCtx) {
  const mounted = page.widgets.map((w) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.widgetId = w.id;
    cell.style.gridColumn = (w.x + 1) + ' / span ' + w.w;
    cell.style.gridRow = (w.y + 1) + ' / span ' + w.h;
    pageEl.appendChild(cell);
    return mountWidget(cell, w, makeCtx(w));
  });
  return () => {
    for (const p of mounted) p.then((unmount) => { try { unmount(); } catch (e) { /* a widget's cleanup must not stop the others */ } });
    pageEl.textContent = '';
  };
}

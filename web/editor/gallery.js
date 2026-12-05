// Add Widget: a sheet with one card per widget type, each with a live miniature (the widget at its default
// size, drawn by frame.html with the sample bridge, cropped to its cell and scaled), its name and description.
// The miniatures are unmounted and their frames removed when the sheet closes.
// Add Page: the same sheet with Blank page and the page templates, each a miniature of the whole page.

import { icon } from '../shared/icons.js';
import { TEMPLATES } from './templates.js';

// Settings a miniature needs to show something real (the weather widget has no place by default).
const SAMPLE_SETTINGS = { weather: { label: 'Paris', latitude: 48.85, longitude: 2.35 } };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A hidden frame.html?mini sized to the tablet in `pv`; `fit(frame)` renders and places it once loaded. Returns its unmount. */
function miniFrame(ed, pv, fit) {
  const { width, height } = ed.state.device;
  const iframe = el('iframe', 'mini');
  iframe.tabIndex = -1;
  iframe.title = '';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.width = width + 'px';
  iframe.style.height = height + 'px';
  iframe.src = 'frame.html?mini';
  iframe.addEventListener('load', () => {
    const frame = iframe.contentWindow && iframe.contentWindow.frame;
    if (!frame) return; // frame.js failed to load: the card stays without a miniature
    const t = fit(frame, width, height);
    if (!t) return;
    iframe.style.transform = t;
    iframe.classList.add('ready');
  });
  pv.appendChild(iframe);
  return () => { try { iframe.contentWindow.frame.destroy(); } catch (e) { /* not loaded yet */ } iframe.remove(); };
}

/** Mounts a miniature of a `type` widget, `w` × `h` cells with `settings`, in `pv` once its frame has loaded. Returns its unmount. */
export function miniature(ed, pv, type, w, h, settings) {
  return miniFrame(ed, pv, (frame) => {
    frame.render({ widgets: [{ id: 'mini', type, x: 0, y: 0, w, h, settings }] });
    const r = frame.cellRect();
    if (!r) return null;
    // Fit the cell inside the preview box, centred.
    const k = Math.min(pv.clientWidth / r.width, pv.clientHeight / r.height) * 0.9;
    const x = (pv.clientWidth - r.width * k) / 2 - r.left * k;
    const y = (pv.clientHeight - r.height * k) / 2 - r.top * k;
    return 'translate(' + x + 'px, ' + y + 'px) scale(' + k + ')';
  });
}

/** Mounts a miniature of a whole page (its `widgets`), the tablet's screen scaled to fit `pv`. Returns its unmount. */
export function pageMiniature(ed, pv, widgets) {
  return miniFrame(ed, pv, (frame, width, height) => {
    frame.render({ widgets });
    const k = Math.min(pv.clientWidth / width, pv.clientHeight / height);
    return 'translate(' + (pv.clientWidth - width * k) / 2 + 'px, ' + (pv.clientHeight - height * k) / 2 + 'px) scale(' + k + ')';
  });
}

/** A contributed widget's credit from its manifest's `author` ("Name" or {name, url}): "by Name", or "" without one. */
export function authorOf(manifest) {
  const a = manifest && manifest.author;
  const name = typeof a === 'string' ? a : a && typeof a === 'object' && typeof a.name === 'string' ? a.name : '';
  const n = name.trim().slice(0, 60);
  return n ? 'by ' + n : '';
}

/** A card: preview box, name, description. */
function card(name, description, onClick) {
  const c = el('button', 'card');
  c.type = 'button';
  const pv = el('div', 'pv');
  c.append(pv, el('div', 'n', name), el('div', 'd', description || ''));
  c.addEventListener('click', onClick);
  return { card: c, pv };
}

/**
 * A modal sheet titled `titleText` (one at a time): Cancel, Escape and the scrim close it, Tab stays inside,
 * focus goes back to the opener. `fill(gallery, close, unmounts)` adds the cards once the sheet is shown.
 */
function openSheet(titleText, cls, fill) {
  if (document.querySelector('.sheet')) return;
  const opener = document.activeElement;
  const scrim = el('div', 'scrim');
  const sheet = el('div', 'sheet mat');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'sheet-title');
  const header = el('header');
  const title = el('h2', '', titleText);
  title.id = 'sheet-title';
  const cancel = el('button', 'tb', 'Cancel');
  cancel.type = 'button';
  header.append(title, cancel);
  const gallery = el('div', 'gallery' + (cls ? ' ' + cls : ''));
  sheet.append(header, gallery);
  document.body.append(scrim, sheet);

  const unmounts = [];
  const close = () => {
    for (const u of unmounts) u();
    scrim.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey, true);
    if (opener && opener.focus) opener.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    // Keep Tab inside the sheet.
    if (e.key === 'Tab') {
      const items = sheet.querySelectorAll('button');
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  scrim.addEventListener('click', close);
  cancel.addEventListener('click', close);

  fill(gallery, close, unmounts);
  const firstCard = gallery.querySelector('.card');
  if (firstCard) firstCard.focus();
}

export function openGallery(ed) {
  openSheet('Add Widget', '', (gallery, close, unmounts) => {
    for (const entry of ed.state.catalog) {
      const m = entry.manifest;
      const { card: c, pv } = card(m.name, m.description, () => { close(); ed.addWidget(entry.type); });
      const by = authorOf(m);
      if (by) c.appendChild(el('div', 'by', by));
      gallery.appendChild(c);
      const size = m.defaultSize || { w: 4, h: 2 };
      unmounts.push(miniature(ed, pv, entry.type, size.w, size.h, Object.assign(ed.defaultSettings(m), SAMPLE_SETTINGS[entry.type])));
    }
  });
}

/** Add Page: Blank page, then one card per template with a miniature of the whole page. `onPick(template | null)`. */
export function openPageSheet(ed, onPick) {
  openSheet('Add Page', 'pages', (gallery, close, unmounts) => {
    const blank = card('Blank page', 'Start from an empty page', () => { close(); onPick(null); });
    blank.pv.classList.add('blank');
    blank.pv.innerHTML = icon('plus');
    gallery.appendChild(blank.card);
    for (const t of TEMPLATES) {
      const { card: c, pv } = card(t.name, t.description, () => { close(); onPick(t); });
      gallery.appendChild(c);
      unmounts.push(pageMiniature(ed, pv, t.widgets));
    }
  });
}

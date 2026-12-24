// Browser editor: edits the layout of pages and widgets, previews it on the tablet and saves it.
// This file holds the state, the API calls, the sidebar, the toolbar and the keyboard; the stage, the
// inspector and the widget gallery live in their own modules and get the `ed` object below.
import { parseLayout } from '../panel/layout.js';
import { makeWallpaper } from '../shared/wallpapers.js';
import { icon } from '../shared/icons.js';
import { addWidget, removeWidget, duplicateWidget, moveWidgetToPage, addPage, addPageFrom, createHistory } from './model.js';
import { createStage } from './stage.js';
import { drawInspector } from './inspector.js';
import { openGallery, openPageSheet } from './gallery.js';

const $ = (id) => document.getElementById(id);

const state = {
  layout: null, page: 0, selected: null,
  panel: 'page', // page | widget | wallpaper | glass | display | spotify
  catalog: [], device: { width: 1920, height: 1200 },
  savedJson: '', previewing: false, connected: false, message: null,
  wallVersion: 0, // bumped after an upload so the same /wallpaper URL loads again
};
const history = createHistory();
let stage = null;
let framePending = false;

async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (method !== 'GET') opts.headers['X-Sidepanel'] = '1';
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = body; }
  let res;
  try {
    res = await fetch(path, opts);
  } catch (e) {
    state.connected = false;
    drawToolbar();
    throw new Error('Cannot reach the tablet');
  }
  state.connected = true;
  if (res.status === 401) { location.href = 'pair.html'; throw new Error('Not paired'); }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'HTTP ' + res.status);
  }
  return res.status === 204 ? null : res.json();
}

const currentPage = () => state.layout.pages[state.page];
const manifestOf = (type) => (state.catalog.find((c) => c.type === type) || {}).manifest || { name: type, settings: {} };

/** A setting's starting value from its manifest; empty defaults are left out, as before. */
function defaultSettings(manifest) {
  const out = {};
  for (const [key, spec] of Object.entries(manifest.settings || {})) {
    if (spec.default !== undefined && spec.default !== null && spec.default !== '') out[key] = spec.default;
  }
  return out;
}

// Sliders and switches keep no text of their own: Ctrl+Z still acts on the layout there.
const typing = (el) => !!el && ((/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !/^(range|checkbox)$/.test(el.type)) || el.isContentEditable);

/** Blurs the field being edited so its change event commits before the inspector is rebuilt. */
function commitField() {
  if (typing(document.activeElement)) document.activeElement.blur();
}

function status(text, bad) {
  state.message = text ? { text, bad: !!bad } : null;
  drawToolbar();
}

/* ---------- drawing ---------- */

let backdropKey = '';
function drawBackdrop() {
  const wp = currentPage().wallpaper || state.layout.settings.look.wallpaper;
  const key = JSON.stringify(wp);
  if (key === backdropKey) return;
  backdropKey = key;
  const url = makeWallpaper(wp.name, 640, 400, wp.seed, document).toDataURL('image/jpeg', 0.8);
  // An uploaded image covers the generated one; when there is none (404) the generated one shows.
  $('backdrop').style.backgroundImage = (wp.kind === 'image' ? 'url("/wallpaper?v=' + state.wallVersion + '"), ' : '') + 'url("' + url + '")';
}

function item(iconName, text, meta, on, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'item' + (on ? ' on' : '');
  b.innerHTML = icon(iconName);
  b.appendChild(document.createTextNode(text));
  if (meta) {
    const m = document.createElement('span');
    m.className = 'meta';
    m.textContent = meta;
    b.appendChild(m);
  }
  if (on) b.setAttribute('aria-current', 'true');
  b.addEventListener('click', onClick);
  return b;
}

const TABLET = [['wallpaper', 'image', 'Wallpaper'], ['glass', 'glass', 'Glass'], ['display', 'moon', 'Rotation & Night'], ['spotify', 'headphones', 'Spotify']];

function drawSidebar() {
  const pages = $('pages');
  pages.textContent = '';
  const onPage = state.panel === 'page' || state.panel === 'widget';
  state.layout.pages.forEach((p, i) => {
    pages.appendChild(item('pages', p.id, String(p.widgets.length), onPage && i === state.page, () => {
      state.page = i;
      state.selected = null;
      state.panel = 'page';
      refresh();
    }));
  });
  const add = item('plus', 'Add Page', '', false, () => openPageSheet(ed, (tpl) => {
    ed.change(() => {
      if (tpl) {
        // Settings the template leaves out start from the manifest, as for a widget added from the gallery.
        for (const w of addPageFrom(state.layout, tpl).widgets) w.settings = Object.assign(defaultSettings(manifestOf(w.type)), w.settings);
      } else addPage(state.layout);
      state.page = state.layout.pages.length - 1;
      state.selected = null;
      state.panel = 'page';
    });
    // The sidebar was drawn again: keep the keyboard on the new page.
    const items = document.querySelectorAll('#pages .item');
    if (items[state.page]) items[state.page].focus();
  }));
  add.classList.add('add');
  pages.appendChild(add);

  const tablet = $('tablet-items');
  tablet.textContent = '';
  for (const [panel, ic, text] of TABLET) {
    tablet.appendChild(item(ic, text, '', state.panel === panel, () => { state.panel = panel; state.selected = null; refresh(); }));
  }
}

function drawToolbar() {
  if (!state.layout) return;
  $('undo').disabled = !history.canUndo;
  $('discard').hidden = !state.previewing;
  const s = $('status');
  s.textContent = '';
  const dot = document.createElement('span');
  dot.className = 'dot ' + (state.connected ? 'on' : 'off');
  s.appendChild(dot);
  const dirty = JSON.stringify(state.layout) !== state.savedJson;
  const parts = [state.connected ? 'Tablet connected' : 'Not connected'];
  if (state.message) parts.push(state.message.text);
  else if (dirty) parts.push('Unsaved changes');
  s.appendChild(document.createTextNode(parts.join(' · ')));
  s.classList.toggle('bad', !!(state.message && state.message.bad));
}

function refresh() {
  commitField();
  if (state.page >= state.layout.pages.length) state.page = state.layout.pages.length - 1;
  if (state.selected && !currentPage().widgets.some((w) => w.id === state.selected)) {
    state.selected = null;
    if (state.panel === 'widget') state.panel = 'page';
  }
  drawBackdrop();
  drawSidebar();
  stage.draw();
  drawInspector(ed);
  drawToolbar();
}

/** A change that `fn` may refuse by returning nothing: then no undo step, and `refused` as the status. */
function attempt(fn, refused) {
  // Recorded only once it went through: a step pushed then dropped would cost a full history its oldest one.
  const before = JSON.stringify(state.layout);
  state.message = null;
  if (!fn()) { status(refused, true); return; }
  history.push(JSON.parse(before));
  refresh();
}

/* ---------- the object the other modules work through ---------- */

const ed = {
  state,
  currentPage,
  manifestOf,
  refresh,
  /** Records the layout for undo, applies `fn` and redraws. */
  change(fn) {
    history.push(state.layout);
    state.message = null;
    fn();
    refresh();
  },
  /**
   * A field's own edit: recorded for undo and shown on the stage, but the sidebar and inspector are not
   * rebuilt, so Tab moves on and a click that made the field commit (blur) still lands.
   */
  edit(fn, more) {
    if (!more) history.push(state.layout); // `more`: the same gesture goes on (a slider drag), one undo step
    state.message = null;
    fn();
    if (!more) { history.dropIfSame(state.layout); stage.drawFrame(); drawToolbar(); return; }
    // A slider fires on every pointer move; the glass redraws at most once per frame.
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => { framePending = false; stage.drawFrame(); drawToolbar(); });
  },
  /**
   * After an upload or removal of the image: the backdrop and the stage load /wallpaper again, then `message`.
   * The tablet reloads by itself but reads the saved layout (or the last preview), so a draft that differs, or
   * a preview already shown, goes to it as a preview, the same as Preview on Tablet.
   */
  async reloadWallpaper(message) {
    state.wallVersion++;
    backdropKey = '';
    drawBackdrop();
    stage.reloadWallpaper();
    if (state.previewing || JSON.stringify(state.layout) !== state.savedJson) {
      if (!(await send('PUT', '/api/preview'))) return;
      state.previewing = true;
    }
    status(message);
  },
  api,
  /** A gesture (a slider drag) ended: no undo step when it ended where it started. */
  endEdit() {
    history.dropIfSame(state.layout);
    drawToolbar();
  },
  /** Records the layout for undo before a change made in place (a drag); the caller redraws. */
  beginChange() {
    history.push(state.layout);
    state.message = null;
  },
  /** Selects a widget (or nothing) without rebuilding the stage. */
  select(id) {
    if (state.selected === id && (!id || state.panel === 'widget')) return;
    commitField();
    state.selected = id;
    if (id) state.panel = 'widget';
    else if (state.panel === 'widget') state.panel = 'page';
    stage.markSelected();
    drawSidebar();
    drawInspector(ed);
  },
  addWidget(type) {
    ed.change(() => {
      const m = manifestOf(type);
      const w = addWidget(currentPage(), type, m.defaultSize);
      w.settings = defaultSettings(m);
      state.selected = w.id;
      state.panel = 'widget';
    });
  },
  removeSelected() {
    const id = state.selected;
    if (!id) return;
    ed.change(() => { removeWidget(currentPage(), id); state.selected = null; state.panel = 'page'; });
  },
  duplicateSelected() {
    if (!state.selected) return;
    attempt(() => {
      const copy = duplicateWidget(currentPage(), state.selected);
      if (copy) state.selected = copy.id;
      return copy;
    }, 'No room on this page for a copy');
  },
  /** Moves the selected widget to page `to` and shows it there. */
  moveSelectedTo(to) {
    attempt(() => {
      const moved = moveWidgetToPage(state.layout, state.page, state.selected, to);
      if (moved) { state.page = to; state.selected = moved.id; }
      return moved;
    }, 'No room on that page');
  },
  defaultSettings,
  status,
};

/* ---------- actions ---------- */

function undo() {
  if (stage.dragging()) return; // the drag holds the page it started on
  const prev = history.undo();
  if (!prev) return;
  state.layout = prev;
  state.message = null;
  refresh();
}

function checked() {
  const parsed = parseLayout(JSON.stringify(state.layout));
  if (parsed.error) { status(parsed.error, true); return null; }
  return JSON.stringify(state.layout, null, 2);
}

async function send(method, path) {
  const body = method === 'DELETE' ? undefined : checked();
  if (body === null) return false;
  try {
    await api(method, path, body);
    return true;
  } catch (e) {
    status(e.message, true);
    return false;
  }
}

async function save() {
  const json = JSON.stringify(state.layout);
  if (!(await send('PUT', '/api/layout'))) return;
  state.savedJson = json;
  state.previewing = false; // saving replaces the draft on the tablet
  status('Saved');
}

async function preview() {
  if (await send('PUT', '/api/preview')) { state.previewing = true; status('Previewing, not saved'); }
}

async function discard() {
  if (await send('DELETE', '/api/preview')) { state.previewing = false; status('Preview discarded'); }
}


function wireControls() {
  $('add-widget').innerHTML = icon('plus') + 'Add Widget';
  $('undo').innerHTML = icon('undo');
  $('preview').innerHTML = icon('eye') + 'Preview on Tablet';
  $('add-widget').addEventListener('click', () => openGallery(ed));
  $('undo').addEventListener('click', undo);
  $('save').addEventListener('click', save);
  $('preview').addEventListener('click', preview);
  $('discard').addEventListener('click', discard);
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      commitField();
      save();
      return;
    }
    if (document.querySelector('.sheet')) return; // the gallery handles its own keys
    if (typing(e.target)) return; // fields keep their own undo and Delete
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    // Delete and Ctrl+D never act on a widget while any form control (a switch, a slider, a button) has focus,
    // nor during a drag: the redraw would take away the box that holds the pointer, and the drag would never end.
    if (!state.selected || stage.dragging() || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    if (e.key === 'Delete') { e.preventDefault(); ed.removeSelected(); }
    // preventDefault: Ctrl+D is the browser's bookmark shortcut.
    else if (mod && !e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); ed.duplicateSelected(); }
  });
  window.addEventListener('beforeunload', (e) => {
    if (JSON.stringify(state.layout) !== state.savedJson) { e.preventDefault(); e.returnValue = ''; }
  });
}

async function start() {
  const [stored, catalog, device] = await Promise.all([api('GET', '/api/layout'), api('GET', '/api/widgets'), api('GET', '/api/device')]);
  state.catalog = catalog;
  if (device && device.width > 0 && device.height > 0) state.device = device;
  let parsed = stored.layout ? parseLayout(stored.layout) : { layout: null, error: null };
  let note = null;
  if (!parsed.layout) {
    if (parsed.error) note = 'Stored layout ignored: ' + parsed.error;
    parsed = parseLayout(await (await fetch('../panel/default-layout.json')).text());
  }
  state.layout = parsed.layout;
  state.savedJson = JSON.stringify(state.layout);
  stage = createStage(ed, $('stagewrap'));
  wireControls();
  refresh();
  if (note) status(note, true);
}

start().catch((e) => {
  const s = $('status');
  s.textContent = 'Editor failed to start: ' + e.message;
  s.classList.add('bad');
});

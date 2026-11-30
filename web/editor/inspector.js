// The inspector: the selected widget's settings (from its manifest), the current page, or the tablet panel
// chosen in the sidebar, as inset grouped rows. Field edits go through ed.edit (undo, no rebuild of the
// inspector), structural actions through ed.change.
import { coerceSetting, movePage, removePage } from './model.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

let uid = 0;

/** One row: a label and its control, linked for screen readers. */
function row(label, control, unit) {
  const r = el('div', 'r');
  const id = 'f' + (++uid);
  const l = el('label', '', label);
  l.htmlFor = id;
  control.id = id;
  const right = el('span', 'ctl');
  right.appendChild(control);
  if (unit) right.appendChild(el('span', 'unit', unit));
  r.append(l, right);
  return r;
}

function box() {
  const b = el('div', 'box');
  for (let i = 0; i < arguments.length; i++) if (arguments[i]) b.appendChild(arguments[i]);
  return b;
}

function toggle(on, onChange) {
  const i = el('input', 'switch');
  i.type = 'checkbox';
  i.setAttribute('role', 'switch');
  i.checked = on;
  i.addEventListener('change', () => onChange(i.checked));
  return i;
}

function field(type, value, onChange, attrs) {
  const i = el('input');
  i.type = type;
  i.value = value === null || value === undefined ? '' : value;
  i.spellcheck = false;
  i.autocomplete = 'off';
  for (const k in attrs || {}) i.setAttribute(k, attrs[k]);
  i.addEventListener('change', () => onChange(i.value, i));
  return i;
}

function choice(options, value, onChange) {
  const s = el('select');
  for (const [v, text] of options) {
    const o = el('option', '', text);
    o.value = v;
    s.appendChild(o);
  }
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

function action(text, onClick, danger, disabled) {
  const b = el('button', 'r action' + (danger ? ' danger' : ''), text);
  b.type = 'button';
  b.disabled = !!disabled;
  b.addEventListener('click', onClick);
  return b;
}

function head(root, title, sub) {
  root.append(el('h2', '', title));
  if (sub) root.append(el('p', 'sub', sub));
}

const caption = (text) => el('p', 'cap', text);

function widgetPanel(ed, root) {
  const { state } = ed;
  const page = ed.currentPage();
  const w = page.widgets.find((x) => x.id === state.selected);
  const m = ed.manifestOf(w.type);
  head(root, m.name, page.id + ' page · ' + w.w + ' × ' + w.h + ' cells');
  const rows = Object.entries(m.settings || {}).map(([key, spec]) => {
    const cur = w.settings[key] === undefined ? spec.default : w.settings[key];
    const set = (raw) => ed.edit(() => {
      const target = ed.currentPage().widgets.find((x) => x.id === w.id);
      target.settings[key] = coerceSetting(spec, raw);
    });
    if (spec.type === 'boolean') return row(spec.label, toggle(cur === true, set));
    return row(spec.label, field(spec.type === 'number' ? 'number' : 'text', cur, set, spec.type === 'number' ? { step: 'any' } : null));
  });
  if (rows.length) root.appendChild(box.apply(null, rows));
  root.appendChild(box(action('Remove Widget', () => ed.removeSelected(), true)));
  root.appendChild(caption('Drag to move, drag the corner to resize, Delete removes'));
}

function pagePanel(ed, root) {
  const { state } = ed;
  const page = ed.currentPage();
  const n = state.layout.pages.length;
  head(root, 'Page ' + (state.page + 1), page.id + ' · ' + page.widgets.length + (page.widgets.length === 1 ? ' widget' : ' widgets'));
  root.appendChild(box(row('Shown for', field('number', page.duration, (v, input) => ed.edit(() => {
    ed.currentPage().duration = Math.max(5, Math.round(Number(v)) || 30);
    input.value = ed.currentPage().duration;
  }), { min: 5, step: 1 }), 's')));
  const move = (dir) => ed.change(() => { movePage(state.layout, state.page, dir); state.page += dir; });
  root.appendChild(box(
    action('Move Up', () => move(-1), false, state.page === 0),
    action('Move Down', () => move(1), false, state.page === n - 1)));
  root.appendChild(box(action('Remove Page', () => ed.change(() => { removePage(state.layout, state.page); }), true, n < 2)));
  root.appendChild(caption('Pages show on the tablet in this order. Click a widget to change its settings'));
}

function displayPanel(ed, root) {
  const { layout } = ed.state;
  const night = layout.settings.night;
  head(root, 'Rotation & Night', 'How the tablet moves between pages and sleeps');
  root.appendChild(box(
    row('Rotate pages', toggle(layout.rotation.enabled, (on) => ed.edit(() => { ed.state.layout.rotation.enabled = on; }))),
    row('Pause after a touch', field('number', layout.rotation.pauseAfterTouch, (v, input) => ed.edit(() => {
      ed.state.layout.rotation.pauseAfterTouch = Math.max(0, Number(v) || 0);
      input.value = ed.state.layout.rotation.pauseAfterTouch;
    }), { min: 0, step: 1 }), 's')));
  const setNight = (fn) => ed.edit(() => fn(ed.state.layout.settings.night));
  root.appendChild(el('div', 'boxlabel', 'Night'));
  root.appendChild(box(
    row('Night mode', toggle(night.enabled, (on) => setNight((n) => { n.enabled = on; }))),
    row('From', field('time', night.from, (v) => { if (v) setNight((n) => { n.from = v; }); })),
    row('To', field('time', night.to, (v) => { if (v) setNight((n) => { n.to = v; }); })),
    row('At night', choice([['dim', 'Dimmed clock'], ['off', 'Screen off']], night.mode, (v) => setNight((n) => { n.mode = v; }))),
    row('Burn-in guard', toggle(layout.settings.burnInGuard, (on) => ed.edit(() => { ed.state.layout.settings.burnInGuard = on; })))));
  root.appendChild(caption('Screen off needs permission on the tablet (Settings). Burn-in guard moves everything a few pixels every two minutes'));
}

function spotifyPanel(ed, root) {
  head(root, 'Spotify', 'Your own Spotify app, so the tablet can show and control playback');
  // Kept only when well formed (letters and digits), like the panel reads it.
  root.appendChild(box(row('Client ID', field('text', ed.state.layout.settings.spotify.clientId, (v, input) => {
    const id = v.trim();
    if (!/^[A-Za-z0-9]{1,64}$/.test(id) && id !== '') { input.value = ed.state.layout.settings.spotify.clientId; ed.status('A client ID has letters and digits only', true); return; }
    ed.edit(() => { ed.state.layout.settings.spotify.clientId = id; });
  }))));
  const cap = caption('Create an app on the ');
  const a = el('a', '', 'Spotify developer dashboard');
  a.href = 'https://developer.spotify.com/dashboard';
  a.target = '_blank';
  a.rel = 'noopener';
  cap.append(a, ' and register the redirect URI ', el('code', '', 'http://127.0.0.1:8770/spotify/callback'), '. Then connect from Settings on the tablet');
  root.appendChild(cap);
}

// Built in the next step (Task 7); listed now so the sidebar is complete.
function placeholder(title) {
  return (ed, root) => head(root, title, 'Set in the next step');
}

const PANELS = {
  widget: widgetPanel, page: pagePanel, display: displayPanel, spotify: spotifyPanel,
  wallpaper: placeholder('Wallpaper'), glass: placeholder('Glass'),
};

export function drawInspector(ed) {
  const root = document.getElementById('inspector');
  const focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
  root.textContent = '';
  uid = 0;
  const form = el('div', 'form');
  root.appendChild(form);
  const panel = ed.state.panel === 'widget' && !ed.state.selected ? 'page' : ed.state.panel;
  PANELS[panel](ed, form);
  // A redraw after a change keeps keyboard focus on the same control.
  if (focused) { const again = document.getElementById(focused); if (again) again.focus(); }
}

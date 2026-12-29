// The inspector: the selected widget's settings (from its manifest), the current page, or the tablet panel
// chosen in the sidebar, as inset grouped rows. Field edits go through ed.edit (undo, no rebuild of the
// inspector), structural actions through ed.change.
import { coerceSetting, duplicatePage, movePage, removePage } from './model.js';
import { GLASS_PRESETS, SLIDESHOW_MINUTES } from '../shared/look.js';
import { WALLPAPER_NAMES, makeWallpaper } from '../shared/wallpapers.js';
import { uploadWallpaper } from './wallpaper-upload.js';
import { pickerKey, stylePicker, destroyPicker } from './style-picker.js';
import { placeSearch, placeSettings } from './place-search.js';
import { symbolSearch } from './symbol-search.js';
import { citySearch } from './city-search.js';
import { feedList } from './feed-list.js';
import { whenPicker } from './when-picker.js';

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
  const target = () => ed.currentPage().widgets.find((x) => x.id === w.id);
  const style = (m.settings || {}).style;
  if (style && style.type === 'choice' && style.preview) {
    const settings = Object.assign(ed.defaultSettings(m), w.settings);
    const node = stylePicker(ed, w, pickerKey(w, settings), style, coerceSetting(style, settings.style),
      (v) => ed.edit(() => { target().settings.style = v; }));
    // A picker kept from the last draw stays where it is (a frame taken out of the page reloads): the heading moves above it.
    if (node.parentNode === root) root.prepend(...Array.from(root.children).filter((c) => c !== node));
    else root.appendChild(node);
  } else destroyPicker();
  const rows = Object.entries(m.settings || {}).filter(([, spec]) => !(spec.type === 'choice' && spec.preview)).map(([key, spec]) => {
    const cur = w.settings[key] === undefined ? spec.default : w.settings[key];
    const set = (raw) => ed.edit(() => { target().settings[key] = coerceSetting(spec, raw); });
    if (spec.type === 'choice') {
      // Saved with a redraw, so the style thumbnails pick up the new value; the select keeps keyboard focus.
      const s = choice(spec.options, coerceSetting(spec, cur), (v) => {
        ed.change(() => { target().settings[key] = coerceSetting(spec, v); });
        const again = document.getElementById(s.id);
        if (again) again.focus();
      });
      return row(spec.label, s);
    }
    if (spec.type === 'place') {
      // Writes the location settings it names in one undo step, and redraws so their rows show the new values.
      const f = spec.fields || {};
      const now = w.settings[f.label] || (Number.isFinite(w.settings[f.latitude]) ? w.settings[f.latitude] + ', ' + w.settings[f.longitude] : '');
      const s = placeSearch(now, (p) => ed.change(() => { Object.assign(target().settings, placeSettings(f, p)); }));
      const r = row(spec.label, s.node);
      s.input.id = s.node.id; // the label points at the text field, not its wrapper
      s.node.removeAttribute('id');
      return r;
    }
    if (spec.type === 'symbols' || spec.type === 'cities' || spec.type === 'feeds') {
      // Chips over the full width; each add or remove is one undo step, and the search field keeps focus.
      const onChange = (v) => {
        ed.change(() => { target().settings[key] = v; });
        const again = document.getElementById(r.id)?.querySelector('.symbols input');
        if (again && !again.disabled) again.focus();
      };
      const s = spec.type === 'symbols' ? symbolSearch(cur, onChange, ed.api) : spec.type === 'feeds' ? feedList(cur, onChange) : citySearch(cur, onChange);
      const r = row(spec.label, s.node);
      r.classList.add('stack');
      r.id = 'set-' + key; // stable across redraws, to put focus back in this control
      s.input.id = s.node.id; // the label points at the search field
      s.node.removeAttribute('id');
      return r;
    }
    if (spec.type === 'when') {
      // Its own fields switch in place, so a field edit (ed.edit) is enough: no redraw.
      const s = whenPicker(cur, (v) => ed.edit(() => { target().settings[key] = v; }));
      const r = row(spec.label, s.node);
      r.classList.add('stack');
      s.input.id = s.node.id;
      s.node.removeAttribute('id');
      return r;
    }
    if (spec.type === 'boolean') return row(spec.label, toggle(cur === true, set));
    const attrs = spec.type === 'number' ? { step: 'any' } : {};
    if (spec.placeholder) attrs.placeholder = spec.placeholder;
    return row(spec.label, field(spec.type === 'number' ? 'number' : 'text', cur, set, attrs), spec.unit);
  });
  if (rows.length) root.appendChild(box.apply(null, rows));
  // The other pages by index: two pages may share a name.
  const others = state.layout.pages.map((p, i) => [String(i), p.id]).filter((o, i) => i !== state.page);
  const moveTo = choice([['', 'Choose'], ...others], '', (v) => {
    if (v) ed.moveSelectedTo(Number(v));
    moveTo.value = ''; // still here when that page had no room
    // Moved: the panel was drawn again for the same widget, and the keyboard stays on this control.
    const again = document.getElementById(moveTo.id);
    if (again) again.focus();
  });
  root.appendChild(box(action('Duplicate', () => ed.duplicateSelected()), others.length ? row('Move to page', moveTo) : null));
  root.appendChild(box(action('Remove Widget', () => ed.removeSelected(), true)));
  root.appendChild(caption('Drag to move, drag the corner to resize, Ctrl+D duplicates, Delete removes'));
}

function pagePanel(ed, root) {
  const { state } = ed;
  const page = ed.currentPage();
  const n = state.layout.pages.length;
  head(root, 'Page ' + (state.page + 1), page.id + ' · ' + page.widgets.length + (page.widgets.length === 1 ? ' widget' : ' widgets'));
  // The name is the page's id: the panel only shows it, so any short text will do.
  root.appendChild(box(row('Name', field('text', page.id, (v, input) => {
    const name = v.trim().slice(0, 40);
    if (!name || name === ed.currentPage().id) { input.value = ed.currentPage().id; return; }
    ed.change(() => { ed.currentPage().id = name; });
  }, { maxlength: 40 }))));
  const show = page.show || {};
  const setShow = (fn) => ed.edit(() => fn(ed.currentPage().show));
  root.appendChild(box(
    row('Shown for', field('number', page.duration, (v, input) => ed.edit(() => {
      ed.currentPage().duration = Math.max(5, Math.round(Number(v)) || 30);
      input.value = ed.currentPage().duration;
    }), { min: 5, step: 1 }), 's'),
    // The rule rotation checks before it shows the page (panel/rotation.js ruleHolds); none: always.
    row('Show', choice([['', 'Always'], ['hours', 'At set hours'], ['pc', 'PC is on']], show.when || '',
      (v) => ed.change(() => {
        ed.currentPage().show = v === 'hours' ? { when: 'hours', from: '08:00', to: '18:00' } : v ? { when: v } : null;
      }))),
    show.when === 'hours' && row('From', field('time', show.from, (v) => { if (v) setShow((r) => { r.from = v; }); })),
    show.when === 'hours' && row('To', field('time', show.to, (v) => { if (v) setShow((r) => { r.to = v; }); }))));
  if (show.when) {
    root.appendChild(caption('Rotation skips this page ' +
      (show.when === 'hours' ? 'outside these hours' : 'while the selected computer does not answer') + '. A swipe still shows it'));
  }
  // The page's own wallpaper, shown while it is up instead of the tablet's (and the slideshow's).
  root.appendChild(box(row('Wallpaper', choice([['', 'Same as the tablet'], ...WALLPAPER_NAMES.map((n) => [n, title(n)])],
    page.wallpaper ? page.wallpaper.name : '', (v) => ed.change(() => {
      ed.currentPage().wallpaper = v ? { kind: 'generated', name: v, seed: 7 } : null;
    })))));
  const move = (dir) => ed.change(() => { movePage(state.layout, state.page, dir); state.page += dir; });
  root.appendChild(box(
    action('Move Up', () => move(-1), false, state.page === 0),
    action('Move Down', () => move(1), false, state.page === n - 1)));
  root.appendChild(box(action('Duplicate Page', () => ed.change(() => { duplicatePage(state.layout, state.page); state.page += 1; }))));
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
  root.appendChild(caption('Each person brings their own Spotify app: Spotify only opens its API to apps it has reviewed. It takes five minutes, once'));
  root.appendChild(spotifySteps(ed));
}

const REDIRECT_URI = 'http://127.0.0.1:8770/spotify/callback';

/** Copies text; the editor is plain HTTP on the LAN, where navigator.clipboard is missing, so a selection fallback. */
function copyText(text) {
  const bySelection = () => {
    const t = el('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* refused */ }
    t.remove();
    return ok;
  };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, bySelection);
  return Promise.resolve(bySelection());
}

/** The step-by-step guide to create a Spotify app and connect the tablet. */
function spotifySteps(ed) {
  const ol = el('ol', 'steps');
  const step = (...parts) => { const li = el('li'); li.append(...parts); ol.appendChild(li); return li; };
  const link = el('a', '', 'Spotify developer dashboard');
  link.href = 'https://developer.spotify.com/dashboard';
  link.target = '_blank';
  link.rel = 'noopener';
  step('Open the ', link, ' and sign in with your Spotify account (Premium, to control playback).');
  step('Click ', el('b', '', 'Create app'), '. Any name and description will do.');
  const uri = el('input', 'copyable');
  uri.type = 'text';
  uri.readOnly = true;
  uri.value = REDIRECT_URI;
  uri.setAttribute('aria-label', 'Redirect URI');
  uri.addEventListener('focus', () => uri.select());
  const copy = el('button', 'tb', 'Copy');
  copy.type = 'button';
  copy.addEventListener('click', () => copyText(REDIRECT_URI).then((ok) => {
    if (ok) ed.status('Redirect URI copied');
    else { uri.focus(); ed.status('Press Ctrl+C to copy it', true); }
  }));
  const line = el('span', 'copyline');
  line.append(uri, copy);
  step('Under ', el('b', '', 'Redirect URIs'), ', add this one exactly, then click Add:', line);
  step('Tick ', el('b', '', 'Web API'), ', accept the terms and click ', el('b', '', 'Save'), '.');
  step("Open the app's ", el('b', '', 'Settings'), ', copy its ', el('b', '', 'Client ID'), ', paste it above and click ', el('b', '', 'Save'), ' in the editor.');
  step('On the tablet: ', el('b', '', 'Settings'), ', ', el('b', '', 'Connect Spotify'), ', and sign in.');
  step('Someone else on the same app? Add their Spotify email under ', el('b', '', 'User Management'), ' in the dashboard (Spotify allows a few people per app).');
  return ol;
}

const look = (ed) => ed.state.layout.settings.look;
const title = (name) => name.charAt(0).toUpperCase() + name.slice(1);

function wallpaperPanel(ed, root) {
  const wp = look(ed).wallpaper;
  const image = wp.kind === 'image';
  head(root, 'Wallpaper', 'Shown behind every page. The glass takes its color from it');

  const show = look(ed).slideshow;
  const thumbs = el('div', 'thumbs');
  for (const name of WALLPAPER_NAMES) {
    // The current style shows its own seed; another style starts from its default one.
    const seed = name === wp.name ? wp.seed : 7;
    // With the slideshow on, a thumbnail adds its wallpaper to the slideshow or takes it out.
    const on = show.on ? show.names.includes(name) : !image && name === wp.name;
    const b = el('button', 'thumb' + (on ? ' on' : ''));
    b.type = 'button';
    b.id = 'wp-' + name;
    b.title = title(name);
    b.setAttribute('aria-label', title(name));
    b.setAttribute('aria-pressed', String(on));
    b.style.backgroundImage = 'url("' + makeWallpaper(name, 160, 100, seed, document).toDataURL('image/jpeg', 0.85) + '")';
    b.addEventListener('click', () => ed.change(() => {
      if (!show.on) { look(ed).wallpaper = { kind: 'generated', name, seed }; return; }
      const s = look(ed).slideshow, picked = s.names.includes(name) ? s.names.filter((n) => n !== name) : s.names.concat(name);
      s.names = WALLPAPER_NAMES.filter((n) => picked.includes(n));
    }));
    thumbs.appendChild(b);
  }

  const file = el('input');
  file.type = 'file';
  file.accept = 'image/*';
  file.hidden = true;
  file.addEventListener('change', () => {
    const f = file.files && file.files[0];
    file.value = ''; // the same file can be picked again
    if (!f) return;
    ed.status('Uploading image');
    uploadWallpaper(f, ed.state.device).then((res) => {
      if (res.paired === false) { location.href = 'pair.html'; return; }
      if (!res.ok) { ed.status(res.message, true); return; }
      // name and seed stay: Remove Image goes back to the last generated wallpaper.
      if (look(ed).wallpaper.kind !== 'image') ed.change(() => { look(ed).wallpaper.kind = 'image'; });
      ed.reloadWallpaper(res.message);
    });
  });
  const shuffle = action('Shuffle', () => ed.change(() => {
    let seed = wp.seed;
    while (seed === wp.seed) seed = 1 + Math.floor(Math.random() * 1e6);
    look(ed).wallpaper = { kind: 'generated', name: wp.name, seed };
  }), false, image);
  shuffle.id = 'wp-shuffle';
  const upload = action('Upload Image', () => file.click());
  upload.id = 'wp-upload';
  const remove = action('Remove Image', () => {
    ed.api('DELETE', '/wallpaper').then(() => {
      ed.change(() => { look(ed).wallpaper.kind = 'generated'; });
      ed.reloadWallpaper('Image removed, Undo does not bring it back');
    }, (e) => ed.status(e.message, true));
  }, true, !image);
  remove.id = 'wp-remove';
  root.appendChild(box(thumbs, shuffle, upload, remove));
  root.appendChild(file);
  root.appendChild(caption(image
    ? 'Your image is shown. Remove Image goes back to ' + title(wp.name)
    : 'Shuffle draws a new variant. Your own image is scaled to the screen and sent as a JPEG'));

  root.appendChild(box(row('Slideshow', toggle(show.on, (on) => ed.change(() => {
    const s = look(ed).slideshow;
    s.on = on;
    if (on && !s.names.length && wp.kind === 'generated') s.names = [wp.name];
  })))));
  if (show.on) {
    root.appendChild(box(
      row('Change every', choice(SLIDESHOW_MINUTES.map((m) => [String(m), m < 60 ? m + ' min' : m / 60 + ' h']), String(show.minutes),
        (v) => ed.change(() => { look(ed).slideshow.minutes = Number(v); }))),
      row('New variant each time', toggle(show.variants, (on) => ed.change(() => { look(ed).slideshow.variants = on; })))));
  }
  root.appendChild(caption(show.on
    ? 'Tap the wallpapers above to add them to the slideshow or take them out. A page with its own wallpaper keeps it'
    : 'Changes the wallpaper on its own, through the ones you pick'));

  root.appendChild(box(row('Reduce transparency', toggle(look(ed).solid, (on) => ed.edit(() => { look(ed).solid = on; })))));
  root.appendChild(caption('Solid widgets over a dimmed wallpaper, without glass'));
}

const two = (v) => v.toFixed(2);
const px = (v) => (Math.round(v * 10) / 10) + ' px';
const pct = (v) => Math.round(v * 100) + '%';
const SLIDERS = [
  ['Lens', [['refraction', 'Refraction', 0, 3, 0.05, two], ['edge', 'Edge width', 8, 80, 1, px],
    ['fringe', 'Color fringe', 0, 0.6, 0.01, two], ['highlight', 'Edge highlight', 0, 1, 0.01, two]]],
  ['Surface', [['blur', 'Blur', 0, 20, 0.1, px], ['saturation', 'Saturation', 0.8, 1.8, 0.05, two],
    ['dim', 'Dim behind text', 0, 0.7, 0.01, pct], ['shadow', 'Shadow', 0, 0.6, 0.01, pct]]],
];

function glassPanel(ed, root) {
  const glass = look(ed).glass;
  head(root, 'Glass', 'How the glass of every widget looks on the tablet. Changes show live');

  const presets = el('div', 'presets');
  presets.setAttribute('role', 'group');
  presets.setAttribute('aria-label', 'Presets');
  for (const name of Object.keys(GLASS_PRESETS)) {
    const b = el('button', name === glass.preset ? 'on' : '', title(name));
    b.type = 'button';
    b.id = 'preset-' + name;
    b.setAttribute('aria-pressed', String(name === glass.preset));
    b.addEventListener('click', () => ed.change(() => { Object.assign(look(ed).glass, GLASS_PRESETS[name], { preset: name }); }));
    presets.appendChild(b);
  }
  const custom = el('span', 'custom', 'Custom');
  custom.hidden = glass.preset !== 'custom';
  presets.appendChild(custom);
  root.appendChild(presets);

  const markCustom = () => {
    for (const b of presets.querySelectorAll('button')) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }
    custom.hidden = false;
  };
  for (const [group, sliders] of SLIDERS) {
    root.appendChild(el('div', 'boxlabel', group));
    root.appendChild(box.apply(null, sliders.map(([key, label, min, max, step, fmt]) => {
      const r = el('div', 'r slider');
      const top = el('div', 'top');
      const l = el('label', '', label);
      const val = el('span', 'val', fmt(glass[key]));
      const input = el('input');
      input.type = 'range';
      input.id = 'gl-' + key;
      l.htmlFor = input.id;
      input.min = min;
      input.max = max;
      input.step = step;
      input.value = glass[key];
      const paint = () => input.style.setProperty('--p', ((Number(input.value) - min) / (max - min) * 100) + '%');
      paint();
      // One undo step per drag (or per arrow key): recorded on the first input, ended by change.
      let going = false;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        ed.edit(() => { const g = look(ed).glass; g[key] = v; g.preset = 'custom'; }, going);
        going = true;
        val.textContent = fmt(v);
        paint();
        markCustom();
      });
      // change does not fire when a drag ends on its start value, so pointerup ends the gesture too.
      const end = () => { if (going) { going = false; ed.endEdit(); } };
      input.addEventListener('change', end);
      input.addEventListener('pointerup', end);
      top.append(l, val);
      r.append(top, input);
      return r;
    })));
  }
  root.appendChild(caption('More blur and dim make text easier to read from across the room. Less shows more of the wallpaper'));
}

const PANELS = {
  widget: widgetPanel, page: pagePanel, display: displayPanel, spotify: spotifyPanel,
  wallpaper: wallpaperPanel, glass: glassPanel,
};

export function drawInspector(ed) {
  const root = document.getElementById('inspector');
  const focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
  const panel = ed.state.panel === 'widget' && !ed.state.selected ? 'page' : ed.state.panel;
  if (panel !== 'widget') destroyPicker();
  // Everything is drawn again except a mounted style picker, which never leaves the page (its frames would reload).
  let form = root.querySelector('.form');
  const kept = form && form.querySelector(':scope > .picker');
  if (kept) for (const c of Array.from(form.children)) { if (c !== kept) c.remove(); }
  else {
    root.textContent = '';
    form = el('div', 'form');
    root.appendChild(form);
  }
  uid = 0;
  PANELS[panel](ed, form);
  // A redraw after a change keeps keyboard focus on the same control.
  if (focused) { const again = document.getElementById(focused); if (again) again.focus(); }
}

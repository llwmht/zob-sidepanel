// The style gallery, and the widget preview for contributors: one widget in each of its styles, drawn by the editor's frame.html (the tablet's
// renderer, with the sample bridge and the default look), cropped to the widget's cell. No tablet needed:
//   python -m http.server --directory web   then   http://localhost:8000/dev/preview.html?type=clock
// Without a type: every widget, each linking to its styles with `&sample` (sample data only, no network).
import { DEFAULT_LOOK } from '../shared/look.js';
import { WIDGET_TYPES, defaults } from './widget-list.js';

const q = new URLSearchParams(location.search);
const type = q.get('type') || '';
const sample = !type || q.has('sample');
const $ = (id) => document.getElementById(id);

/** Draws `widget` in `box`. Returns its removal. */
function draw(box, widget) {
  const iframe = document.createElement('iframe');
  iframe.style.width = '1920px';
  iframe.style.height = '1200px';
  iframe.src = '../editor/frame.html' + (sample ? '?sample' : '');
  iframe.tabIndex = -1;
  iframe.addEventListener('load', () => {
    const frame = iframe.contentWindow.frame;
    frame.render({ widgets: [widget] }, { look: DEFAULT_LOOK });
    const r = frame.cellRect();
    if (!r) return;
    const k = Math.min(box.clientWidth / r.width, box.clientHeight / r.height);
    const x = (box.clientWidth - r.width * k) / 2 - r.left * k;
    const y = (box.clientHeight - r.height * k) / 2 - r.top * k;
    iframe.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + k + ')';
    iframe.classList.add('ready');
  });
  box.appendChild(iframe);
  return () => { try { iframe.contentWindow.frame.destroy(); } catch (e) { /* not loaded yet */ } iframe.remove(); };
}

// Only the cards near the screen are drawn: each one is a whole tablet page, and a browser keeps about 16 WebGL views.
const jobs = new Map();
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const job = jobs.get(e.target);
    if (e.isIntersecting && !job.remove) job.remove = draw(e.target, job.widget);
    else if (!e.isIntersecting && job.remove) { job.remove(); job.remove = null; }
  }
}, { rootMargin: '200px' });

function card(label, widget, href) {
  const fig = document.createElement('figure');
  const box = document.createElement('div');
  box.className = 'box';
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  if (href) {
    const a = document.createElement('a');
    a.href = href;
    a.append(box, cap);
    fig.append(a);
  } else fig.append(box, cap);
  $('grid').appendChild(fig);
  jobs.set(box, { widget, remove: null });
  observer.observe(box);
}

async function manifestOf(name) {
  const res = await fetch('../widgets/' + name + '/manifest.json');
  if (!res.ok) throw new Error('No manifest at web/widgets/' + name + '/manifest.json');
  return res.json();
}

const stylesOf = (m) => (m.settings && m.settings.style && m.settings.style.options) || null;

async function gallery() {
  const all = await Promise.all(WIDGET_TYPES.map(manifestOf));
  const total = all.reduce((n, m) => n + (stylesOf(m) || [1]).length, 0);
  document.title = $('title').textContent = 'zob-sidepanel: every widget style';
  $('info').textContent = all.length + ' widgets, ' + total + ' styles, drawn live with sample data. Choose a widget to see its styles.';
  all.forEach((m, i) => {
    const size = m.defaultSize || { w: 4, h: 2 };
    const n = (stylesOf(m) || [1]).length;
    card(m.name + ' · ' + n + (n === 1 ? ' style' : ' styles'), { id: 'w', type: WIDGET_TYPES[i], x: 0, y: 0, w: size.w, h: size.h, settings: defaults(m) }, '?type=' + WIDGET_TYPES[i] + '&sample');
  });
}

async function start() {
  if (!type) return gallery();
  if (!/^[a-z0-9-]+$/.test(type)) throw new Error('Not a widget folder name');
  $('all').hidden = false;
  const m = await manifestOf(type);
  const size = m.defaultSize || { w: 4, h: 2 };
  const w = Number(q.get('w')) || size.w;
  const h = Number(q.get('h')) || size.h;
  $('title').textContent = m.name + ' (' + type + ')';
  $('info').textContent = (m.description || '') + ' · ' + w + ' × ' + h + ' cells · sample data';
  const base = defaults(m);
  const styles = stylesOf(m);
  if (!styles) { card('Default', { id: 'w', type, x: 0, y: 0, w, h, settings: base }); return; }
  for (const [value, label] of styles) card(label, { id: 'w', type, x: 0, y: 0, w, h, settings: Object.assign({}, base, { style: value }) });
}

start().catch((e) => { $('info').textContent = e.message; $('info').className = 'bad'; });

// Widget preview for contributors: one widget in each of its styles, drawn by the editor's frame.html (the tablet's
// renderer, with the sample bridge and the default look), cropped to the widget's cell. No tablet needed:
//   python -m http.server --directory web   then   http://localhost:8000/dev/preview.html?type=clock
import { DEFAULT_LOOK } from '../shared/look.js';

const q = new URLSearchParams(location.search);
const type = q.get('type') || '';
const $ = (id) => document.getElementById(id);

function defaults(manifest) {
  const out = {};
  for (const [key, spec] of Object.entries(manifest.settings || {})) {
    if (spec.default !== undefined && spec.default !== null && spec.default !== '') out[key] = spec.default;
  }
  return out;
}

function card(label, widget) {
  const fig = document.createElement('figure');
  const box = document.createElement('div');
  box.className = 'box';
  const iframe = document.createElement('iframe');
  iframe.style.width = '1920px';
  iframe.style.height = '1200px';
  iframe.src = '../editor/frame.html';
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
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  box.appendChild(iframe);
  fig.append(box, cap);
  $('grid').appendChild(fig);
}

async function start() {
  if (!/^[a-z0-9-]+$/.test(type)) return;
  const res = await fetch('../widgets/' + type + '/manifest.json');
  if (!res.ok) throw new Error('No manifest at web/widgets/' + type + '/manifest.json');
  const m = await res.json();
  const size = m.defaultSize || { w: 4, h: 2 };
  const w = Number(q.get('w')) || size.w;
  const h = Number(q.get('h')) || size.h;
  $('title').textContent = m.name + ' (' + type + ')';
  $('info').textContent = (m.description || '') + ' · ' + w + ' × ' + h + ' cells · sample data';
  const base = defaults(m);
  const styles = m.settings && m.settings.style && m.settings.style.options;
  if (!styles) { card('Default', { id: 'w', type, x: 0, y: 0, w, h, settings: base }); return; }
  for (const [value, label] of styles) card(label, { id: 'w', type, x: 0, y: 0, w, h, settings: Object.assign({}, base, { style: value }) });
}

start().catch((e) => { $('info').textContent = e.message; $('info').className = 'bad'; });

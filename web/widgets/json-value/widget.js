// One number from a public JSON API, in one of 3 styles. The app fetches it (`net.fetch`, docs/bridge.md);
// model.js reads it and asks at most every 5 minutes, only while the widget is on screen or about to be.
import { linePath, textW } from '../draw.js';
import { pollWhileActive } from '../pc-shared.js';
import { addressOf } from '../web-page/widget.js';
import { formatNumber, shortNumber, levelOf, load } from './model.js';

const CHECK_MS = 30000; // how often to look whether an answer is due (model.js decides)
const SAMPLE = [38, 41, 40, 46, 52, 49, 55, 61, 58, 64]; // miniatures ask no site
const COLOURS = { high: 'var(--orange)', low: 'var(--blue)', '': '#fff' };
const WORDS = { high: 'High', low: 'Low' };
let mounted = 0; // gives each widget its own gradient id

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const s = ctx.settings;
  const style = ['big', 'chart', 'line'].includes(s.style) ? s.style : 'big';
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const { kind, url, host } = addressOf(s.url);
  const label = text(s.label) || host || 'JSON value', unit = text(s.unit);
  const id = 'jv' + mounted++;
  const root = el('div', 'w jv');
  cell.appendChild(root);
  let data = ctx.mini ? { points: SAMPLE, error: '' }
    : { points: [], error: kind === 'none' ? 'Set an https address in the editor' : 'Loading…' };
  let dead = false;

  // The number and its unit, as large as fits `w` × `h` vmin.
  const number = (n, w, h) => {
    let num = formatNumber(n, s.decimals);
    if (textW(num, 2) > w) num = shortNumber(n);
    const unitSize = (size) => Math.max(2, size * 0.45);
    let size = h;
    while (size > 2 && textW(num, size) + (unit ? textW(' ' + unit, unitSize(size)) : 0) > w) size -= 0.2;
    size = Math.max(2, size);
    const row = el('div', 'jv-num'), big = el('span', 'w-big', num);
    big.style.fontSize = size.toFixed(2) + 'vmin';
    if (data.error) big.style.opacity = '.6'; // an old number: the last call failed
    row.append(big);
    if (unit) {
      const u = el('span', 'jv-ell w-muted', unit);
      u.style.fontSize = unitSize(size).toFixed(2) + 'vmin';
      row.append(u);
    }
    return row;
  };

  const draw = () => {
    if (dead) return;
    const px = Math.min(innerWidth, innerHeight) / 100, pad = 5.2; // the pane padding, both sides (tokens.css)
    const W = cell.clientWidth / px - pad, H = cell.clientHeight / px - pad;
    const line = style === 'line' || H < 9; // one cell high has room for one line only
    const head = el('div', 'w-title jv-head');
    head.append(el('span', 'jv-ell', label));
    root.classList.toggle('jv-line', line);
    if (!data.points.length) { root.replaceChildren(...(line ? [] : [head]), el('div', line ? 'w-muted jv-ell' : 'w-muted', data.error)); return; }

    const n = data.points[data.points.length - 1], level = levelOf(n, s.low, s.high);
    root.style.setProperty('--jv', COLOURS[level]);
    if (line && data.error && W >= 40) head.append(el('span', 'jv-ell jv-why', data.error)); // from 4 cells wide; dimmed only below
    else if (level && W >= 25) head.append(el('span', 'jv-word', WORDS[level]));
    if (line) { root.replaceChildren(head, number(n, W * 0.55, Math.min(H * 0.8, 6))); return; }
    const chart = style === 'chart' && H >= 14;
    const room = H - 3.6 - (data.error ? 3.4 : 0); // less the title and the error line
    const parts = [head, number(n, W, Math.min(chart ? room * 0.4 : room * 0.8, 24))];
    const box = el('div', 'jv-chart');
    if (chart) parts.push(box);
    if (data.error) parts.push(el('div', 'w-muted jv-ell', data.error));
    root.replaceChildren(...parts);
    if (chart && box.clientWidth && box.clientHeight) {
      const w = box.clientWidth, h = box.clientHeight;
      box.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${linePath(data.points, w, h, { color: COLOURS[level], area: 0.3, dot: 4, pad: 8, id }).svg}</svg>`;
    }
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); });
  ro.observe(cell);
  draw();
  const stop = ctx.mini || kind === 'none' ? () => {}
    : pollWhileActive(ctx, CHECK_MS, () => load(ctx.bridge, url, text(s.path)).then((d) => { data = d; draw(); }));
  return () => { dead = true; stop(); cancelAnimationFrame(frame); ro.disconnect(); };
}

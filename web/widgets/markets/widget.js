// Watchlist: price, daily change and a sparkline of the day per symbol. Quotes come from the app
// (`markets.quotes`, docs/bridge.md); the widget only refreshes while it is on screen.
import { fitText } from '../fit.js';
import { groupResults, parseSymbols, formatPrice, formatChange, sparklinePoints } from './format.js';

const REFRESH_MS = 60000;
const CHECK_MS = 5000;
const MAX_SYMBOLS = 20;
const SVG = 'http://www.w3.org/2000/svg';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const dirClass = (dir) => (dir === 'up' ? 'w-up' : dir === 'down' ? 'w-down' : 'w-muted');

function sparkline(series, dir) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 30');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'mk-spark ' + dirClass(dir));
  const line = document.createElementNS(SVG, 'polyline');
  line.setAttribute('points', sparklinePoints(series || [], 100, 30));
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.appendChild(line);
  return svg;
}

function row(q) {
  const r = el('div', 'mk-row');
  r.appendChild(el('div', 'mk-sym', q.symbol));
  const ch = formatChange(q.change, q.changePercent);
  r.appendChild(sparkline(q.series, ch.dir));
  const right = el('div', 'mk-right');
  right.appendChild(el('div', 'mk-price', formatPrice(q.price, q.currency)));
  right.appendChild(el('div', 'mk-change ' + dirClass(ch.dir), ch.text));
  r.appendChild(right);
  return r;
}

export function mount(cell, ctx) {
  const root = el('div', 'w mk');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.075, 2.2);
  const symbols = parseSymbols(ctx.settings.symbols);
  const title = () => el('div', 'w-title', 'Markets');
  const message = (text) => { root.textContent = ''; root.append(title(), el('div', 'w-muted', text)); };

  if (symbols.length === 0) { message('Add symbols in the editor'); return unfit; }
  if (symbols.length > MAX_SYMBOLS) { message('At most ' + MAX_SYMBOLS + ' symbols'); return unfit; }

  let fetchedAt = 0;
  let busy = false;
  const refresh = async () => {
    if (busy) return;
    busy = true;
    try {
      const rows = await ctx.bridge.call('markets.quotes', { symbols });
      const { rows: ok, failed } = groupResults(rows);
      root.textContent = '';
      root.appendChild(title());
      for (const q of ok) root.appendChild(row(q));
      if (failed.length) root.appendChild(el('div', 'mk-failed w-tertiary', 'No data for ' + failed.join(', ')));
      fetchedAt = Date.now();
    } catch (e) {
      const text = e && e.message === 'bridge unavailable' ? 'Markets show on the device' : 'Markets unavailable';
      if (!fetchedAt) message(text);
      // Retry in 30 s rather than a full minute.
      fetchedAt = Date.now() - REFRESH_MS + CHECK_MS * 6;
    } finally {
      busy = false;
    }
  };
  // One timer: refreshes when the data is a minute old, but only while the widget can be seen.
  const tick = () => { if (ctx.active() && Date.now() - fetchedAt >= REFRESH_MS) refresh(); };
  message('Loading…');
  tick();
  const timer = setInterval(tick, CHECK_MS);
  return () => { clearInterval(timer); unfit(); };
}

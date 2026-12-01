// Pure drawing helpers for the Markets styles: they return strings and numbers, never touch the DOM.
// The helpers every style shares live in ../draw.js and are re-exported here.
export { esc, smooth, linePath, fitGrid, cells, boxFor, textW } from '../draw.js';
import { textW } from '../draw.js';

// The symbol column: as wide as the longest symbol at fs, its font shrunk towards the 2vmin floor to fit
// `avail` (vmin). Symbols are short, so they get their room instead of an ellipsis.
export function symCol(quotes, avail, fs = 2.5) {
  const need = Math.max(1, ...quotes.map((q) => textW(q.symbol, 1)));
  const f = Math.max(2, Math.min(fs, avail / need));
  return { fs: +f.toFixed(2), w: +(need * f + 0.4).toFixed(2) };
}

export function withPrice(series, price) {
  const s = [...(series || [])];
  if (typeof price !== 'number') return s;
  if (!s.length) s.push(price);
  s.push(price);
  return s;
}

// Percent move of every point against the previous close (or the first point when there is none).
export function pctSeries(q) {
  const s = withPrice(q.series, q.price);
  const base = typeof q.previousClose === 'number' && q.previousClose !== 0 ? q.previousClose : s[0];
  return s.map((v) => (base ? (v - base) / base * 100 : 0));
}

export function dayRange(q) {
  const s = withPrice(q.series, q.price);
  const lo = Math.min(...s), hi = Math.max(...s);
  return { lo, hi, open: s[0], now: q.price, at: (x) => (hi === lo ? 50 : (x - lo) / (hi - lo) * 100) };
}

export const tint = (pct) => { const a = Math.abs(pct); return a < 1 ? .2 : a <= 2 ? .34 : .5; };

const LABELS = {
  '1d': ["Today's change", 'Today', 'Day range', ' today'],
  '5d': ['This week', 'This week', 'Week range', ''],
  '1mo': ['This month', 'This month', 'Month range', ''],
  '1y': ['This year', 'This year', 'Year range', ''],
};
export const periodLabel = (period, kind) => (LABELS[period] || LABELS['1d'])[['tiles', 'compare', 'range', 'suffix'].indexOf(kind)];

// Pure drawing helpers for the Markets styles: they return strings and numbers, never touch the DOM.
// The helpers every style shares live in ../draw.js and are re-exported here.
export { esc, smooth, linePath, fitGrid, cells, boxFor, textW } from '../draw.js';
import { textW, smooth } from '../draw.js';

// How a symbol reads: Yahoo's ids for newer coins carry a number (HYPE32196-USD), shown without it (HYPE-USD).
export const shortSym = (s) => String(s).replace(/^([A-Z]+)\d+-([A-Z]{3})$/, '$1-$2');

// The symbol column: as wide as the longest symbol at fs, its font shrunk towards the 2vmin floor to fit
// `avail` (vmin). Symbols are short, so they get their room instead of an ellipsis.
export function symCol(quotes, avail, fs = 2.5) {
  const need = Math.max(1, ...quotes.map((q) => textW(shortSym(q.symbol), 1)));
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

// Compare's rolling windows, per period: the bridge range, the window and Yahoo's interval in ms, the title.
const WINDOWS = {
  '1d': ['24h', 864e5, 9e5, 'Last 24 hours'],
  '5d': ['7d', 7 * 864e5, 36e5, 'Last 7 days'],
  '1mo': ['30d', 30 * 864e5, 864e5, 'Last 30 days'],
  '1y': ['365d', 365 * 864e5, 864e5, 'Last 12 months'],
};
export function windowOf(period) {
  const [range, ms, step, title] = WINDOWS[period] || WINDOWS['1d'];
  return { range, ms, step, title };
}

// A quote's points inside [t0, t1] (ms) as [time ms, % from the first of them]; empty when it has none there.
export function windowPct(q, t0, t1) {
  const s = q.series || [], t = q.times || [], out = [];
  let first;
  for (let i = 0; i < Math.min(s.length, t.length); i++) {
    const ms = t[i] * 1000;
    if (ms < t0 || ms > t1 || typeof s[i] !== 'number') continue;
    if (first === undefined) first = s[i];
    out.push([ms, first ? (s[i] - first) / first * 100 : 0]);
  }
  return out;
}

// [x, y] points split where consecutive times are more than `gap` apart (a closed market), each run smoothed;
// a run of one point is a dot. `pts[i]` belongs to `times[i]`.
/** Straight segments across the gaps gappedPath leaves: from the last point before each gap to the first after it. */
export function gapBridges(pts, times, gap) {
  let d = '';
  for (let i = 1; i < pts.length; i++) if (times[i] - times[i - 1] > gap) d += `M${pts[i - 1][0]},${pts[i - 1][1]}L${pts[i][0]},${pts[i][1]}`;
  return d;
}

export function gappedPath(pts, times, gap) {
  let d = '', run = [];
  const flush = () => { if (run.length) d += run.length > 1 ? smooth(run) : `M${run[0][0]},${run[0][1]}h0`; run = []; };
  pts.forEach((p, i) => { if (i && times[i] - times[i - 1] > gap) flush(); run.push(p); });
  flush();
  return d;
}

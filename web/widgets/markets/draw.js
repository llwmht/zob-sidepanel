// Pure drawing helpers for the Markets styles: they return strings and numbers, never touch the DOM.

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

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

// Catmull-Rom spline through the points, as an SVG path.
export function smooth(pts) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += `C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}

// o: color, area (opacity), base (dashed reference value), dot (radius), lo, hi, pad, width, id (gradient id).
export function linePath(vals, w, h, o = {}) {
  const pad = o.pad !== undefined ? o.pad : 4;
  const flat = vals.length < 2; // nothing to draw a curve through: a flat line at mid-height
  const lo = o.lo !== undefined ? o.lo : Math.min(...vals, o.base !== undefined ? o.base : Infinity);
  const hi = o.hi !== undefined ? o.hi : Math.max(...vals, o.base !== undefined ? o.base : -Infinity);
  const y = (v) => pad + (1 - (v - lo) / (hi - lo || 1)) * (h - pad * 2);
  const pts = flat ? [[pad, h / 2], [w - pad, h / 2]]
    : vals.map((v, i) => [pad + i * (w - pad * 2) / (vals.length - 1), y(v)]);
  const d = smooth(pts), id = o.id || 'g', col = o.color || '#fff', last = pts[pts.length - 1];
  let s = '';
  if (o.area) s += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity="${o.area}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${last[0]},${h}L${pts[0][0]},${h}Z" fill="url(#${id})"/>`;
  if (o.base !== undefined) s += `<path d="M0,${y(o.base)}H${w}" stroke="rgba(255,255,255,.35)" stroke-width="1.2" stroke-dasharray="2 4"/>`;
  s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${o.width || 2.4}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (o.dot) s += `<circle cx="${last[0]}" cy="${last[1]}" r="${o.dot + 3}" fill="${col}" opacity=".25"/><circle cx="${last[0]}" cy="${last[1]}" r="${o.dot}" fill="${col}"/>`;
  return { svg: s, pts };
}

// Picks how many of n items and which columns x rows keep each tile near `ratio` and above a minimum
// size. u is px per vmin; minW/minH are in vmin; the gap between tiles is u px.
export function fitGrid(n, w, H, u, ratio, minW, minH) {
  let best = null;
  for (let k = n; k >= 1; k--) for (let c = 1; c <= k; c++) {
    const r = Math.ceil(k / c); if (r * c !== k) continue;
    const tw = (w - (c - 1) * u) / c, th = (H - (r - 1) * u) / r;
    if (tw < minW * u || th < minH * u) continue;
    const score = -Math.abs(Math.log(tw / th / ratio)) + k * .25;
    if (!best || score > best.score) best = { n: k, c, r, score, th, tw };
  }
  if (!best) return { n: 1, c: 1, r: 1, tw: w, th: H };
  const { n: bn, c, r, tw, th } = best;
  return { n: bn, c, r, tw, th };
}

export const tint = (pct) => { const a = Math.abs(pct); return a < 1 ? .2 : a <= 2 ? .34 : .5; };

// Pixels to grid cells. 13.17 and 11.85 are one cell plus the panel's 2vmin gap, and 7.2 is the 2.6vmin pane
// padding plus that gap, in vmin on a 16:10 screen.
// shortcut: assumes a 16:10 screen; upgrade if a screen of another ratio shows wrong breakpoints.
export function cells({ w, h, u }) {
  return { gw: Math.max(1, Math.round((w / u + 7.2) / 13.17)), gh: Math.max(1, Math.round((h / u + 7.2) / 11.85)) };
}

export const boxFor = (gw, gh, u = 8) => ({ w: (gw * 13.17 - 7.2) * u, h: (gh * 11.85 - 7.2) * u, u });

const LABELS = {
  '1d': ["Today's change", 'Today', 'Day range', ' today'],
  '5d': ['This week', 'This week', 'Week range', ''],
  '1mo': ['This month', 'This month', 'Month range', ''],
  '1y': ['This year', 'This year', 'Year range', ''],
};
export const periodLabel = (period, kind) => (LABELS[period] || LABELS['1d'])[['tiles', 'compare', 'range', 'suffix'].indexOf(kind)];

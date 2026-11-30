// Pure formatting helpers for the markets widget (tested in tests/web/markets.test.js).

/** "aapl, SPY qqq" → ["AAPL", "SPY", "QQQ"]: split on commas and spaces, uppercased, duplicates dropped. */
export function parseSymbols(text) {
  const out = [];
  for (const s of String(text || '').split(/[\s,]+/)) {
    const u = s.trim().toUpperCase();
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

const num = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Two decimals below 10,000, none from 10,000 up ("$59,274"). */
export function formatPrice(price, currency) {
  const v = Math.abs(price) >= 10000 ? Math.round(price).toLocaleString('en-US') : num(price);
  if (currency === 'USD') return '$' + v;
  if (currency === 'EUR') return v + ' €';
  return v + (currency ? ' ' + currency : '');
}

/** Change and percent with a real minus sign; dir drives the colour. */
export function formatChange(change, pct) {
  if (typeof change !== 'number' || typeof pct !== 'number') return { text: '—', dir: 'flat' };
  const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v));
  return { text: sign(change) + ' (' + sign(pct) + '%)', dir: change > 0 ? 'up' : change < 0 ? 'down' : 'flat' };
}

/** SVG polyline points for a series in a w × h box; a flat series is a line at mid-height. */
export function sparklinePoints(series, w, h) {
  if (!series || series.length === 0) return '';
  if (series.length === 1) series = [series[0], series[0]];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const step = w / (series.length - 1);
  const r = (v) => Math.round(v * 100) / 100;
  return series.map((v, i) => r(i * step) + ',' + r(max === min ? h / 2 : h - ((v - min) / (max - min)) * h)).join(' ');
}

/** Splits quotes into rows to show and the symbols that returned an error. */
export function groupResults(results) {
  const rows = [];
  const failed = [];
  for (const q of results) (q.error ? failed : rows).push(q.error ? q.symbol : q);
  return { rows, failed };
}

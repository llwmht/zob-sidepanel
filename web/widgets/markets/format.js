// Pure formatting helpers for the markets widget (tested in tests/web/markets.test.js).

/** The most symbols one widget shows (the app refuses more). */
export const MAX_SYMBOLS = 20;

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

/** Splits quotes into rows to show and the symbols that returned an error. */
export function groupResults(results) {
  const rows = [];
  const failed = [];
  for (const q of results) (q.error ? failed : rows).push(q.error ? q.symbol : q);
  return { rows, failed };
}

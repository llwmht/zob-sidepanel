// Chips and a search for `symbols` settings (Markets): each saved symbol is a chip that shows its name and
// exchange once Yahoo knows it ("Not found" when it does not), and a search field adds more. Searches go
// through the app (`POST /api/symbols`), since Yahoo sends no CORS headers. The setting stays the same
// comma-separated string, so the widget reads it as before.
import { parseSymbols, MAX_SYMBOLS } from '../widgets/markets/format.js';
import { chipList, addItem } from './chip-list.js';

const CHECKS_IN_FLIGHT = 3;

export { MAX_SYMBOLS };

/** The widget's own parsing: split on commas and spaces, uppercased, duplicates dropped. */
export const splitSymbols = parseSymbols;

export const joinSymbols = (list) => list.join(', ');

/** `list` with `symbol` appended (uppercased), unchanged when empty, already there or `max` is reached. */
export const addSymbol = (list, symbol, max = MAX_SYMBOLS) => addItem(list, String(symbol ?? '').toUpperCase(), max);

export const removeSymbol = (list, symbol) => list.filter((s) => s !== symbol);

/** The result whose symbol is exactly `symbol` (any case), or null. */
export function exactMatch(results, symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  return results.find((r) => String(r.symbol).toUpperCase() === s) || null;
}

/** "LVMH · Paris" from a search result. */
export const describe = (r) => [r.name, r.exchange].filter(Boolean).join(' · ');

const SYMBOL = /^[A-Za-z0-9.\-^=]{1,20}$/; // the app's own rule (Markets.kt)
const RETRY_MS = 60000;

/** Typed text as a symbol the app accepts, upper-cased, or null. */
export function typedSymbol(q) {
  const s = String(q ?? '').trim();
  return SYMBOL.test(s) ? s.toUpperCase() : null;
}

// Symbols Yahoo confirmed this editor session (its result), and when the others were last tried, with whether
// Yahoo answered without them (Not found) or failed (left blank). Those are tried again after a minute.
const known = new Map();
const missed = new Map(); // symbol → {at, notFound}
const pending = new Map(); // symbol → waiting callbacks
const queue = [];
let inFlight = 0;

function search(api, q) {
  return api('POST', '/api/symbols', JSON.stringify({ q })).then((list) => (Array.isArray(list) ? list : []));
}

function pump(api) {
  while (inFlight < CHECKS_IN_FLIGHT && queue.length) {
    const s = queue.shift();
    inFlight++;
    search(api, s)
      .then((list) => {
        const r = exactMatch(list, s);
        if (r) { known.set(s, r); missed.delete(s); } else missed.set(s, { at: Date.now(), notFound: true });
      })
      .catch(() => { missed.set(s, { at: Date.now(), notFound: false }); })
      .finally(() => {
        inFlight--;
        const waiting = pending.get(s) || [];
        pending.delete(s);
        waiting.forEach((f) => f());
        pump(api);
      });
  }
}

/** Calls `done` once `symbol` has been checked (at once when known). One search per symbol at a time. */
function check(api, symbol, done) {
  const m = missed.get(symbol);
  if (known.has(symbol) || (m && Date.now() - m.at < RETRY_MS)) { done(); return; }
  if (!pending.has(symbol)) { pending.set(symbol, []); queue.push(symbol); }
  pending.get(symbol).push(done);
  pump(api);
}

/** The control (see chip-list.js); `onChange(newText)` gets the new comma-separated string, `api` is the editor's api(). */
export function symbolSearch(text, onChange, api) {
  return chipList({
    items: splitSymbols(text),
    onChange: (list) => onChange(joinSymbols(list)),
    label: (s) => {
      const r = known.get(s), m = missed.get(s);
      if (r) return { name: r.name, detail: r.exchange };
      return m && m.notFound && Date.now() - m.at < RETRY_MS ? null : undefined; // undefined: check it
    },
    lookup: (s, done) => check(api, s, done),
    // Every result is what Yahoo knows about that exact symbol, so a picked one needs no check.
    search: (q) => search(api, q.slice(0, 40)).then((list) => list.map((r) => {
      const value = String(r.symbol).toUpperCase();
      known.set(value, r);
      missed.delete(value);
      return { value, title: r.symbol, detail: [describe(r), r.type].filter(Boolean).join(' · ') };
    })),
    exact: (found, q) => found.find((f) => f.value === q.trim().toUpperCase()) || null,
    typed: typedSymbol, // a valid symbol Yahoo's search does not list is still added; its chip checks it
    max: MAX_SYMBOLS,
    key: (s) => s.toUpperCase(),
    placeholder: 'Add a symbol or company',
    fullNote: 'At most ' + MAX_SYMBOLS + ' symbols',
    noneNote: 'No symbol found',
  });
}

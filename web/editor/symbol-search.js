// Chips and a search for `symbols` settings (Markets): each saved symbol is a chip that shows its name and
// exchange once Yahoo knows it ("Not found" when it does not), and a search field adds more. Searches go
// through the app (`POST /api/symbols`), since Yahoo sends no CORS headers. The setting stays the same
// comma-separated string, so the widget reads it as before.
import { parseSymbols, MAX_SYMBOLS } from '../widgets/markets/format.js';

const WAIT_MS = 350;
const CHECKS_IN_FLIGHT = 3;

export { MAX_SYMBOLS };

/** The widget's own parsing: split on commas and spaces, uppercased, duplicates dropped. */
export const splitSymbols = parseSymbols;

export const joinSymbols = (list) => list.join(', ');

/** `list` with `symbol` appended (uppercased), unchanged when empty, already there or `max` is reached. */
export function addSymbol(list, symbol, max = MAX_SYMBOLS) {
  const s = String(symbol || '').trim().toUpperCase();
  if (!s || list.includes(s) || list.length >= max) return list;
  return list.concat(s);
}

export const removeSymbol = (list, symbol) => list.filter((s) => s !== symbol);

/** The result whose symbol is exactly `symbol` (any case), or null. */
export function exactMatch(results, symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  return results.find((r) => String(r.symbol).toUpperCase() === s) || null;
}

/** "LVMH · Paris" from a search result. */
export const describe = (r) => [r.name, r.exchange].filter(Boolean).join(' · ');

// What Yahoo said about each symbol this editor session: a result, or null for "no exact match".
const known = new Map();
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
      .then((list) => { known.set(s, exactMatch(list, s)); })
      .catch(() => {}) // left unknown: checked again on the next draw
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
  if (known.has(symbol)) { done(); return; }
  if (!pending.has(symbol)) { pending.set(symbol, []); queue.push(symbol); }
  pending.get(symbol).push(done);
  pump(api);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The control: chips for the symbols in `text`, then a search field with its results under it.
 * `onChange(newText)` is called with the new comma-separated string. `api` is the editor's api().
 */
export function symbolSearch(text, onChange, api) {
  const symbols = splitSymbols(text);
  const wrap = el('div', 'symbols');
  const chips = el('div', 'chips');
  const fill = (chip, s) => {
    if (!known.has(s)) return;
    const r = known.get(s);
    const name = chip.querySelector('.chip-name');
    name.textContent = r ? r.name || '' : 'Not found';
    name.title = r ? describe(r) : '';
    chip.querySelector('.chip-exch').textContent = r && r.exchange ? (r.name ? '· ' : '') + r.exchange : '';
    chip.classList.toggle('missing', !r);
  };
  for (const s of symbols) {
    const chip = el('span', 'chip');
    const x = el('button', 'chip-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Remove ' + s);
    x.addEventListener('click', () => onChange(joinSymbols(removeSymbol(symbols, s))));
    chip.append(el('span', 'chip-sym', s), el('span', 'chip-name'), el('span', 'chip-exch'), x);
    chips.appendChild(chip);
    fill(chip, s);
    if (!known.has(s)) check(api, s, () => fill(chip, s));
  }

  const full = symbols.length >= MAX_SYMBOLS;
  const box = el('div', 'place');
  const input = el('input');
  input.type = 'search';
  input.placeholder = full ? 'At most ' + MAX_SYMBOLS + ' symbols' : 'Add a symbol or company';
  input.disabled = full;
  input.spellcheck = false;
  input.autocomplete = 'off';
  const list = el('div', 'place-list');
  list.hidden = true;
  box.append(input, list);
  wrap.append(chips, box);

  const add = (r) => {
    known.set(String(r.symbol).toUpperCase(), r);
    list.hidden = true;
    input.value = '';
    const next = addSymbol(symbols, r.symbol);
    if (next !== symbols) onChange(joinSymbols(next));
  };
  const show = (items, note) => {
    list.textContent = '';
    if (note) list.appendChild(el('p', 'place-note', note));
    for (const r of items) {
      const b = el('button', 'place-item');
      b.type = 'button';
      const top = el('span', 'place-name', r.symbol);
      if (symbols.includes(String(r.symbol).toUpperCase())) top.append(el('span', 'place-detail', ' · added'));
      b.append(top, el('span', 'place-detail', [describe(r), r.type].filter(Boolean).join(' · ')));
      b.addEventListener('click', () => add(r));
      list.appendChild(b);
    }
    list.hidden = !note && items.length === 0;
  };

  let timer = 0;
  let asked = 0;
  const run = async (enter) => {
    const q = input.value.trim();
    const n = ++asked;
    if (!q) { show([]); return; }
    try {
      const found = await search(api, q.slice(0, 40));
      if (n !== asked || !wrap.isConnected) return; // a redraw or another widget since: this list is stale
      const hit = enter && exactMatch(found, q);
      if (hit) add(hit);
      else show(found, found.length ? '' : 'No symbol found');
    } catch (e) {
      if (n === asked) show([], 'Search unavailable, check the connection');
    }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(false), WAIT_MS); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(true); }
    if (e.key === 'Escape') { list.hidden = true; }
  });
  return { node: wrap, input };
}

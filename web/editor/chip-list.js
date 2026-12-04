// A list setting as chips with a remove button each, then a search field whose results add to the list.
// Shared by the Markets symbols and the Clock cities controls. Everything shown is set as text.

/** `list` with `value` appended, unchanged when empty, already there (compared by `key`) or `max` is reached. */
export function addItem(list, value, max = Infinity, key = (x) => x) {
  const v = String(value ?? '').trim();
  if (!v || list.length >= max || list.some((x) => key(x) === key(v))) return list;
  return list.concat(v);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * opts: {
 *   items: string[], onChange(list),
 *   label(item) → {name?, detail?} | null (not found) | undefined (not known yet),
 *   lookup?(item, done): checks an unknown item, then calls done() (the chip fills itself in),
 *   search(q) → Promise<[{value, title, detail}]>, exact(results, q) → the result Enter adds, or null,
 *   typed?(q) → the value Enter adds when the search has no exact result or fails (null: nothing),
 *   display?(item) → the chip's text (default: the item), max?, key?(item) for duplicates, placeholder, fullNote, noneNote, wait? (ms before searching)
 * }
 * Returns {node, input}.
 */
export function chipList(opts) {
  const { items, onChange, label, lookup, search, exact, max = Infinity, key = (x) => x } = opts;
  const wrap = el('div', 'symbols');
  const chips = el('div', 'chips');
  const fill = (chip, item) => {
    const r = label(item);
    if (r === undefined) return false;
    const name = chip.querySelector('.chip-name');
    name.textContent = r ? r.name || '' : 'Not found';
    name.title = r ? [r.name, r.detail].filter(Boolean).join(' · ') : '';
    chip.querySelector('.chip-exch').textContent = r && r.detail ? (r.name ? '· ' : '') + r.detail : '';
    chip.classList.toggle('missing', !r);
    return true;
  };
  items.forEach((item, i) => {
    const chip = el('span', 'chip');
    const shown = opts.display ? opts.display(item) : item;
    const x = el('button', 'chip-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Remove ' + shown);
    x.addEventListener('click', () => onChange(items.filter((_, j) => j !== i)));
    chip.append(el('span', 'chip-sym', shown), el('span', 'chip-name'), el('span', 'chip-exch'), x);
    if (shown !== item) chip.title = item;
    chips.appendChild(chip);
    if (!fill(chip, item) && lookup) lookup(item, () => fill(chip, item));
  });

  const full = items.length >= max;
  const box = el('div', 'place');
  const input = el('input');
  input.type = 'search';
  input.placeholder = full ? opts.fullNote : opts.placeholder;
  input.disabled = full;
  input.spellcheck = false;
  input.autocomplete = 'off';
  const list = el('div', 'place-list');
  list.hidden = true;
  box.append(input, list);
  wrap.append(chips, box);

  const has = (v) => items.some((x) => key(x) === key(v));
  const add = (r) => {
    list.hidden = true;
    input.value = '';
    const next = addItem(items, r.value, max, key);
    if (next !== items) onChange(next);
  };
  const show = (results, note) => {
    list.textContent = '';
    if (note) list.appendChild(el('p', 'place-note', note));
    for (const r of results) {
      const b = el('button', 'place-item');
      b.type = 'button';
      const top = el('span', 'place-name', r.title);
      if (has(r.value)) top.append(el('span', 'place-detail', ' · added'));
      b.append(top, el('span', 'place-detail', r.detail || ''));
      b.addEventListener('click', () => add(r));
      list.appendChild(b);
    }
    list.hidden = !note && results.length === 0;
  };

  const typedItem = (q) => { const v = opts.typed && opts.typed(q); return v ? { value: v } : null; };
  let timer = 0;
  let asked = 0;
  const run = async (enter) => {
    const q = input.value.trim();
    const n = ++asked;
    if (!q) { show([]); return; }
    try {
      const found = await search(q);
      if (n !== asked || !wrap.isConnected) return; // a redraw or another widget since: this list is stale
      const hit = enter && (exact(found, q) || typedItem(q));
      if (hit) add(hit);
      else show(found, found.length ? '' : opts.noneNote);
    } catch (e) {
      if (n !== asked || !wrap.isConnected) return;
      const hit = enter && typedItem(q);
      if (hit) add(hit);
      else show([], 'Search unavailable, check the connection');
    }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(false), opts.wait ?? 350); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(true); }
    if (e.key === 'Escape') { list.hidden = true; }
  });
  return { node: wrap, input };
}

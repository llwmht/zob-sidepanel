// Chips for `feeds` settings (News): each feed shows its host, typed http(s) links are added on Enter, and an
// Import OPML button reads a feed list file (Feedly, Inoreader...) and adds a chosen folder of it.
import { hostOf, MAX_FEEDS } from '../widgets/news/model.js';
import { chipList } from './chip-list.js';
import { parseOpml, foldersOf } from './opml.js';

/** The link a typed or imported text stands for (`feed://` and http stored as https: the app fetches no cleartext), or null when it is not an http(s) link. */
export function normalizeFeedUrl(text) {
  const t = String(text ?? '').trim().replace(/^feed:(\/\/)?/i, (_, s) => (s ? 'https://' : '')).replace(/^http:\/\//i, 'https://');
  return /^https?:\/\/[^\s\/?#]+\S*$/i.test(t) ? t : null;
}

/** [{label, urls}]: "All feeds (N)", then each folder "Name (N)". */
export function choicesOf(entries) {
  if (!entries.length) return [];
  return [{ label: `All feeds (${entries.length})`, urls: entries.map((e) => e.url) }].concat(foldersOf(entries).map(({ name, count }) => ({
    label: `${name} (${count})`, urls: entries.filter((e) => e.folder === name).map((e) => e.url) })));
}

/** `list` plus the new `urls` (no duplicates, at most `max` in all); `left` counts the new ones that did not fit. */
export function addFeeds(list, urls, max = MAX_FEEDS) {
  const out = list.slice();
  let left = 0;
  for (const u of new Set(urls)) {
    if (out.includes(u)) continue;
    if (out.length < max) out.push(u); else left++;
  }
  return { list: out, left };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The control; `items` is the saved array (or text), `onChange(newArray)`. Returns {node, input}. */
export function feedList(items, onChange) {
  const list = Array.isArray(items) ? items.slice() : String(items || '').split(/[\s,]+/).filter(Boolean);
  const chips = chipList({
    items: list, onChange, max: MAX_FEEDS,
    display: hostOf,
    label: () => ({}),
    search: async () => [],
    exact: () => null,
    typed: normalizeFeedUrl,
    placeholder: 'Paste a feed link',
    fullNote: 'At most ' + MAX_FEEDS + ' feeds',
    noneNote: 'Type a feed link starting with http:// or https://',
    wait: 0,
  });

  const wrap = el('div');
  const bar = el('div', 'place');
  const pick = el('button', 'place-item', 'Import OPML');
  pick.type = 'button';
  const file = el('input');
  file.type = 'file';
  file.accept = '.opml,.xml,text/xml';
  file.hidden = true;
  const choose = el('select');
  choose.hidden = true;
  const note = el('p', 'place-note');
  note.hidden = true;
  const say = (t) => { note.textContent = t; note.hidden = !t; };
  bar.append(pick, file, choose, note);
  wrap.append(chips.node, bar);

  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onerror = () => say('Could not read that file');
    r.onload = () => {
      const entries = parseOpml(String(r.result)).map((e) => ({ ...e, url: normalizeFeedUrl(e.url) })).filter((e) => e.url);
      const choices = choicesOf(entries);
      choose.textContent = '';
      if (!choices.length) { choose.hidden = true; say('No feeds found in that file'); return; }
      choose.append(el('option', '', 'Add from ' + f.name + '...'));
      choices.forEach((c, i) => { const o = el('option', '', c.label); o.value = String(i); choose.appendChild(o); });
      choose.selectedIndex = 0;
      choose.hidden = false;
      say('');
      choose.onchange = () => {
        const c = choices[Number(choose.value)];
        if (!c) return;
        const { list: next, left } = addFeeds(list, c.urls);
        choose.hidden = true;
        if (next.length === list.length) { say('Those feeds are already in the list'); return; }
        say(left ? left + ' left out: the list holds at most ' + MAX_FEEDS : '');
        onChange(next);
      };
    };
    r.readAsText(f);
  });
  return { node: wrap, input: chips.input };
}

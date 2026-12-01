// Chips and a search for `cities` settings (World clock): only cities from the clock's own table can be added,
// matched ignoring case and accents as the widget does. Names the table does not know show "Not found" (the
// widget skips them). The setting stays the comma-separated string the widget reads.
import { CITIES, plain } from '../widgets/clock/time.js';
import { chipList } from './chip-list.js';

export const splitCities = (text) => String(text ?? '').split(',').map((c) => c.trim()).filter(Boolean);
export const joinCities = (list) => list.join(', ');

/** The table row [name, timeZone] for a name (any case, accents optional), or null. */
export const findCity = (name) => CITIES.find(([n]) => plain(n) === plain(name)) || null;

/** Table rows whose name contains `q` (any case, accents optional), those starting with it first. */
export function matchCities(q) {
  const p = plain(q);
  if (!p) return [];
  const hits = CITIES.filter(([n]) => plain(n).includes(p));
  return hits.filter(([n]) => plain(n).startsWith(p)).concat(hits.filter(([n]) => !plain(n).startsWith(p)));
}

/** "UTC+1", "UTC+5:30" or "UTC" for a time zone at `date`. */
export function utcOffset(timeZone, date = new Date()) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(date)
    .find((x) => x.type === 'timeZoneName');
  // Some engines say "GMT+0" for UTC itself.
  return part ? part.value.replace('GMT', 'UTC').replace(/^UTC\+0$/, 'UTC') : '';
}

/** The control (see chip-list.js); `onChange(newText)` gets the new comma-separated string. */
export function citySearch(text, onChange) {
  const row = (c) => ({ value: c[0], title: c[0], detail: c[1].replace(/_/g, ' ') + ' · ' + utcOffset(c[1]) });
  return chipList({
    items: splitCities(text),
    onChange: (list) => onChange(joinCities(list)),
    label: (name) => { const c = findCity(name); return c ? { detail: utcOffset(c[1]) } : null; },
    search: async (q) => matchCities(q).map(row),
    exact: (found, q) => found.find((f) => plain(f.value) === plain(q)) || null,
    key: plain,
    placeholder: 'Add a city',
    noneNote: 'Not in the clock\'s city list',
    wait: 0,
  });
}

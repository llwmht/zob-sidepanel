// A city search for `place` settings: type a name, pick a result, and the widget's location settings
// (named in spec.fields, e.g. {label, latitude, longitude}) are filled in. Results come from Open-Meteo's
// free geocoding service, called from the editor only; the widgets keep reading their saved coordinates.

const URL_BASE = 'https://geocoding-api.open-meteo.com/v1/search';
const WAIT_MS = 350;

/** The search URL for a query, or null when it is too short to search. */
export function geocodeUrl(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return null;
  return URL_BASE + '?name=' + encodeURIComponent(q) + '&count=6&language=en&format=json';
}

/** Open-Meteo's reply as [{name, detail, latitude, longitude}]; anything malformed is left out. */
export function parsePlaces(json) {
  const list = json && Array.isArray(json.results) ? json.results : [];
  return list
    .filter((r) => r && typeof r.name === 'string' && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .map((r) => ({
      name: r.name,
      detail: [r.admin1, r.country].filter((x) => typeof x === 'string' && x && x !== r.name).join(', '),
      latitude: Math.round(r.latitude * 10000) / 10000,
      longitude: Math.round(r.longitude * 10000) / 10000,
    }));
}

/** The settings a picked place writes, mapped through spec.fields ({label?, latitude, longitude}). */
export function placeSettings(fields, place) {
  const out = {};
  if (fields.label) out[fields.label] = place.name;
  if (fields.latitude) out[fields.latitude] = place.latitude;
  if (fields.longitude) out[fields.longitude] = place.longitude;
  return out;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The search control: an input and, under it, the results as buttons. `onPick(place)` is called with the
 * chosen result. `fetchFn` defaults to the browser's fetch.
 */
export function placeSearch(current, onPick, fetchFn = (u) => fetch(u)) {
  const wrap = el('div', 'place');
  const input = el('input');
  input.type = 'search';
  input.placeholder = current ? 'Now: ' + current : 'City name';
  input.spellcheck = false;
  input.autocomplete = 'off';
  const list = el('div', 'place-list');
  list.hidden = true;
  wrap.append(input, list);

  let timer = 0;
  let asked = 0;
  const show = (items, note) => {
    list.textContent = '';
    if (note) list.appendChild(el('p', 'place-note', note));
    for (const p of items) {
      const b = el('button', 'place-item');
      b.type = 'button';
      b.append(el('span', 'place-name', p.name), el('span', 'place-detail', p.detail));
      b.addEventListener('click', () => { list.hidden = true; input.value = ''; onPick(p); });
      list.appendChild(b);
    }
    list.hidden = !note && items.length === 0;
  };
  const search = async () => {
    const url = geocodeUrl(input.value);
    const n = ++asked;
    if (!url) { show([]); return; }
    try {
      const res = await fetchFn(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const places = parsePlaces(await res.json());
      if (n === asked) show(places, places.length ? '' : 'No place found');
    } catch (e) {
      if (n === asked) show([], 'Search unavailable, check the connection');
    }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, WAIT_MS); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { clearTimeout(timer); search(); }
    if (e.key === 'Escape') { list.hidden = true; }
  });
  return { node: wrap, input };
}

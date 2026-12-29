// Layout document: { schema: 1, rotation: {enabled, pauseAfterTouch}, pages: [{id, duration, show, widgets: [...]}] }.
// A widget is { id, type, x, y, w, h, settings } on a 12 x 8 grid. See docs/PLAN.md, section 5.

import { parseTime } from './night.js';
import { parseLook, parseWallpaper } from '../shared/look.js';

export const GRID = { cols: 12, rows: 8 };

const MIN_DURATION = 5;
const isInt = (v) => Number.isInteger(v);

function checkWidget(w) {
  const id = w && typeof w.id === 'string' && w.id ? w.id : '(no id)';
  if (!w || typeof w !== 'object') return 'widget is not an object';
  if (typeof w.id !== 'string' || !w.id) return 'a widget has no id';
  if (typeof w.type !== 'string' || !w.type) return 'widget ' + id + ' has no type';
  if (![w.x, w.y, w.w, w.h].every(isInt)) return 'widget ' + id + ' needs integer x, y, w, h';
  if (w.x < 0 || w.y < 0 || w.w < 1 || w.h < 1) return 'widget ' + id + ' has a negative position or an empty size';
  if (w.x + w.w > GRID.cols || w.y + w.h > GRID.rows) return 'widget ' + id + ' is outside the ' + GRID.cols + 'x' + GRID.rows + ' grid';
  return null;
}

/**
 * The saved layout's text through `call` (the bridge's), null when there is none or no app. The app can be too busy to
 * answer in time right after a start: asked three times, then it throws.
 */
export async function readStored(call) {
  for (let tries = 1; ; tries++) {
    try { return await call('getLayout'); } catch (e) {
      if (e.message === 'bridge unavailable') return null; // outside the app
      if (tries === 3) throw e;
    }
  }
}

/** Parses and checks a layout. Returns { layout, error }; layout is null whenever error is set. */
export function parseLayout(text) {
  let doc;
  try { doc = JSON.parse(text); } catch (e) { return { layout: null, error: 'layout is not valid JSON' }; }
  const fail = (error) => ({ layout: null, error });

  if (!doc || typeof doc !== 'object') return fail('layout is not an object');
  if (doc.schema !== 1) return fail('unsupported layout schema: ' + doc.schema);
  if (!Array.isArray(doc.pages) || doc.pages.length === 0) return fail('layout has no pages');

  const r = doc.rotation && typeof doc.rotation === 'object' ? doc.rotation : {};
  const pause = r.pauseAfterTouch;
  const rotation = Object.assign({}, r, {
    enabled: r.enabled !== false,
    pauseAfterTouch: typeof pause === 'number' && isFinite(pause) && pause >= 0 ? pause : 60,
  });
  const pages = [];
  for (const page of doc.pages) {
    if (!page || typeof page !== 'object') return fail('a page is not an object');
    const widgets = page.widgets;
    if (!Array.isArray(widgets) || widgets.length === 0) return fail('page ' + (page.id || '(no id)') + ' has no widgets');
    const seen = new Set();
    for (const w of widgets) {
      const problem = checkWidget(w);
      if (problem) return fail(problem);
      if (seen.has(w.id)) return fail('duplicate widget id ' + w.id + ' in page ' + page.id);
      seen.add(w.id);
    }
    const duration = typeof page.duration === 'number' ? Math.max(MIN_DURATION, page.duration) : 30;
    pages.push(Object.assign({}, page, {
      duration,
      // The page's own wallpaper, shown instead of the tablet's (and the slideshow's) while the page is up.
      wallpaper: page.wallpaper ? parseWallpaper(page.wallpaper) : null,
      show: parseShow(page.show),
      widgets: widgets.map((w) => Object.assign({}, w, { settings: w.settings || {} })),
    }));
  }
  return { layout: Object.assign({}, doc, { rotation, pages, settings: parseSettings(doc.settings) }), error: null };
}

/**
 * A page's "Show" rule: {when: 'hours', from, to} ("HH:MM", may cross midnight) or {when: 'pc'} (while the selected
 * computer answers). Null: always shown, also for anything malformed or equal times.
 */
function parseShow(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.when === 'pc') return { when: 'pc' };
  const from = parseTime(s.from), to = parseTime(s.to);
  return s.when === 'hours' && from !== null && to !== null && from !== to ? { when: 'hours', from: s.from, to: s.to } : null;
}

/** Device settings; anything malformed falls back to its default instead of rejecting the layout. */
function parseSettings(s) {
  const src = s && typeof s === 'object' ? s : {};
  const n = src.night && typeof src.night === 'object' ? src.night : {};
  const time = (v, d) => (parseTime(v) === null ? d : v);
  return {
    night: {
      enabled: n.enabled === true,
      from: time(n.from, '00:00'),
      to: time(n.to, '08:00'),
      mode: n.mode === 'off' ? 'off' : 'dim',
    },
    burnInGuard: src.burnInGuard !== false,
    spotify: { clientId: spotifyClientId(src.spotify) },
    look: parseLook(src.look),
  };
}

/** Spotify client ids are short letters and digits; anything else is dropped. */
function spotifyClientId(sp) {
  const id = sp && typeof sp === 'object' ? sp.clientId : null;
  return typeof id === 'string' && /^[A-Za-z0-9]{1,64}$/.test(id) ? id : '';
}

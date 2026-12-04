// The latest articles of up to 40 feeds, in one of 8 styles (styles.js). Articles come from the app (`news.items`,
// docs/bridge.md), which answers from its cache and fetches in the background; the widget asks only while it is on
// screen. A tap on an article opens the reader over the panel (reader.js, through ctx.overlay: the panel only).
import { feedsOf, merge } from './model.js';
import { STYLES, STYLE_NAMES } from './styles.js';
import { openReader } from './reader.js';
import { swipeStep } from '../markets/widget.js';

const REFRESH_MS = 5 * 60 * 1000;
const LOADING_MS = 3000; // a feed is still being fetched for the first time
const RETRY_MS = 2 * 60 * 1000;
const TICK_MS = 60 * 1000; // the ages move
const TURN_MS = 10 * 1000; // Hero and Photo
const SEEN_MS = 2000; // on screen this long, the articles shown count as seen
const CHECK_MS = 1000;
// The editor's miniatures with no feed yet: three made-up links, answered by the editor's sample bridge.
const SAMPLE = ['https://example.com/harbor.xml', 'https://example.com/circuit.xml', 'https://example.com/field.xml'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// The panel gives a widget no id: lastSeen is kept under a 32-bit hash of its feeds and title (a link can carry a token).
function seenKey(feeds, title) {
  let h = 0;
  for (const c of JSON.stringify([feeds, title || ''])) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 'news.lastSeen.' + h.toString(36);
}
function readSeen(key) {
  try { const v = localStorage.getItem(key); return v === null ? undefined : Number(v) || undefined; } catch { return undefined; }
}

// open: the reader (a parameter so the tests can watch it).
export function mount(cell, ctx, open = openReader) {
  const root = el('div', 'w nw');
  cell.appendChild(root);
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'list';
  const name = ctx.settings.title || 'News';
  let feeds = feedsOf(ctx.settings);
  if (!feeds.length && ctx.mini) feeds = SAMPLE;
  const message = (text) => root.replaceChildren(el('div', 'w-title', name), el('div', 'w-muted', text));
  if (!feeds.length) { message('Add feeds in the editor'); return () => {}; }

  const key = seenKey(feeds, ctx.settings.title);
  const view = { now: 0, lastSeen: readSeen(key), turn: 0, title: ctx.settings.title || '' };
  const body = el('div', 'nw-body');
  let rows = null; // null until the first reply
  let m = null; // the model drawn, whose items a tap opens
  let dead = false;
  let renderedAt = 0;
  const failed = new Set(); // image links that failed to load
  // lastSeen: pending from a show until the first render with articles, then written 2 s after that render (shownAt).
  let pending = false, shownAt = null;
  const render = () => {
    if (dead || !rows) return;
    renderedAt = view.now = Date.now();
    m = merge(rows, feeds, view.now, Number(ctx.settings.maxAgeDays));
    if (failed.size) { // forget images no longer among the articles: the set stays small over weeks
      const images = new Set(m.items.map((it) => it.image));
      for (const u of failed) if (!images.has(u)) failed.delete(u);
    }
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    // An image that failed is drawn as none (the gradient), so it is not asked for again; the reader gets m as it is.
    const drawn = failed.size ? { ...m, items: m.items.map((it) => (failed.has(it.image) ? { ...it, image: undefined } : it)) } : m;
    body.innerHTML = STYLES[style](drawn, box, view).html;
    if (pending && m.items.length) { pending = false; shownAt = Date.now(); }
  };

  let fetchedAt = 0;
  let wait = 0; // LOADING_MS while a feed loads, REFRESH_MS after an answer, RETRY_MS after a failure
  let busy = false;
  const refresh = async () => {
    busy = true;
    try {
      const answer = await ctx.bridge.call('news.items', { feeds });
      if (dead) return;
      if (!Array.isArray(answer)) throw new Error('bad reply'); // the last good rows stay
      rows = answer;
      if (body.parentNode !== root) root.replaceChildren(body);
      render();
      wait = rows.some((r) => r && r.loading) ? LOADING_MS : REFRESH_MS;
    } catch (e) {
      if (dead) return;
      if (!rows) message(e && e.message === 'bridge unavailable' ? 'News shows on the tablet' : 'News unavailable');
      wait = RETRY_MS;
    } finally {
      fetchedAt = Date.now();
      busy = false;
    }
  };

  // A tap opens the article; not after a swipe (Photo), not in the editor (no overlay), not off screen.
  let swiped = false;
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-i]');
    if (swiped) { swiped = false; return; }
    if (!t || !m || !ctx.overlay || !ctx.active()) return;
    open(ctx, m.items, Number(t.dataset.i));
  });
  // An image that fails leaves the source's gradient under it, now and on every later render.
  root.addEventListener('error', (e) => {
    if (!e.target || e.target.tagName !== 'IMG') return;
    failed.add(e.target.getAttribute('src'));
    e.target.remove();
  }, true);

  // Photo: a swipe shows the next or previous article, and the 10 s turn waits a full turn from there.
  let turnedAt = Date.now();
  const turn = (step) => {
    const n = m ? m.items.length : 0;
    if (!n) return;
    view.turn = (((view.turn + step) % n) + n) % n;
    turnedAt = Date.now();
    render();
  };
  if (style === 'photo') {
    let x = null, y = 0;
    root.style.touchAction = 'pan-y';
    root.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; swiped = false; });
    root.addEventListener('pointercancel', () => { x = null; });
    root.addEventListener('pointerup', (e) => {
      const step = x === null ? 0 : swipeStep(e.clientX - x, e.clientY - y);
      x = null;
      if (step) { swiped = true; turn(step); }
    });
  }

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
  ro.observe(cell);

  // One timer, only while the page is shown: turns Hero and Photo, re-renders each minute for the ages, asks when
  // due, and stores lastSeen once the page has been seen for 2 s. Inactive, the Ticker's tape stops.
  // The panel's first show can come before this module loads: on screen at mount counts as shown (not in the editor).
  pending = Boolean(ctx.onShow && ctx.active());
  const catchUp = () => {
    if (Date.now() - renderedAt >= TICK_MS) render();
    if (!busy && Date.now() - fetchedAt >= wait) refresh();
  };
  const tick = () => {
    const on = ctx.active();
    root.classList.toggle('nw-paused', !on);
    if (!on) return;
    if ((style === 'hero' || style === 'photo') && Date.now() - turnedAt >= TURN_MS) turn(1);
    catchUp();
    if (shownAt !== null && Date.now() - shownAt >= SEEN_MS && m && m.items.length) {
      shownAt = null;
      const newest = Math.max(...m.items.map((it) => it.published || 0));
      try { if (newest) localStorage.setItem(key, String(newest)); } catch { /* storage full or off: the dots stay */ }
    }
  };
  message('Loading news…');
  tick();
  const timer = setInterval(tick, CHECK_MS);
  const offWarm = ctx.onWarm ? ctx.onWarm(catchUp) : null;
  // The page shows: the dots are what came since the last time it was seen; this time counts after 2 s.
  const offShow = ctx.onShow ? ctx.onShow(() => {
    view.lastSeen = readSeen(key);
    pending = true;
    shownAt = null;
    turnedAt = Date.now(); // Hero and Photo show the current article a full turn
    render();
    tick();
  }) : null;
  return () => {
    dead = true;
    if (offWarm) offWarm();
    if (offShow) offShow();
    clearInterval(timer);
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}

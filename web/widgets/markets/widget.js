// Watchlist in one of 8 styles (styles.js) over a chosen period. Quotes come from the app
// (`markets.quotes`, docs/bridge.md); the widget only refreshes while it is on screen.
import { groupResults, parseSymbols, MAX_SYMBOLS } from './format.js';
import { STYLES, STYLE_NAMES } from './styles.js';
import { windowOf } from './draw.js';

const REFRESH_MS = 60000;
const CHECK_MS = 5000;
const CHIP_ERROR_MS = 3000;
const PERIODS = ['1d', '5d', '1mo', '1y'];
let mounted = 0; // gives each widget its own gradient ids

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// A sideways swipe of at least 40 px, more sideways than up or down: +1 (to the left, the next one), -1 (to the
// right, the previous one), else 0.
export function swipeStep(dx, dy) {
  return Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) ? 0 : dx < 0 ? 1 : -1;
}

export function mount(cell, ctx) {
  const root = el('div', 'w mk');
  cell.appendChild(root);
  const symbols = parseSymbols(ctx.settings.symbols);
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'list';
  const period = PERIODS.includes(ctx.settings.period) ? ctx.settings.period : '1d';
  const title = () => el('div', 'w-title', 'Markets');
  const message = (text) => { root.textContent = ''; root.append(title(), el('div', 'w-muted', text)); };

  if (symbols.length === 0) { message('Add symbols in the editor'); return () => {}; }
  if (symbols.length > MAX_SYMBOLS) { message('At most ' + MAX_SYMBOLS + ' symbols'); return () => {}; }

  // Compare asks for the rolling window (the last 24 hours…) so every symbol shares one clock.
  const baseRange = style === 'compare' ? windowOf(period).range : period;
  const view = { period, tick: 0, focus: 0, chipPeriod: null, chipError: false, reduceMotion: false, idPrefix: 'mk' + mounted++ + '-' };
  const body = el('div');
  body.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;min-width:0';
  const failedLine = el('div', 'mk-failed w-tertiary');
  let rows = null; // null until the first reply
  let focused = null; // Focus's symbol, kept by name so it survives a symbol failing on another range
  let dead = false;
  const t0 = Date.now(); // Ticker: the tape's clock, so a re-render resumes it instead of restarting
  let shown = null; // Spotlight: the symbol last rendered, so a refresh or resize does not replay the fade

  const render = () => {
    if (dead || !rows) return;
    if (!rows.length) { body.replaceChildren(title()); return; }
    view.focus = Math.max(0, rows.findIndex((q) => q.symbol === focused));
    view.elapsed = (Date.now() - t0) / 1000;
    view.now = Date.now();
    const spot = rows[view.tick % rows.length].symbol;
    view.fade = spot !== shown;
    shown = spot;
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](rows, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };
  const show = (results) => {
    const g = groupResults(results);
    rows = g.rows;
    failedLine.textContent = 'No data for ' + g.failed.join(', ');
    root.replaceChildren(body, ...(g.failed.length ? [failedLine] : []));
    render();
  };

  let fetchedAt = 0;
  let busy = false;
  const refresh = async () => {
    if (busy) return;
    busy = true;
    const range = view.chipPeriod || baseRange;
    try {
      const results = await ctx.bridge.call('markets.quotes', { symbols, range });
      if (dead) return;
      if (range === (view.chipPeriod || baseRange)) show(results); // a chip may have changed the range meanwhile
      fetchedAt = Date.now();
    } catch (e) {
      if (dead) return;
      const text = e && e.message === 'bridge unavailable' ? 'Markets show on the tablet' : 'Markets unavailable';
      if (!fetchedAt) message(text);
      // Retry in 30 s rather than a full minute.
      fetchedAt = Date.now() - REFRESH_MS + CHECK_MS * 6;
    } finally {
      busy = false;
    }
  };

  // Focus: a symbol chip picks the symbol, a period chip fetches that range for every symbol.
  let chipErrorTimer = 0;
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-focus], [data-range]');
    if (!t || !rows) return;
    if (t.dataset.focus !== undefined) { focused = (rows[Number(t.dataset.focus)] || {}).symbol; render(); return; }
    const range = t.dataset.range, prev = view.chipPeriod, sym = (rows[view.focus] || rows[0] || {}).symbol;
    view.chipPeriod = range;
    render();
    let results = null;
    try { results = await ctx.bridge.call('markets.quotes', { symbols, range }); } catch { /* handled below */ }
    if (dead || view.chipPeriod !== range) return; // unmounted, or another chip was tapped since
    if (results && !results.some((q) => q.error && q.symbol === sym)) { show(results); fetchedAt = Date.now(); return; }
    view.chipPeriod = prev;
    view.chipError = true;
    render();
    clearTimeout(chipErrorTimer);
    chipErrorTimer = setTimeout(() => { view.chipError = false; render(); }, CHIP_ERROR_MS);
  });

  // Spotlight: a swipe shows the next or previous asset, and the 5 s turn waits a full turn from there.
  let swipeX = null, swipeY = 0, swipedAt = 0;
  if (style === 'spotlight') {
    root.style.touchAction = 'pan-y';
    root.addEventListener('pointerdown', (e) => { swipeX = e.clientX; swipeY = e.clientY; });
    root.addEventListener('pointercancel', () => { swipeX = null; });
    root.addEventListener('pointerup', (e) => {
      const step = swipeX === null || !rows || !rows.length ? 0 : swipeStep(e.clientX - swipeX, e.clientY - swipeY);
      swipeX = null;
      if (!step) return;
      view.tick = (((view.tick + step) % rows.length) + rows.length) % rows.length;
      swipedAt = Date.now();
      render();
    });
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  view.reduceMotion = motion.matches;
  const onMotion = () => { view.reduceMotion = motion.matches; render(); };
  motion.addEventListener('change', onMotion);

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
  ro.observe(cell);

  // One timer: pauses the Ticker and stops Spotlight while hidden, refreshes when the data is a minute old.
  const tick = () => {
    const on = ctx.active();
    root.classList.toggle('mk-paused', !on);
    if (!on) return;
    if (style === 'spotlight' && rows && Date.now() - swipedAt >= CHECK_MS) { view.tick++; render(); }
    if (Date.now() - fetchedAt >= REFRESH_MS) refresh();
  };
  message('Loading…');
  tick();
  const timer = setInterval(tick, CHECK_MS);
  // Before the page shows: the data only, the Ticker and Spotlight start when it can be seen.
  const offWarm = ctx.onWarm?.(() => { if (Date.now() - fetchedAt >= REFRESH_MS) refresh(); });
  // The moment the page shows (or the screen wakes): the Ticker runs at once, not at the next 5 s check.
  const offShow = ctx.onShow?.(tick);
  return () => {
    dead = true;
    offWarm?.();
    offShow?.();
    clearInterval(timer);
    clearTimeout(chipErrorTimer);
    cancelAnimationFrame(frame);
    ro.disconnect();
    motion.removeEventListener('change', onMotion);
  };
}

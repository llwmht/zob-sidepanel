// The week from up to four calendar links, in one of 4 styles (styles.js). Events come from the app
// (`calendar.events`, docs/bridge.md), which answers from its cache and fetches in the background; the widget asks
// only while it is on screen. A link is a secret: it goes to the bridge and is never shown.
import { calendarsOf, merge, windowFor } from './model.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const REFRESH_MS = 5 * 60 * 1000;
const LOADING_MS = 3000; // a feed is still being fetched for the first time
const RETRY_MS = 2 * 60 * 1000;
const TICK_MS = 60 * 1000;
const CHECK_MS = 1000;
// The editor's miniatures with no link yet: three made-up links, answered by the editor's sample bridge.
const SAMPLE = { cal1Url: 'https://example.com/home.ics', cal1Name: 'Home', cal2Url: 'https://example.com/personal.ics', cal2Name: 'Personal', cal3Url: 'https://example.com/work.ics', cal3Name: 'Work' };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const root = el('div', 'w cal');
  cell.appendChild(root);
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'today';
  let cals = calendarsOf(ctx.settings);
  if (!cals.length && ctx.mini) cals = calendarsOf(SAMPLE);
  const message = (text) => root.replaceChildren(el('div', 'w-title', 'Calendar'), el('div', 'w-muted', text));
  if (!cals.length) { message('Add a calendar link in the editor'); return () => {}; }

  const legend = cals.map((c) => ({ name: c.name, color: c.color })); // the styles never see a link
  const body = el('div', 'cal-body');
  let rows = null; // null until the first reply
  let dead = false;
  let renderedAt = 0;
  const render = () => {
    if (dead || !rows) return;
    renderedAt = Date.now();
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    body.innerHTML = STYLES[style](merge(rows, cals, renderedAt), box, { now: renderedAt, cals: legend }).html;
  };

  let fetchedAt = 0;
  let wait = 0; // LOADING_MS while a feed loads, REFRESH_MS after an answer, RETRY_MS after a failure
  let busy = false;
  const refresh = async () => {
    busy = true;
    try {
      const answer = await ctx.bridge.call('calendar.events', Object.assign({ feeds: cals.map((c) => c.url) }, windowFor(Date.now())));
      if (dead) return;
      if (!Array.isArray(answer)) throw new Error('bad reply'); // the last good rows stay
      rows = answer;
      if (body.parentNode !== root) root.replaceChildren(body);
      render();
      wait = rows.some((r) => r && r.loading) ? LOADING_MS : REFRESH_MS;
    } catch (e) {
      if (dead) return;
      // The last render stays.
      if (!rows) message(e && e.message === 'bridge unavailable' ? 'Calendars show on the tablet' : 'Calendars unavailable');
      wait = RETRY_MS;
    } finally {
      fetchedAt = Date.now();
      busy = false;
    }
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
  ro.observe(cell);

  // One timer, only while the page is shown: re-renders each minute so "now" and the countdown move, and asks when
  // due. Also once before the page shows, so it arrives up to date.
  const catchUp = () => {
    if (Date.now() - renderedAt >= TICK_MS) render();
    if (!busy && Date.now() - fetchedAt >= wait) refresh();
  };
  const tick = () => { if (ctx.active()) catchUp(); };
  message('Loading calendars…');
  tick();
  const timer = setInterval(tick, CHECK_MS);
  const offWarm = ctx.onWarm ? ctx.onWarm(catchUp) : null;
  return () => {
    dead = true;
    if (offWarm) offWarm();
    clearInterval(timer);
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}

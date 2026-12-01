// Weather from Open-Meteo (no key needed) in one of 14 styles (styles.js). The editor's thumbnails
// (ctx.mini) draw the sample responses and fetch nothing.
import { forecastUrl, airUrl, parseWeather } from './model.js';
import { SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW } from './sample.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const REFRESH_MS = 15 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const TICK_MS = 60 * 1000;
const CHECK_MS = 5000; // a page coming into view catches up within 5 s
const AIR_STYLES = ['air', 'details'];
let mounted = 0; // gives each widget its own gradient ids

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const { latitude, longitude, label } = ctx.settings;
  const root = el('div', 'w wx');
  cell.appendChild(root);
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'now';
  const message = (text) => root.replaceChildren(el('div', 'w-title', label || 'Weather'), el('div', 'w-muted', text));
  const view = { label, idPrefix: 'wx' + mounted++ + '-' };
  const body = el('div', 'wx-body');

  let data = null; // {forecast, air, now}: now is fixed for the samples, the clock otherwise
  let dead = false;
  let renderedAt = 0;
  const render = () => {
    if (dead || !data) return;
    renderedAt = Date.now();
    const m = parseWeather(data.forecast, data.air, data.now ?? Date.now());
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](m, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };
  const show = (forecast, air, now) => {
    data = { forecast, air, now };
    if (body.parentNode !== root) root.replaceChildren(body);
    render();
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
  ro.observe(cell);
  const stop = () => { dead = true; cancelAnimationFrame(frame); ro.disconnect(); };

  if (ctx.mini) { show(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW); return stop; }
  if (typeof latitude !== 'number' || typeof longitude !== 'number') { message('Set a location in the editor'); return stop; }

  const getJson = async (url) => {
    const res = await ctx.fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
  let fetchedAt = 0;
  let wait = 0; // REFRESH_MS after a success, RETRY_MS after a failure
  let busy = false;
  let runs = 0; // only the latest refresh's air answer is kept
  let lastAir = null;
  const refresh = async () => {
    busy = true;
    const run = ++runs;
    // The air request only for the styles that show it. The forecast does not wait for it; when it arrives it
    // replaces the air data, and a failure keeps the last air data.
    const air = AIR_STYLES.includes(style) ? getJson(airUrl(latitude, longitude)).catch(() => null) : null;
    air?.then((a) => { if (dead || !a || run !== runs) return; lastAir = a; if (data) show(data.forecast, a); });
    try {
      const forecast = await getJson(forecastUrl(latitude, longitude));
      if (dead) return;
      show(forecast, lastAir);
      wait = REFRESH_MS;
    } catch (e) {
      if (dead) return;
      if (!data) message('Weather unavailable');
      wait = RETRY_MS;
    } finally {
      fetchedAt = Date.now();
      busy = false;
    }
  };

  // One timer, only while the page is shown: re-renders each minute so "now" and the countdowns move, and fetches when due.
  // Also once before the page shows, so it arrives up to date.
  const catchUp = () => {
    if (Date.now() - renderedAt >= TICK_MS) render();
    if (!busy && Date.now() - fetchedAt >= wait) refresh();
  };
  const tick = () => { if (ctx.active()) catchUp(); };
  message('Loading…');
  tick();
  const timer = setInterval(tick, CHECK_MS);
  const offWarm = ctx.onWarm?.(catchUp);
  return () => { stop(); offWarm?.(); clearInterval(timer); };
}

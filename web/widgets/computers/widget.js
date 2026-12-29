// Computers: the paired PCs in one of 8 styles (styles.js); a tap on a PC selects the one the other PC widgets follow.
// Data and actions go through the app (`pc.list`, `pc.select`, docs/bridge.md); the widget polls only while on screen,
// and the editor's thumbnails (ctx.mini) ask once and take no taps.
import { pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const POLL_MS = 5000;
let mounted = 0; // gives each widget its own ids

/** The list with PC `id` selected and every other not; the list itself when `id` is not in it. Never mutates. */
export function applySelect(list, id) {
  return list.some((p) => p.id === id) ? list.map((p) => ({ ...p, selected: p.id === id })) : list;
}

/** What is drawn: the last answer, with the tapped PC kept selected while its `pc.select` has not settled. */
export const shown = (list, pending) => (list && pending !== null ? applySelect(list, pending) : list);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'list';
  const idPrefix = 'cmp' + mounted++ + '-';
  const root = el('div', 'w cmp');
  const body = el('div', 'cmp-body');
  cell.appendChild(root);
  const message = (text) => root.replaceChildren(el('div', 'w-muted', text));

  let dead = false;
  let list = null; // the last pc.list answer drawn; null while a message shows
  let pending = null; // the id of the PC tapped until its pc.select settles
  const render = () => {
    const pcs = shown(list, pending);
    if (dead || !pcs) return;
    if (!pcs.length) { message('Pair a computer in Settings'); return; }
    if (body.parentNode !== root) root.replaceChildren(body);
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const focused = body.contains(document.activeElement) ? document.activeElement.closest('[data-pc]') : null;
    body.innerHTML = STYLES[style](pcs, box, { now: Date.now(), idPrefix }).html; // the styles draw no charts
    if (ctx.mini) return;
    for (const k of body.querySelectorAll('[data-pc]')) { k.setAttribute('role', 'button'); k.tabIndex = 0; }
    if (focused) [...body.querySelectorAll('[data-pc]')].find((k) => k.dataset.pc === focused.dataset.pc)?.focus();
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); }); });
  ro.observe(cell);

  message('Loading…');
  let stop = () => {};
  const poll = async () => {
    let answer;
    try {
      answer = await ctx.bridge.call('pc.list');
      if (!Array.isArray(answer)) throw new Error('pc.list gave no list'); // a bridge error: "Computers unavailable"
    } catch (e) {
      if (dead) return;
      list = null;
      if (isBridgeUnavailable(e)) { stop(); message('Computers show on the tablet'); return; } // a desktop browser: no app
      message('Computers unavailable');
      return;
    }
    if (dead) return;
    list = answer;
    render();
  };
  stop = ctx.mini ? (poll(), () => {}) : pollWhileActive(ctx, POLL_MS, poll); // editor thumbnails draw once

  // Drawn selected at once; the poll after pc.select shows what the app chose.
  const select = async (id) => {
    const pc = shown(list, pending)?.find((p) => p.id === id);
    if (!pc || pc.selected) return;
    pending = id;
    render();
    try {
      await ctx.bridge.call('pc.select', { id });
      if (pending === id && list) list = applySelect(list, id); // a redraw before the poll answers keeps it selected
    } catch (e) { /* the next poll shows the real state */ }
    if (pending === id) pending = null;
    if (!dead) stop.now();
  };
  const pcAt = (e) => {
    const k = e.target && e.target.closest ? e.target.closest('[data-pc]') : null;
    return k && body.contains(k) ? k : null;
  };
  if (!ctx.mini) {
    body.addEventListener('click', (e) => { const k = pcAt(e); if (k) select(k.dataset.pc); });
    body.addEventListener('keydown', (e) => {
      const k = pcAt(e);
      if (!k || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
      e.preventDefault();
      select(k.dataset.pc);
    });
  }

  return () => { dead = true; stop(); cancelAnimationFrame(frame); ro.disconnect(); };
}

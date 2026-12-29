// Battery: the tablet's charge in one of 8 styles (styles.js). Display only; the app's `battery` reply is polled
// while the widget is on screen, and the redraw each minute keeps the time words current.
import { pollWhileActive } from '../pc-shared.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const POLL_MS = 60000;
let mounted = 0; // gives each widget its own svg ids

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'ring';
  const idPrefix = 'bt' + mounted++ + '-';
  const root = el('div', 'w bt');
  const body = el('div', 'bt-body');
  cell.appendChild(root);
  const message = (text) => root.replaceChildren(el('div', 'w-muted', text));

  let dead = false;
  let battery = null; // the last reply drawn
  const render = () => {
    if (dead || !battery) return;
    if (body.parentNode !== root) root.replaceChildren(body);
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](battery, box, { now: Date.now(), idPrefix });
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); }); });
  ro.observe(cell);

  message('Loading…');
  const poll = async () => {
    let b;
    try { b = await ctx.bridge.call('battery'); } catch (e) {
      if (dead) return;
      battery = null;
      message('Battery unavailable');
      return;
    }
    if (dead) return;
    battery = b;
    render();
  };
  const stop = ctx.mini ? (poll(), () => {}) : pollWhileActive(ctx, POLL_MS, poll); // editor thumbnails draw once
  return () => { dead = true; stop(); cancelAnimationFrame(frame); ro.disconnect(); };
}

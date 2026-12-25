// Claude Code: subscription limits and open sessions in one of 11 styles (styles.js). Display only; data comes from
// the app (`pc.state`, docs/bridge.md) and the widget polls only while it is on screen. A page coming back keeps
// showing the last answer until the next one arrives.
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';
import { usageStale } from './format.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const POLL_MS = 2000;
let mounted = 0; // gives each widget its own svg ids

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'overview';
  const idPrefix = 'cc' + mounted++ + '-';
  const root = el('div', 'w cc');
  const body = el('div', 'cc-body');
  cell.appendChild(root);
  const message = (text) => root.replaceChildren(el('div', 'w-title', 'Claude Code'), el('div', 'w-muted', text));

  let dead = false;
  let claude = null; // the last {usage, sessions} drawn
  const render = () => {
    if (dead || !claude) return;
    if (body.parentNode !== root) root.replaceChildren(body);
    const now = Date.now();
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const view = { now, idPrefix, stale: !!claude.usage && usageStale(claude.usage, now), window: ctx.settings.window };
    const { html, charts } = STYLES[style](claude, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };
  const show = (state) => {
    const v = pcView(state);
    claude = v.kind === 'ok' && state.claude ? state.claude : null;
    if (claude) render();
    else message(v.kind !== 'ok' ? v.message : 'No data');
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); }); });
  ro.observe(cell);

  message('Loading…');
  let stop;
  const poll = async () => {
    try {
      const state = await ctx.bridge.call('pc.state', { claude: true });
      if (!dead) show(state);
    } catch (e) {
      if (dead) return;
      if (isBridgeUnavailable(e)) { stop?.(); message('Claude Code shows on the tablet'); return; } // a desktop browser: no app
      show({ online: false, error: 'PC unavailable' });
    }
  };
  stop = ctx.mini ? (poll(), () => {}) : pollWhileActive(ctx, POLL_MS, poll); // editor thumbnails draw once
  return () => { dead = true; stop(); cancelAnimationFrame(frame); ro.disconnect(); };
}

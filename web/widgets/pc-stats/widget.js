// PC stats in one of 9 styles (styles.js). Data comes from the app (`pc.state`, docs/bridge.md); the widget
// only polls while it is on screen.
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';
import { cpuNote } from './format.js';
import { STYLES, STYLE_NAMES } from './styles.js';

const POLL_MS = 2000;
let mounted = 0; // gives each widget its own gradient ids

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const root = el('div', 'w pcs');
  cell.appendChild(root);
  const settings = ctx.settings || {};
  const style = STYLE_NAMES.includes(settings.style) ? settings.style : 'gauges';
  const view = { cpuWarn: Number(settings.cpuTempWarn) || 85, gpuWarn: Number(settings.gpuTempWarn) || 80, name: '', idPrefix: 'pcs' + mounted++ + '-' };

  // The title only shows with a message: the styles draw their own header.
  const title = el('div', 'w-title', 'PC');
  const message = el('div', 'pcs-message w-muted', 'Loading…');
  const body = el('div', 'pcs-body');
  const note = el('div', 'pcs-note w-warn');
  root.append(title, message, body, note);
  body.hidden = true;

  let last = null; // the last pc.state, so a resize can redraw it
  let dead = false;

  const render = () => {
    if (dead || !last) return;
    const v = pcView(last);
    const s = v.kind === 'ok' ? last.stats : null;
    title.textContent = (v.kind === 'ok' && last.name) || 'PC';
    const text = v.kind === 'ok' && !s ? 'No data' : v.message || '';
    title.hidden = !!s;
    message.hidden = !text;
    message.textContent = text;
    body.hidden = !s;
    note.textContent = s ? cpuNote(s) : '';
    if (!s) return;
    view.name = last.name || '';
    const r = body.getBoundingClientRect(); // floored: a rounded-up clientWidth can overflow by a sub-pixel
    const box = { w: Math.floor(r.width), h: Math.floor(r.height), u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](s, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };

  let frame = 0;
  const ro = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
  ro.observe(cell);

  let stop = () => {};
  stop = pollWhileActive(ctx, POLL_MS, async () => {
    let state;
    try {
      state = await ctx.bridge.call('pc.state');
    } catch (e) {
      if (dead) return;
      if (isBridgeUnavailable(e)) {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stop();
        ro.disconnect();
        last = null;
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'PC Stats shows on the tablet'));
        return;
      }
      state = { online: false, error: 'PC unavailable' };
    }
    if (dead) return;
    last = state;
    render();
  });
  return () => {
    dead = true;
    stop();
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}

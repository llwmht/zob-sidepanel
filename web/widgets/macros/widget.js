// Shortcuts: the selected PC's macros in one of 8 styles (styles.js). A tap runs a macro; hold macros (isHold) need a
// 1 s hold that fills their ring. Data and actions go through the app (`pc.state`, `pc.action`, docs/bridge.md); the
// widget polls only while on screen, and the editor's thumbnails (ctx.mini) ask once and take no taps.
import { STYLES, STYLE_NAMES } from './styles.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 5000;
const HOLD_MS = 1000;
const FLASH_MS = 3000;
let mounted = 0; // gives each widget its own ids

/** Hold progress 0..1 and whether the hold is long enough to fire. */
export function holdState(startedAt, now) {
  const progress = Math.min(1, Math.max(0, (now - startedAt) / HOLD_MS));
  return { progress, fire: now - startedAt >= HOLD_MS };
}

/** Whether a point is inside a rect {left, top, right, bottom}. */
export function pointInRect(x, y, r) {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** What the keys are drawn from: the macros list and whether the mic is muted (pc.state's other fields change often). */
export function keyOf(state) {
  const macros = state && Array.isArray(state.macros) ? state.macros : [];
  return JSON.stringify([macros, !!(state && state.mic && state.mic.muted)]);
}

export { macroIcon } from './styles.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'grid';
  const view = { idPrefix: 'mac' + mounted++ + '-', pcName: '' };
  const root = el('div', 'w mac');
  const body = el('div', 'mac-body');
  const note = el('div', 'mac-note');
  note.hidden = true;
  cell.appendChild(root);
  const message = (text) => root.replaceChildren(el('div', 'w-title', 'Shortcuts'), el('div', 'w-muted', text));

  let dead = false;
  let state = null; // the last pc.state answer
  let drawn = null; // what the screen shows: keyOf, the pcView message and the PC name
  let hold = null; // the hold in progress: {key (the held element), id, startedAt, raf}
  let pending = false; // a redraw waits for the hold to end
  let flashTimer = 0;

  // A redraw replaces every key, so none happens while a hold runs: it waits for the hold to end.
  const render = () => {
    if (dead || !state) return;
    if (hold) { pending = true; return; }
    pending = false;
    const v = pcView(state);
    const macros = v.kind === 'ok' && Array.isArray(state.macros) ? state.macros.filter(Boolean) : [];
    if (!macros.length) { message(v.kind !== 'ok' ? v.message : 'No macros on this computer'); return; }
    if (body.parentNode !== root) root.replaceChildren(body, note);
    view.pcName = state.name || '';
    body.hidden = false;
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    // Less than a chip's height (4.2vmin) left beside the note: the note stands in for the keys for its 3 s.
    if (!note.hidden && box.h < 4.4 * box.u) { body.hidden = true; return; }
    const focused = body.contains(document.activeElement) ? document.activeElement.closest('[data-mac]') : null;
    body.innerHTML = STYLES[style](state, box, view).html;
    if (focused) [...body.querySelectorAll('[data-mac]')].find((k) => k.dataset.mac === focused.dataset.mac)?.focus();
  };
  let frame = 0;
  // Inactive (hidden page): forget what is drawn, so the first poll once active again redraws.
  const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); else drawn = null; }); };
  const ro = new ResizeObserver(redraw);
  ro.observe(cell);

  // Redrawn only when what it shows changes, so a poll never cuts a hold in progress.
  const show = (s) => {
    state = s;
    const next = JSON.stringify([keyOf(s), pcView(s).message || '', (s && s.name) || '']);
    if (next !== drawn) { drawn = next; render(); }
  };

  message('Loading…');
  let stop = () => {};
  const poll = async () => {
    try {
      const s = await ctx.bridge.call('pc.state');
      if (!dead) show(s);
    } catch (e) {
      if (dead) return;
      if (isBridgeUnavailable(e)) { stop(); message('Shortcuts show on the tablet'); return; } // a desktop browser: no app
      show({ online: false, error: 'PC unavailable' });
    }
  };
  stop = ctx.mini ? (poll(), () => {}) : pollWhileActive(ctx, POLL_MS, poll); // editor thumbnails draw once

  // The "Done" / error line under the style; the body shrinks for it, so it redraws.
  const flash = (text, bad) => {
    if (dead) return;
    note.textContent = text;
    note.classList.toggle('mac-bad', !!bad);
    note.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { note.hidden = true; redraw(); }, FLASH_MS);
    redraw();
  };
  const run = async (id) => {
    try {
      const r = await ctx.bridge.call('pc.action', { type: 'macro', id });
      if (r && r.ok) flash('Done'); else flash((r && r.error) || 'Failed', true);
    } catch (e) {
      flash(e && e.message ? e.message : String(e), true);
    }
    if (!dead) stop.now();
  };

  const endHold = () => {
    if (!hold) return;
    cancelAnimationFrame(hold.raf);
    hold.key.style.setProperty('--p', '0');
    hold = null;
    if (pending) redraw();
  };
  const holdFrame = () => {
    const h = holdState(hold.startedAt, Date.now());
    hold.key.style.setProperty('--p', String(h.progress));
    if (h.fire) { const { id } = hold; endHold(); run(id); return; }
    hold.raf = requestAnimationFrame(holdFrame);
  };
  const keyAt = (e) => {
    const k = e.target && e.target.closest ? e.target.closest('[data-mac]') : null;
    return k && body.contains(k) ? k : null;
  };
  // Pointer events cover mouse, touch and pen on Chrome 101; touch events are a fallback and `hold` keeps one press
  // from starting twice.
  const start = (e) => {
    const k = keyAt(e);
    if (!k || !k.hasAttribute('data-hold') || hold) return;
    e.preventDefault();
    // Touch pointers are captured implicitly by the pressed element (often the icon); release so pointerleave and
    // pointermove see the finger slide off.
    if (e.pointerId !== undefined && e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    hold = { key: k, id: k.dataset.mac, startedAt: Date.now(), raf: 0 };
    hold.raf = requestAnimationFrame(holdFrame);
  };
  const move = (e) => {
    const pt = e.touches && e.touches[0] ? e.touches[0] : e;
    if (hold && !pointInRect(pt.clientX, pt.clientY, hold.key.getBoundingClientRect())) endHold();
  };
  if (!ctx.mini) {
    body.addEventListener('pointerdown', start);
    body.addEventListener('touchstart', start, { passive: false });
    for (const t of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'keyup']) body.addEventListener(t, endHold);
    // pointerleave does not bubble: caught on the way down, and only the held key's own counts (not its icon's).
    body.addEventListener('pointerleave', (e) => { if (hold && e.target === hold.key) endHold(); }, true);
    body.addEventListener('pointermove', move);
    body.addEventListener('touchmove', move);
    body.addEventListener('contextmenu', (e) => { if (keyAt(e)) e.preventDefault(); });
    body.addEventListener('click', (e) => { const k = keyAt(e); if (k && !k.hasAttribute('data-hold')) run(k.dataset.mac); });
    body.addEventListener('keydown', (e) => {
      const k = keyAt(e);
      if (!k || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
      if (k.hasAttribute('data-hold')) start(e);
      else { e.preventDefault(); run(k.dataset.mac); }
    });
  }

  return () => { dead = true; stop(); endHold(); clearTimeout(flashTimer); cancelAnimationFrame(frame); ro.disconnect(); };
}

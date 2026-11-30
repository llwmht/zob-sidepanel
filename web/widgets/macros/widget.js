// Macros: a grid of the selected PC's macros. `confirm` ones need a 1 s hold (a ring fills).
// Data and actions go through the app (`pc.state`, `pc.action`, docs/bridge.md).
import { fitText } from '../fit.js';
import { icon, ICON_NAMES } from '../../shared/icons.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 5000;
const HOLD_MS = 1000;
const FLASH_MS = 3000;

// The agent's macro icon names that differ from the icon set's; any other name must be in the set.
const ALIASES = { app: 'pages', web: 'link', keys: 'keyboard', music: 'headphones' };
const GENERIC = 'keyboard';

/** Hold progress 0..1 and whether the hold is long enough to fire. */
export function holdState(startedAt, now) {
  const progress = Math.min(1, Math.max(0, (now - startedAt) / HOLD_MS));
  return { progress, fire: now - startedAt >= HOLD_MS };
}

/** Whether a point is inside a rect {left, top, right, bottom}. */
export function pointInRect(x, y, r) {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** The icon-set name for a macro's icon; unknown names get a keyboard. */
export function macroIcon(name) {
  const n = Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] : name;
  return ICON_NAMES.includes(n) ? n : GENERIC;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const root = el('div', 'w mac');
  cell.appendChild(root);
  const title = el('div', 'w-title', 'Shortcuts');
  const unfit = fitText(cell, root, 0.06, 2.2);
  const message = el('div', 'mac-message w-muted', 'Loading…');
  const grid = el('div', 'mac-grid');
  const note = el('div', 'mac-note');
  root.append(title, message, grid, note);

  let stop = () => {};
  let key = null; // the macros list the grid was built from
  let micBtn = null;
  let micGlyph = null;
  let flashTimer = null;
  let cancelHold = null;

  const flash = (text, bad) => {
    note.textContent = text;
    note.classList.toggle('mac-bad', !!bad);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { note.textContent = ''; }, FLASH_MS);
  };

  const run = async (m) => {
    try {
      const r = await ctx.bridge.call('pc.action', { type: 'macro', id: m.id });
      if (r && r.ok) flash('Done'); else flash((r && r.error) || 'Failed', true);
    } catch (e) {
      flash(e && e.message ? e.message : String(e), true);
    }
    stop.now();
  };

  // Pointer events cover mouse, touch and pen on Chrome 101; touch events are a fallback and the
  // `holding` flag keeps one press from starting twice.
  const attachHold = (b, m) => {
    let startedAt = 0;
    let raf = 0;
    let holding = false;
    const end = () => {
      if (!holding) return;
      holding = false;
      cancelAnimationFrame(raf);
      b.classList.remove('mac-holding');
      b.style.setProperty('--p', '0');
      cancelHold = null;
    };
    const frame = () => {
      const h = holdState(startedAt, Date.now());
      b.style.setProperty('--p', String(h.progress));
      if (h.fire) { end(); run(m); return; }
      raf = requestAnimationFrame(frame);
    };
    const start = (e) => {
      if (holding) return;
      e.preventDefault();
      // Touch pointers are captured implicitly; release so pointerleave/move can see the finger slide off.
      if (e.pointerId !== undefined && b.hasPointerCapture && b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
      holding = true;
      startedAt = Date.now();
      b.classList.add('mac-holding');
      cancelHold = end;
      raf = requestAnimationFrame(frame);
    };
    b.addEventListener('pointerdown', start);
    b.addEventListener('touchstart', start, { passive: false });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'touchend', 'touchcancel', 'keyup']) b.addEventListener(t, end);
    const move = (e) => {
      const pt = e.touches && e.touches[0] ? e.touches[0] : e;
      if (holding && !pointInRect(pt.clientX, pt.clientY, b.getBoundingClientRect())) end();
    };
    b.addEventListener('pointermove', move);
    b.addEventListener('touchmove', move);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
  };

  const build = (macros) => {
    if (cancelHold) cancelHold();
    grid.textContent = '';
    micBtn = null;
    micGlyph = null;
    for (const m of macros) {
      const b = el('button', 'w-key mac-btn' + (m.confirm ? ' mac-confirm is-hold' : ''));
      b.type = 'button';
      b.setAttribute('aria-label', m.name + (m.confirm ? ' (hold to run)' : ''));
      const g = el('span', 'w-key-glyph');
      g.innerHTML = icon(macroIcon(m.icon));
      b.append(g, el('span', 'mac-name', m.name));
      if (m.confirm) attachHold(b, m);
      else b.addEventListener('click', () => run(m));
      if (m.kind === 'micToggle') { micBtn = b; micGlyph = g; }
      grid.appendChild(b);
    }
  };

  const render = (state) => {
    const v = pcView(state);
    const macros = v.kind === 'ok' ? state.macros || [] : [];
    message.hidden = macros.length > 0;
    message.textContent = v.kind !== 'ok' ? v.message : 'No macros on this computer';
    // Rebuilt only when the list changes, so a poll never cancels a hold in progress.
    const next = JSON.stringify(macros);
    if (next !== key) { key = next; build(macros); }
    if (micBtn) {
      const muted = !!(state.mic && state.mic.muted);
      micBtn.classList.toggle('is-off', muted);
      micGlyph.innerHTML = icon(muted ? 'mic-off' : 'mic');
    }
  };

  stop = pollWhileActive(ctx, POLL_MS, async () => {
    try {
      render(await ctx.bridge.call('pc.state'));
    } catch (e) {
      if (isBridgeUnavailable(e)) {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stop();
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'Shortcuts show on the tablet'));
        return;
      }
      render({ online: false, error: 'PC unavailable' });
    }
  });
  return () => { stop(); if (cancelHold) cancelHold(); clearTimeout(flashTimer); unfit(); };
}

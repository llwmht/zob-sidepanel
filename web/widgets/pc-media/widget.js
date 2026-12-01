// PC Now Playing in one of 13 styles (styles.js): what the media panel of the selected computer shows, with controls
// and volume. Data comes from the app (`pc.state`, `pc.action`, `pc.cover`, docs/bridge.md), turned into the Spotify
// state the styles draw (asSpotify). Same render path as the Spotify widget, copied rather than shared so Spotify's
// behaviour does not move. The editor's thumbnails (ctx.mini) draw the sample bridge's answers once: no polling, no
// taps, no animation.
import { STYLES, STYLE_NAMES } from './styles.js';
import { asSpotify, knobDrag, PC_VIEW } from './format.js';
import { progressNow } from '../spotify/format.js';
import { coverColours, GREY } from '../spotify/colours.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 2000;
const TICK_MS = 1000;
const ERROR_MS = 5000;
const VOLUME_MS = 200;
const HOLD_ASK_MS = 1100; // the app caches pc.state for 1 s: an answer asked sooner may predate the action
const HOLD_MAX_MS = 5000;
const COLOUR_STYLES = ['ambient', 'bars', 'cassette', 'poster'];
// The styles that draw time or progress: redrawn each second while playing.
const TIMED = ['now', 'cover', 'ambient', 'vinyl', 'mini', 'bars', 'ring', 'cassette', 'poster', 'source', 'strip'];
const MEDIA_ACTIONS = ['play', 'pause', 'next', 'previous'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
let mounted = 0; // gives each widget its own ids

/** A tap's data-sp → the pc.action params, or null for what the PC cannot do (seek, shuffle…) and the drags. */
export function actionFor(sp) {
  return MEDIA_ACTIONS.includes(sp) ? { type: 'media', action: sp } : null;
}

/**
 * Whether what a tap shows ({at: tap time, doneAt: when pc.action answered, or null}) gives way: to a pc.state asked
 * (askedAt; null for a plain redraw) over 1.1 s after the PC took the action, or 5 s after the tap.
 */
export function holdEnds(hold, askedAt, now) {
  return (askedAt !== null && hold.doneAt !== null && askedAt - hold.doneAt > HOLD_ASK_MS) || now - hold.at >= HOLD_MAX_MS;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(cell, ctx) {
  const style = STYLE_NAMES.includes(ctx.settings.style) ? ctx.settings.style : 'now';
  const root = el('div', 'w sp');
  const body = el('div', 'sp-body');
  root.appendChild(body);
  cell.appendChild(root);
  const view = { ...PC_VIEW, colours: GREY, error: null, animMs: 0, reduceMotion: !!ctx.mini, idPrefix: 'pm' + mounted++ + '-' };

  let state = null; // the last pc.state answer
  let fetchedAt = 0;
  let coverVersion = null; // the version coverUrl shows or is loading
  let coverUrl = null; // a blob: URL: the data: URL can be MBs, and the styles redraw every second and drag frame
  let dead = false;
  let pressed = false; // a finger is down: a redraw now would swallow its tap
  let pending = false;
  let drag = null; // the volume slider or knob being dragged: {knob, r: its rect, sentAt}
  let dragVol = null;
  let flashTimer = 0;
  let stop = () => {}; // pollWhileActive's, once started
  let hold = null; // what the last taps show until the PC confirms it: {patch (media fields), title, at, doneAt}

  // The state shown: the last answer with what the taps changed on top, while it is still the track tapped.
  const shown = () => (hold && state && state.media && state.media.title === hold.title ? { ...state, media: { ...state.media, ...hold.patch } } : state);
  const media = () => { const st = shown(); return (pcView(st).kind === 'ok' && st.media) || null; };
  // Where the track is (s: Spotify-shaped): from the last answer, or from where a play/pause tap left it (positionAt).
  const position = (s, now) => progressNow(s, (hold && hold.patch.positionAt) || fetchedAt, now);

  const draw = () => {
    const now = Date.now();
    view.animMs = now;
    if (hold && holdEnds(hold, null, now)) hold = null;
    let s = asSpotify(shown(), coverUrl);
    if (s && s.track) s = { ...s, progressMs: position(s, now) };
    if (s && s.device && dragVol !== null) s = { ...s, device: { ...s.device, volumePercent: dragVol } };
    const box = { w: body.clientWidth, h: body.clientHeight, u: Math.min(innerWidth, innerHeight) / 100 };
    const { html, charts } = STYLES[style](s, box, view);
    body.innerHTML = html;
    // Measure every chart before writing any, so the layout is computed once.
    const sized = [...body.querySelectorAll('.mk-chart')].map((d) => [d, d.clientWidth, d.clientHeight]);
    for (const [d, w, h] of sized) {
      if (w && h) d.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${charts[d.dataset.c](w, h)}</svg>`;
    }
  };
  const render = () => {
    if (dead) return;
    if (pressed && !drag) { pending = true; return; }
    pending = false;
    draw();
  };
  let frame = 0;
  const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (ctx.active()) render(); }); };
  const ro = new ResizeObserver(redraw);
  ro.observe(cell);

  const flash = (text) => {
    if (dead) return;
    view.error = text || 'PC unavailable';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { view.error = null; render(); }, ERROR_MS);
    render();
  };
  const message = (e) => (e && e.message) || String(e);

  // The cover once per coverVersion; an answer for an older track is dropped. Its colours for the colour styles.
  const dropCover = () => { if (coverUrl) URL.revokeObjectURL(coverUrl); coverUrl = null; };
  const loadCover = async (v) => {
    coverVersion = v;
    dropCover();
    view.colours = GREY;
    if (!v) return;
    try {
      const data = await ctx.bridge.call('pc.cover', { v });
      if (dead || coverVersion !== v || !data) return;
      const blob = await (await fetch(data)).blob();
      if (dead || coverVersion !== v) return;
      coverUrl = URL.createObjectURL(blob);
      render();
      if (COLOUR_STYLES.includes(style)) {
        coverColours(coverUrl).then((c) => { if (!dead && coverVersion === v) { view.colours = c; render(); } });
      }
    } catch (e) { /* no cover is fine */ }
  };

  const poll = async () => {
    if (dead) return;
    const askedAt = Date.now();
    try {
      const s = await ctx.bridge.call('pc.state');
      if (dead) return;
      state = s;
      fetchedAt = Date.now();
      if (hold && holdEnds(hold, askedAt, fetchedAt)) hold = null;
      const m = media(), cv = (m && m.coverVersion) || null;
      if (cv !== coverVersion) loadCover(cv);
      render();
    } catch (e) {
      if (dead) return;
      if (isBridgeUnavailable(e)) {
        // A desktop browser: no app, so a placeholder.
        dead = true;
        stop();
        root.replaceChildren(el('div', 'sp-caption w-muted', 'PC Now Playing shows on the tablet'));
        return;
      }
      state = { online: false, error: 'PC unavailable' };
      render();
    }
  };

  if (ctx.mini) {
    poll();
    return () => { dead = true; cancelAnimationFrame(frame); ro.disconnect(); dropCover(); };
  }

  // A failed action shows for 5 s; the PC is asked again at once after any action. Resolves whether it worked.
  const send = (params) => ctx.bridge.call('pc.action', params).then(
    (r) => { if (r && r.ok === false) { flash(r.error || 'Failed'); return false; } return true; },
    (e) => { flash(message(e)); return false; },
  );
  // patch: the media fields the action changes, shown at once and held until the PC confirms them (holdEnds).
  const act = async (params, patch) => {
    let h = null;
    const m = media();
    if (patch && m) {
      h = hold = { patch: { ...(hold && hold.title === m.title && hold.patch), ...patch }, title: m.title, at: Date.now(), doneAt: null };
      render();
    }
    const ok = await send(params);
    if (h && hold === h) {
      if (ok) h.doneAt = Date.now();
      else { hold = null; render(); }
    }
    if (!dead) stop.now();
  };

  const onClick = (e) => {
    const t = e.target.closest('[data-sp]');
    const params = t && !dead && state ? actionFor(t.dataset.sp) : null;
    if (!params) return;
    const playing = params.action === 'play';
    if (!playing && params.action !== 'pause') { act(params); return; }
    // The progress stops, or moves on, from where it is shown.
    const s = asSpotify(shown()), at = Date.now();
    act(params, { playing, positionMs: s && s.track ? position(s, at) : 0, positionAt: at });
  };

  // Volume: the body keeps the pointer (the slider or knob is redrawn while it moves); sent at most every 200 ms, and
  // on release. The slider takes the pointer's x across its track, the knob the pointer's angle round its centre (its
  // middle sets nothing: knobDrag).
  const onMove = (e) => {
    if (!drag) return;
    const r = drag.r;
    dragVol = drag.knob
      ? knobDrag(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width, dragVol)
      : Math.round(clamp01((e.clientX - r.left) / r.width) * 100);
    redraw();
    if (dragVol !== null && Date.now() - drag.sentAt >= VOLUME_MS) {
      drag.sentAt = Date.now();
      send({ type: 'volume', percent: dragVol });
    }
  };
  const onDown = (e) => {
    pressed = true;
    const t = e.target.closest('[data-sp="volume"], [data-sp="knob"]'), m = media();
    if (!t || !m || typeof m.volume !== 'number') return;
    const knob = t.dataset.sp === 'knob';
    drag = { knob, r: (knob ? t : t.firstElementChild || t).getBoundingClientRect(), sentAt: 0 };
    body.setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onUp = () => {
    pressed = false;
    if (drag) {
      const percent = dragVol;
      drag = null;
      dragVol = null;
      if (percent !== null) act({ type: 'volume', percent }, { volume: percent });
    }
    if (pending) setTimeout(render); // after the click this release makes
  };
  body.addEventListener('click', onClick);
  body.addEventListener('pointerdown', onDown);
  body.addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp, true); // capture: nothing can stop it before the widget hears it
  addEventListener('pointercancel', onUp, true);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  view.reduceMotion = motion.matches;
  const onMotion = () => { view.reduceMotion = motion.matches; render(); };
  motion.addEventListener('change', onMotion);

  // The PC is asked every 2 s while the page is shown; between answers the progress moves each second. A hidden page
  // pauses the animations.
  const tick = () => {
    if (dead) return;
    const on = ctx.active(), m = media();
    root.classList.toggle('sp-paused', !on);
    if (on && m && m.playing && TIMED.includes(style)) render();
  };
  render();
  tick();
  stop = pollWhileActive(ctx, POLL_MS, poll);
  const timer = setInterval(tick, TICK_MS);
  return () => {
    dead = true;
    stop();
    clearInterval(timer);
    clearTimeout(flashTimer);
    cancelAnimationFrame(frame);
    ro.disconnect();
    dropCover();
    removeEventListener('pointerup', onUp, true);
    removeEventListener('pointercancel', onUp, true);
    motion.removeEventListener('change', onMotion);
  };
}

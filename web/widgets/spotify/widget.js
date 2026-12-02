// Spotify in one of 15 styles (styles.js), every control drawn working. Everything goes through the app (`spotify.*`,
// docs/bridge.md); the widget never sees a token. The editor's thumbnails (ctx.mini) draw the sample bridge's answers
// once: no polling, no taps, no animation.
import { STYLES, STYLE_NAMES } from './styles.js';
import { progressNow, serialized, nextRepeat, trackKey } from './format.js';
import { coverColours, GREY } from './colours.js';
import { isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 5000;
const LIST_MS = 30000;
const TICK_MS = 1000;
const ERROR_MS = 5000;
const VOLUME_MS = 300;
const LISTS_EVENT = 'spotify-lists';
// The lists each style draws, as [view field, bridge method].
const QUEUE = ['queue', 'spotify.queue'], RECENT = ['recent', 'spotify.recent'];
const LISTS = { queue: [QUEUE], upNext: [QUEUE], mosaic: [QUEUE, RECENT], recent: [RECENT], devices: [['devices', 'spotify.devices']] };
const LIKE_STYLES = ['cover', 'controls'];
const COLOUR_STYLES = ['ambient', 'bars', 'cassette', 'poster'];
// The styles that draw time or progress: redrawn each second while playing.
const TIMED = ['now', 'cover', 'ambient', 'vinyl', 'queue', 'mini', 'bars', 'ring', 'cassette', 'poster', 'upNext'];
const has = (l) => Array.isArray(l) && l.length > 0;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
let mounted = 0; // gives each widget its own ids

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
  const view = {
    queue: null, recent: null, devices: [], liked: null, colours: GREY, error: null, animMs: 0,
    reduceMotion: !!ctx.mini, idPrefix: 'sp' + mounted++ + '-',
  };

  let state = null;
  let fetchedAt = 0;
  let polledAt = 0;
  let listsAt = 0;
  let listRuns = 0;
  let key = null; // trackKey of the current track; null before the first answer
  let lastDeviceId = null;
  let dead = false;
  let pressed = false; // a finger is down: a redraw now would swallow its tap
  let pending = false;
  let drag = null; // the volume slider being dragged: {r: its track's rect, sentAt}
  let dragVol = null;
  let likeBusy = false;
  let flashTimer = 0;
  let taps = 0; // optimistic changes made so far

  const draw = () => {
    const now = Date.now();
    view.animMs = now;
    let s = state && { ...state, progressMs: progressNow(state, fetchedAt, now) };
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
    view.error = text === 'reconnect' ? 'Reconnect Spotify in Settings' : text || 'Spotify unavailable';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { view.error = null; render(); }, ERROR_MS);
    render();
  };
  const message = (e) => (e && e.message) || String(e);

  // A list's answer, 'reconnect' when the sign-in lacks its scope; other failures keep what is shown.
  const fetchList = async ([field, method], run) => {
    try {
      const v = await ctx.bridge.call(method);
      if (!dead && run === listRuns) view[field] = Array.isArray(v) ? v : [];
    } catch (e) {
      if (dead || run !== listRuns) return;
      if (message(e) === 'reconnect') view[field] = 'reconnect';
      else flash(message(e));
    }
  };
  // The queue changed: every Spotify widget reloads its lists, so Queue shows it at once.
  const listsChanged = () => dispatchEvent(new Event(LISTS_EVENT));
  const refreshLists = async () => {
    listsAt = Date.now();
    if (view.liked === 'reconnect') askLiked(); // the owner may have reconnected since
    if (!LISTS[style]) return;
    const run = ++listRuns;
    await Promise.all(LISTS[style].map((l) => fetchList(l, run)));
    if (run === listRuns) render();
  };

  const askLiked = () => {
    const t = state.track, k = key;
    if (!t || !t.id || !LIKE_STYLES.includes(style)) return;
    ctx.bridge.call('spotify.liked', { id: t.id }).then(
      (v) => { if (!dead && key === k) { view.liked = typeof v === 'boolean' ? v : null; render(); } },
      (e) => { if (!dead && key === k) { view.liked = message(e) === 'reconnect' ? 'reconnect' : null; render(); } },
    );
  };
  // A new track: whether it is liked, its cover's colours, the lists again.
  const onTrack = () => {
    const t = state.track, k = key;
    view.liked = null;
    askLiked();
    if (COLOUR_STYLES.includes(style)) {
      const url = t && t.imageUrl;
      view.colours = GREY;
      if (url) coverColours(url).then((c) => { if (!dead && key === k) { view.colours = c; render(); } });
    }
    if (state.connected) refreshLists();
  };

  const poll = serialized(async () => {
    if (dead) return;
    polledAt = Date.now();
    const at = taps;
    try {
      const s = await ctx.bridge.call('spotify.state');
      if (dead || at !== taps) return; // asked before a tap: it would undo what the tap shows (the tap polls again)
      state = s;
      fetchedAt = Date.now();
      if (s.device && s.device.id) lastDeviceId = s.device.id;
      const k = trackKey(s.track);
      if (k !== key) { key = k; onTrack(); }
      render();
    } catch (e) {
      if (dead) return;
      if (isBridgeUnavailable(e)) {
        // A desktop browser: no app, so a placeholder.
        dead = true;
        root.replaceChildren(el('div', 'sp-caption w-muted', 'Spotify shows on the tablet'));
        return;
      }
      flash('Spotify unavailable');
    }
  });

  if (ctx.mini) {
    poll();
    return () => { dead = true; cancelAnimationFrame(frame); ro.disconnect(); };
  }

  // Shown at once, before Spotify answers; the next state confirms or corrects it.
  const local = (patch) => {
    taps++;
    state = { ...state, progressMs: progressNow(state, fetchedAt, Date.now()), ...patch };
    fetchedAt = Date.now();
    render();
  };
  const act = async (method, params) => {
    try {
      await ctx.bridge.call(method, params);
    } catch (e) {
      if (!dead) flash(message(e));
    }
    await poll();
  };
  // Spotify cannot jump into the queue: skip forward n tracks, one call at a time so none is lost, then reload it.
  let skipping = false;
  const skip = async (n) => {
    if (skipping || !(n >= 1 && n <= 10)) return;
    skipping = true;
    try {
      for (let i = 0; i < n; i++) await ctx.bridge.call('spotify.next');
    } catch (e) {
      if (!dead) flash(message(e));
    } finally {
      skipping = false;
    }
    await poll();
    listsChanged();
  };
  const like = async () => {
    const id = state.track && state.track.id, k = key;
    if (likeBusy || !id || typeof view.liked !== 'boolean') return;
    likeBusy = true;
    const on = !view.liked;
    view.liked = on;
    render();
    try {
      await ctx.bridge.call('spotify.like', { id, on });
    } catch (e) {
      if (dead || key !== k) return;
      view.liked = message(e) === 'reconnect' ? 'reconnect' : !on;
      if (view.liked === 'reconnect') render(); else flash(message(e));
    } finally {
      likeBusy = false;
    }
  };

  const onClick = (e) => {
    const t = e.target.closest('[data-sp]');
    if (!t || dead || !state) return;
    const a = t.dataset.sp, track = state.track;
    if (a === 'play') {
      if (track) { local({ playing: true }); act('spotify.play'); }
      // Nothing playing: resume on the last device seen.
      else if (lastDeviceId) act('spotify.transfer', { deviceId: lastDeviceId, play: true });
      else act('spotify.play');
    } else if (a === 'pause') { local({ playing: false }); act('spotify.pause'); }
    else if (a === 'next' || a === 'previous') act('spotify.' + a);
    else if (a === 'shuffle') { const on = !state.shuffle; local({ shuffle: on }); act('spotify.shuffle', { on }); }
    else if (a === 'repeat') { const mode = nextRepeat(state.repeat); local({ repeat: mode }); act('spotify.repeat', { mode }); }
    else if (a === 'like') like();
    else if (a === 'seek') {
      if (!track || !track.durationMs) return;
      const r = t.getBoundingClientRect(), positionMs = Math.round(clamp01((e.clientX - r.left) / r.width) * track.durationMs);
      local({ progressMs: positionMs });
      act('spotify.seek', { positionMs });
    } else if (a.startsWith('device:')) act('spotify.transfer', { deviceId: a.slice(7), play: true }).then(refreshLists);
    else if (a.startsWith('recent:')) act('spotify.addToQueue', { uri: a.slice(7) }).then(listsChanged);
    else if (a.startsWith('skip:')) skip(Number(a.slice(5)));
    // volume: pointer events below
  };

  // Volume: the body keeps the pointer (the slider is redrawn while it moves); sent at most every 300 ms, and on release.
  const onMove = (e) => {
    if (!drag) return;
    dragVol = Math.round(clamp01((e.clientX - drag.r.left) / drag.r.width) * 100);
    redraw();
    if (Date.now() - drag.sentAt >= VOLUME_MS) {
      drag.sentAt = Date.now();
      ctx.bridge.call('spotify.volume', { percent: dragVol }).catch((err) => { if (!dead) flash(message(err)); });
    }
  };
  const onDown = (e) => {
    pressed = true;
    const t = e.target.closest('[data-sp="volume"]');
    if (!t || !state || !state.device || !state.device.supportsVolume) return;
    drag = { r: (t.firstElementChild || t).getBoundingClientRect(), sentAt: 0 };
    body.setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onUp = () => {
    pressed = false;
    if (drag) {
      const percent = dragVol;
      drag = null;
      dragVol = null;
      if (state && state.device) state = { ...state, device: { ...state.device, volumePercent: percent } };
      act('spotify.volume', { percent });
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
  addEventListener(LISTS_EVENT, refreshLists);

  // One timer, only while the page is shown: Spotify is asked every 5 s, the lists every 30 s; between answers the
  // progress moves each second. A hidden page pauses the animations.
  const tick = () => {
    if (dead) return;
    const on = ctx.active();
    root.classList.toggle('sp-paused', !on);
    if (!on) return;
    if (Date.now() - polledAt >= POLL_MS) poll();
    // Recent and Mosaic show the current track (as Mini and Now) only until their lists arrive.
    else if (state && state.playing && state.track && (TIMED.includes(style) || (style === 'recent' && view.recent === null)
      || (style === 'mosaic' && !has(view.queue) && !has(view.recent)))) render();
    if (state && state.connected && Date.now() - listsAt >= LIST_MS) refreshLists();
  };
  render();
  tick();
  const timer = setInterval(tick, TICK_MS);
  // Before the page shows: Spotify and the lists once if due (they render hidden), no progress or animations.
  const offWarm = ctx.onWarm?.(() => {
    if (Date.now() - polledAt >= POLL_MS) poll();
    if (state && state.connected && Date.now() - listsAt >= LIST_MS) refreshLists();
  });
  return () => {
    dead = true;
    offWarm?.();
    clearInterval(timer);
    clearTimeout(flashTimer);
    cancelAnimationFrame(frame);
    ro.disconnect();
    removeEventListener('pointerup', onUp, true);
    removeEventListener('pointercancel', onUp, true);
    motion.removeEventListener('change', onMotion);
    removeEventListener(LISTS_EVENT, refreshLists);
  };
}

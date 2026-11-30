// PC now playing: what the media panel of the selected computer shows, with controls and volume.
// Same layout as the Spotify widget; data comes from the app (`pc.state`, `pc.action`, `pc.cover`).
import { fitText } from '../fit.js';
import { icon } from '../../shared/icons.js';
import { formatMs, progressNow } from '../spotify/format.js';
import { pcView, pollWhileActive, isBridgeUnavailable } from '../pc-shared.js';

const POLL_MS = 2000;
const TICK_MS = 1000;
const VOLUME_THROTTLE_MS = 200;
const ERROR_MS = 5000;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(cls, iconName, label) {
  const b = el('button', 'sp-btn ' + cls);
  b.innerHTML = icon(iconName);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  return b;
}

export function mount(cell, ctx) {
  const root = el('div', 'w sp pm');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.075, 2.2);

  const top = el('div', 'sp-top');
  const cover = el('img', 'sp-cover');
  cover.alt = '';
  const info = el('div', 'sp-info');
  const title = el('div', 'sp-title');
  const artists = el('div', 'sp-artists w-muted');
  const app = el('div', 'pm-app w-muted');
  const bar = el('div', 'sp-bar');
  const fill = el('div', 'sp-fill');
  bar.appendChild(fill);
  const times = el('div', 'sp-times w-muted');
  const note = el('div', 'sp-note w-muted');
  info.append(title, artists, app, bar, times, note);
  top.append(cover, info);

  const controls = el('div', 'sp-controls');
  const prev = button('sp-prev', 'previous', 'Previous');
  const playPause = button('sp-play', 'play', 'Play');
  const next = button('sp-next', 'next', 'Next');
  const volume = el('input', 'sp-volume');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.setAttribute('aria-label', 'Volume');
  controls.append(prev, playPause, next, volume);
  root.append(top, controls);

  let state = null;
  let media = null;
  let fetchedAt = 0;
  let draggingVolume = false;
  let lastVolumeSent = 0;
  let flashTimer = null;
  let coverVersion = null; // the version `cover` shows or is loading
  let stop = () => {};
  let timer = 0;

  const showError = (text) => {
    note.textContent = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { note.textContent = ''; }, ERROR_MS);
  };

  const loadCover = async (v) => {
    coverVersion = v;
    cover.hidden = true;
    if (!v) return;
    try {
      const url = await ctx.bridge.call('pc.cover', { v });
      if (coverVersion !== v) return; // a newer track arrived meanwhile
      if (url) { cover.src = url; cover.hidden = false; }
    } catch (e) { /* no cover is fine */ }
  };

  const updateProgress = () => {
    if (!media) return;
    // The Spotify helper's shape: position, duration and whether it moves.
    const p = progressNow({ track: { durationMs: media.durationMs }, progressMs: media.positionMs, playing: media.playing }, fetchedAt, Date.now());
    fill.style.width = (media.durationMs ? (p / media.durationMs) * 100 : 0) + '%';
    times.textContent = formatMs(p) + (media.durationMs ? ' / ' + formatMs(media.durationMs) : '');
  };

  const render = () => {
    const v = pcView(state);
    media = v.kind === 'ok' ? state.media : null;
    const m = media;
    title.textContent = m ? m.title : v.kind === 'ok' ? 'Nothing playing on ' + (state.name || 'the PC') : v.message;
    title.classList.toggle('sp-message', !m);
    artists.textContent = m ? [m.artist, m.album].filter(Boolean).join(' · ') : '';
    app.textContent = m ? m.app || '' : '';
    bar.hidden = !m;
    times.hidden = !m;
    const cv = m ? m.coverVersion || null : null;
    if (cv !== coverVersion) loadCover(cv);
    controls.hidden = !m;
    prev.disabled = !(m && m.canPrevious);
    next.disabled = !(m && m.canNext);
    const playing = !!(m && m.playing);
    playPause.innerHTML = icon(playing ? 'pause' : 'play');
    playPause.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    volume.hidden = !(m && typeof m.volume === 'number');
    if (!volume.hidden && !draggingVolume) volume.value = String(m.volume);
    updateProgress();
  };

  const act = async (params) => {
    try {
      const r = await ctx.bridge.call('pc.action', params);
      if (r && r.ok === false) showError(r.error || 'Failed');
    } catch (e) {
      showError(e && e.message ? e.message : String(e));
    }
    stop.now();
  };

  prev.addEventListener('click', () => act({ type: 'media', action: 'previous' }));
  next.addEventListener('click', () => act({ type: 'media', action: 'next' }));
  playPause.addEventListener('click', () => act({ type: 'media', action: media && media.playing ? 'pause' : 'play' }));
  volume.addEventListener('pointerdown', () => { draggingVolume = true; });
  for (const t of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) volume.addEventListener(t, () => { draggingVolume = false; });
  volume.addEventListener('input', () => {
    if (Date.now() - lastVolumeSent < VOLUME_THROTTLE_MS) return;
    lastVolumeSent = Date.now();
    ctx.bridge.call('pc.action', { type: 'volume', percent: Number(volume.value) }).catch(() => {});
  });
  volume.addEventListener('change', () => {
    draggingVolume = false;
    lastVolumeSent = Date.now();
    act({ type: 'volume', percent: Number(volume.value) });
  });

  stop = pollWhileActive(ctx, POLL_MS, async () => {
    try {
      state = await ctx.bridge.call('pc.state');
      fetchedAt = Date.now();
      render();
    } catch (e) {
      if (isBridgeUnavailable(e)) {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stop();
        clearInterval(timer);
        root.textContent = '';
        root.appendChild(el('div', 'w-muted', 'PC Now Playing (shows on the device)'));
        return;
      }
      state = { online: false, error: 'PC unavailable' };
      render();
    }
  });
  timer = setInterval(() => { if (ctx.active()) updateProgress(); }, TICK_MS);
  render();
  return () => { stop(); clearInterval(timer); clearTimeout(flashTimer); unfit(); };
}

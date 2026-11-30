// Spotify now playing: cover, title, progress (touch to seek), controls, volume and the device playback
// goes to. Everything goes through the app (`spotify.*`, docs/bridge.md); the widget never sees a token.
import { fitText } from '../fit.js';
import { icon } from '../../shared/icons.js';
import { formatMs, progressNow, view, serialized } from './format.js';

const POLL_MS = 5000;
const TICK_MS = 1000;
const ERROR_MS = 5000;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(cls, text, label, iconName) {
  const b = el('button', 'sp-btn ' + cls, text);
  if (iconName) b.innerHTML = icon(iconName);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  return b;
}

export function mount(cell, ctx) {
  const root = el('div', 'w sp');
  cell.appendChild(root);
  const unfit = fitText(cell, root, 0.075, 2.2);

  // Built once; render() only changes text and visibility.
  const top = el('div', 'sp-top');
  const cover = el('img', 'sp-cover');
  cover.alt = '';
  const info = el('div', 'sp-info');
  const title = el('div', 'sp-title');
  const artists = el('div', 'sp-artists w-muted');
  const bar = el('div', 'sp-bar');
  const fill = el('div', 'sp-fill');
  bar.appendChild(fill);
  const times = el('div', 'sp-times w-muted');
  const note = el('div', 'sp-note w-muted');
  info.append(title, artists, bar, times, note);
  top.append(cover, info);

  const controls = el('div', 'sp-controls');
  const prev = button('sp-prev', '', 'Previous', 'previous');
  const playPause = button('sp-play', '', 'Play', 'play');
  const next = button('sp-next', '', 'Next', 'next');
  const volume = el('input', 'sp-volume');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.setAttribute('aria-label', 'Volume');
  controls.append(prev, playPause, next, volume);

  const deviceLine = button('sp-device', '', 'Choose a device');
  const list = el('div', 'sp-list');
  list.hidden = true;
  root.append(top, controls, deviceLine, list);

  let state = null;
  let fetchedAt = 0;
  let lastPoll = 0;
  let lastDeviceId = null;
  let draggingVolume = false;
  let flash = null;
  let flashTimer = null;
  let stopped = false;

  const showError = (text) => {
    flash = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flash = null; render(); }, ERROR_MS);
    render();
  };

  const render = () => {
    const v = view(state);
    const t = v.kind === 'track' ? state.track : null;
    title.textContent = t ? t.title : v.message;
    root.classList.toggle('sp-empty', !t);
    artists.textContent = t ? t.artists : '';
    bar.hidden = !t;
    times.hidden = !t;
    cover.hidden = !(t && t.imageUrl);
    if (t && t.imageUrl && cover.getAttribute('src') !== t.imageUrl) cover.src = t.imageUrl;
    note.textContent = flash || (t && state.error) || '';
    controls.hidden = v.kind === 'signin' || v.kind === 'loading';
    prev.hidden = next.hidden = !t;
    const playing = !!(state && state.playing && t);
    playPause.innerHTML = icon(playing ? 'pause' : 'play');
    playPause.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    const d = state && state.device;
    volume.hidden = !(d && d.supportsVolume && typeof d.volumePercent === 'number');
    if (!volume.hidden && !draggingVolume) volume.value = String(d.volumePercent);
    deviceLine.hidden = v.kind === 'signin' || v.kind === 'loading';
    deviceLine.innerHTML = icon('speaker');
    deviceLine.appendChild(el('span', '', d ? d.name : 'Choose a device'));
    updateProgress();
  };

  const updateProgress = () => {
    if (!state || !state.track) return;
    const p = progressNow(state, fetchedAt, Date.now());
    fill.style.width = (state.track.durationMs ? (p / state.track.durationMs) * 100 : 0) + '%';
    times.textContent = formatMs(p) + ' / ' + formatMs(state.track.durationMs);
  };

  const poll = serialized(async () => {
    if (stopped) return;
    lastPoll = Date.now();
    try {
      state = await ctx.bridge.call('spotify.state');
      fetchedAt = Date.now();
      if (state.device && state.device.id) lastDeviceId = state.device.id;
      render();
    } catch (e) {
      if (e && e.message === 'bridge unavailable') {
        // Editor preview in a desktop browser: no app, so a placeholder.
        stopped = true;
        root.textContent = '';
        root.appendChild(el('div', 'sp-caption w-muted', 'Spotify shows on the tablet'));
        return;
      }
      showError('Spotify unavailable');
    }
  });

  const act = async (method, params) => {
    try {
      await ctx.bridge.call(method, params);
    } catch (e) {
      showError(e && e.message ? e.message : String(e));
    }
    await poll();
  };

  const openList = async () => {
    list.textContent = '';
    list.appendChild(el('div', 'sp-list-title w-title', 'Play on'));
    list.hidden = false;
    let devices = [];
    try {
      devices = await ctx.bridge.call('spotify.devices');
    } catch (e) {
      list.appendChild(el('div', 'w-muted', e && e.message ? e.message : 'Spotify unavailable'));
    }
    if (devices.length === 0 && list.childNodes.length === 1) {
      list.appendChild(el('div', 'w-muted', 'No device found, open Spotify on a phone or computer'));
    }
    for (const d of devices) {
      const b = button('sp-list-item' + (d.active ? ' sp-active' : ''), d.name + ' · ' + d.type, 'Play on ' + d.name);
      b.addEventListener('click', () => { list.hidden = true; act('spotify.transfer', { deviceId: d.id, play: true }); });
      list.appendChild(b);
    }
    const close = button('sp-list-close', 'Close', 'Close the device list');
    close.addEventListener('click', () => { list.hidden = true; });
    list.appendChild(close);
  };

  prev.addEventListener('click', () => act('spotify.previous'));
  next.addEventListener('click', () => act('spotify.next'));
  playPause.addEventListener('click', () => {
    if (state && state.track) return act(state.playing ? 'spotify.pause' : 'spotify.play');
    // Nothing playing: resume on the last device seen, else let the owner pick one.
    if (lastDeviceId) return act('spotify.transfer', { deviceId: lastDeviceId, play: true });
    return openList();
  });
  bar.addEventListener('click', (e) => {
    if (!state || !state.track) return;
    const r = bar.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    act('spotify.seek', { positionMs: Math.round(f * state.track.durationMs) });
  });
  volume.addEventListener('pointerdown', () => { draggingVolume = true; });
  volume.addEventListener('change', () => {
    draggingVolume = false;
    act('spotify.volume', { percent: Number(volume.value) });
  });
  deviceLine.addEventListener('click', openList);

  render();
  // One timer: the bar moves every second; Spotify is asked every 5 s, only while the widget can be seen.
  const tick = () => {
    if (!ctx.active()) return;
    if (Date.now() - lastPoll >= POLL_MS) poll();
    else updateProgress();
  };
  tick();
  const timer = setInterval(tick, TICK_MS);
  return () => { stopped = true; clearInterval(timer); clearTimeout(flashTimer); unfit(); };
}

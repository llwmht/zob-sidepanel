// PC Now Playing's styles: the ten Spotify styles that need only the current track, fed by asSpotify (format.js), plus
// Volume, Source and Strip, ported from the PC object in protos/liquid-glass/pc-media.html. Same signature as the
// Spotify styles: (spotify-shaped state, body box {w, h, u}, view) → {html, charts}; controls come from the Spotify
// styles so taps carry the same data-sp, and the knob is data-sp="knob" (the widget turns its angle into a volume).
import { esc, textW } from '../draw.js';
import { formatMs } from '../spotify/format.js';
import { STYLES as SP, setup, out, fs, vm, ic, art, controls, playBtn, idle, errorOf, clamp, num, dur, pos, HEX } from '../spotify/styles.js';
import { PC_VIEW } from './format.js';

const acc = (view) => (HEX.test(view.accent) ? view.accent : PC_VIEW.accent);
const volOf = (s) => (s.device && s.device.supportsVolume && num(s.device.volumePercent) ? clamp(s.device.volumePercent, 0, 100) : null);
const sub = (t) => [t.artists, t.album].filter(Boolean).join(' · ');
// The second line: a failed action (view.error) or the state's error in orange, else `text` muted.
const secondLine = (s, view, text, size) => { const e = errorOf(s, view); return e ? ell(esc(e), size, 500, ';color:var(--orange)') : text ? ell(esc(text), size, 500, ';opacity:.6') : ''; };
// The same after the title on one line.
const tail = (s, view, text) => { const e = errorOf(s, view); return e ? `<span style="color:var(--orange);font-weight:500"> · ${esc(e)}</span>` : text ? `<span class="w-muted" style="font-weight:500"> · ${esc(text)}</span>` : ''; };
const ell = (text, size, weight, more = '') => `<span class="mk-ell" style="${fs(size)};font-weight:${weight};line-height:1.2;max-width:100%${more}">${text}</span>`;
// The controls that fit w x h vmin, else play/pause alone when it fits, else nothing; and the width they take.
function ctlOrPlay(s, view, v, w, h) {
  const c = w > 0 ? controls(s, view, v, w, h, false) : null;
  if (c) return c;
  return w >= 4.42 && h >= 4.42 ? { html: playBtn(s, 2.6), w: 4.42, h: 4.42 } : { html: '', w: 0, h: 0 };
}
// The progress as a thin line (no seeking on the PC); nothing for a live stream.
const bar = (s, h) => (dur(s.track) ? `<div style="height:${vm(h)};border-radius:99px;background:rgba(255,255,255,.18);overflow:hidden;flex:none;width:100%"><div style="height:100%;width:${((pos(s) / dur(s.track)) * 100).toFixed(1)}%;background:#fff"></div></div>` : '');

// A 270° volume knob S vmin wide: the arc in the accent, the % inside when it fits ("–" without a volume).
function knob(vol, S, col) {
  const r = 42, a0 = 135, sweep = 270, p = vol === null ? 0 : vol / 100;
  const pt = (deg) => [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)];
  const arc = (f) => { const [x0, y0] = pt(a0), [x1, y1] = pt(a0 + sweep * f); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${sweep * f > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const [kx, ky] = pt(a0 + sweep * p);
  const big = Math.max(2, S * 0.26), small = Math.max(2, big * 0.45), n = vol === null ? '–' : String(Math.round(vol));
  const room = S * 0.62, numFits = textW(vol === null ? n : '100', big) <= room; // '100': the label stays while dragging
  const pct = vol !== null && numFits && textW('100', big) + textW('%', small) <= room; // the % goes first when tight
  const fits = numFits;
  const label = fits ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05">
      <span style="${fs(big)};font-weight:300;letter-spacing:-.02em">${n}${!pct ? '' : `<span class="w-muted" style="${fs(small)};font-weight:500">%</span>`}</span>
      ${S >= 16 ? `<span class="w-muted" style="${fs(2)};font-weight:600">Volume</span>` : ''}</div>` : '';
  const svg = `<svg viewBox="0 0 100 100" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">
    <path d="${arc(1)}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="7" stroke-linecap="round"/>
    ${p > 0 ? `<path d="${arc(p)}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round"/>` : ''}
    ${vol === null ? '' : `<circle cx="${kx.toFixed(2)}" cy="${ky.toFixed(2)}" r="5.5" fill="#fff"/>`}</svg>`;
  const box = `position:relative;flex:none;width:${vm(S)};height:${vm(S)}`;
  return vol === null
    ? `<div style="${box};opacity:.6">${svg}${label}</div>`
    : `<div data-sp="knob" role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(vol)}" style="${box};touch-action:none;cursor:pointer">${svg}${label}</div>`;
}

// The ten Spotify styles by the same keys, in the manifest order, then the three PC ones.
const REUSED = ['now', 'cover', 'ambient', 'vinyl', 'controls', 'mini', 'bars', 'ring', 'cassette', 'poster'];

export const STYLES = {
  ...Object.fromEntries(REUSED.map((k) => [k, SP[k]])),

  // A big volume knob, the track beside it (wide) or under it, the controls when there is room.
  volume(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const t = s.track, vol = volOf(s), col = acc(view), app = s.device ? s.device.name : '';
    const second = [app, sub(t)].filter(Boolean).join(' · ');
    if (gh === 1) {
      const S = H * 0.95, ctl = gw >= 6 ? ctlOrPlay(s, view, 2.6, W - S - 2 - 16 - 1.4, H) : { html: '' };
      return out(`<div class="mk-row" style="flex:1;gap:2vmin;min-width:0">${knob(vol, S, col)}<span class="mk-ell" style="flex:1;${fs(2.4)};line-height:1.2"><span style="font-weight:600">${esc(t.title)}</span>${tail(s, view, app)}</span>${ctl.html}</div>`);
    }
    const side = W / H > 1.5;
    if (side) {
      const S = Math.min(H * 0.95, W * 0.45), colW = W - S - 3, textH = 2.8 * 1.2 + 0.6 + 2.4;
      const ctl = colW >= 22 ? controls(s, view, 3.4, colW, H - textH - 1, false) : null;
      return out(`<div class="mk-row" style="flex:1;gap:3vmin;min-width:0;min-height:0">${knob(vol, S, col)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:.6vmin">
        ${ell(esc(t.title), 2.8, 600)}${secondLine(s, view, second, 2)}${ctl ? `<div style="margin-top:.4vmin">${ctl.html}</div>` : ''}</div></div>`);
    }
    const textH = 2.4 * 1.2 + 0.6 + 2.4, ctl = gh >= 3 ? controls(s, view, 3, W, 5.1, false) : null;
    const S = Math.max(4.4, Math.min(W * 0.9, H - textH - 1.2 - (ctl ? ctl.h + 1.2 : 0)));
    return out(`<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.2vmin;min-height:0;min-width:0">${knob(vol, S, col)}
      <div style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:.6vmin;min-width:0;width:100%">${ell(esc(t.title), 2.4, 600)}${secondLine(s, view, second, 2)}</div>${ctl ? ctl.html : ''}</div>`);
  },

  // Which app plays, large, with the cover, title, progress with the volume, and the controls.
  source(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const t = s.track, vol = volOf(s), col = acc(view), app = (s.device && s.device.name) || 'PC', err = errorOf(s, view);
    if (gh === 1) {
      const size = clamp(H * 0.7, 2, 3.4), appW = Math.min(textW(app, size), W * 0.4);
      const ctl = gw >= 6 ? ctlOrPlay(s, view, 2.6, W - appW - 12 - 2 * 2, H) : { html: '' };
      return out(`<div class="mk-row" style="flex:1;gap:2vmin;min-width:0"><span class="mk-ell" style="${fs(size)};font-weight:300;flex:none;max-width:${vm(appW)}">${esc(app)}</span>${err ? `<span class="mk-ell" style="flex:1;${fs(2.2)};font-weight:500;color:var(--orange)">${esc(err)}</span>` : `<span class="mk-ell w-muted" style="flex:1;${fs(2.2)};font-weight:500">${esc(t.title)}</span>`}${ctl.html}</div>`);
    }
    const long = s.playing ? 'Playing on the PC' : 'Paused on the PC', head = textW(long, 2) + 3.4 <= W ? long : s.playing ? 'Playing' : 'Paused';
    const ctl = controls(s, view, gh >= 3 ? 3.6 : 2.8, W, gh >= 3 ? 6.12 : 4.76, false);
    const showSub = gh >= 3 && sub(t), thumbS = W >= 40 && H >= 38 ? Math.min(H * 0.28, 14) : 0;
    const rowH = Math.max(thumbS, 2.6 * 1.2 + (showSub ? 2.1 * 1.2 : 0)), progH = gh >= 3 ? 0.6 + 2.4 : 0;
    const children = 4 + (progH ? 2 : 0) + (ctl ? 1 : 0), rest = 2.4 + rowH + progH + (ctl ? ctl.h : 0) + 0.8 * (children - 1);
    const big = clamp(Math.min((W / textW(app, 1)) * 0.95, (H - rest) / 1.05), 2, 9);
    const full = dur(t) ? `${formatMs(pos(s))} / ${formatMs(dur(t))}` : 'Live', volW = vol === null ? 0 : 2 + 0.6 + textW('100%', 2) + 1.4;
    const showVol = volW > 0 && textW(full, 2) + volW <= W, times = textW(full, 2) + (showVol ? volW : 0) <= W ? full : formatMs(pos(s));
    const volText = !showVol ? '' : `<span class="mk-row" style="gap:.6vmin;flex:none">${ic('speaker', 2, 'currentColor')}<span>${Math.round(vol)}%</span></span>`;
    return out(`<div style="flex:1;display:flex;flex-direction:column;min-height:0;min-width:0;gap:.8vmin">
      <div class="mk-row" style="gap:1vmin;color:${err ? 'var(--orange)' : col};${fs(2)};font-weight:600;line-height:1.2;flex:none">${ic('computer', 2.4, err ? 'var(--orange)' : col)}<span class="mk-ell">${err ? esc(err) : head}</span></div>
      <div class="mk-ell" style="${fs(big)};font-weight:300;letter-spacing:-.02em;line-height:1.05;flex:none">${esc(app)}</div>
      <div class="mk-row" style="gap:1.6vmin;min-width:0;flex:none">${thumbS ? art(t, thumbS, 1.2) : ''}<div style="min-width:0;flex:1;display:flex;flex-direction:column">${ell(esc(t.title), 2.6, 600)}${showSub ? ell(esc(sub(t)), 2.1, 500, ';opacity:.6') : ''}</div></div>
      <div class="mk-fill"></div>
      ${progH ? `${bar(s, 0.6)}<div class="mk-row w-tertiary" style="${fs(2)};font-weight:600;line-height:1.2;white-space:nowrap;flex:none"><span>${times}</span><span class="mk-fill"></span>${volText}</div>` : ''}
      ${ctl ? `<div style="display:flex;justify-content:center;flex:none">${ctl.html}</div>` : ''}</div>`);
  },

  // One line for bands: cover, title, app · artist, controls, the volume; the progress as a hairline when 2 high.
  strip(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const t = s.track, vol = volOf(s), col = acc(view), app = s.device ? s.device.name : '', rows = gh >= 2;
    const second = [app, t.artists].filter(Boolean).join(' · ');
    const thumbS = gw >= 4 ? Math.min(rows ? 7 : 4.4, H) : 0, volW = gw >= 6 && vol !== null ? Math.min(22, W * 0.22) : 0;
    const gaps = (thumbS ? 1 : 0) + 1 + (volW ? 1 : 0), ctl = ctlOrPlay(s, view, 2.8, W - thumbS - 12 - volW - 1.8 * gaps, Math.min(H, 4.76));
    const text = rows
      ? `<div style="min-width:0;flex:1;display:flex;flex-direction:column">${ell(esc(t.title), 2.4, 600)}${secondLine(s, view, second, 2)}</div>`
      : `<span class="mk-ell" style="flex:1;${fs(2.4)};line-height:1.2"><span style="font-weight:600">${esc(t.title)}</span>${tail(s, view, second)}</span>`;
    const volBar = volW ? `<div class="mk-row" style="gap:.8vmin;flex:none;width:${vm(volW)}">${ic('speaker', 2.4, 'rgba(255,255,255,.7)')}<div data-sp="volume" style="flex:1;height:4.4vmin;display:flex;align-items:center;cursor:pointer;min-width:0"><div style="flex:1;height:.6vmin;border-radius:99px;background:rgba(255,255,255,.18)"><div style="height:100%;width:${vol.toFixed(1)}%;background:${col};border-radius:99px"></div></div></div></div>` : '';
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:1vmin;min-height:0;min-width:0">
      <div class="mk-row" style="gap:1.8vmin;min-width:0">${thumbS ? art(t, thumbS, 0.8, rows) : ''}${text}${ctl.html}${volBar}</div>${rows ? bar(s, 0.5) : ''}</div>`);
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

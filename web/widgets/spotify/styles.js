// The Spotify styles, ported from protos/liquid-glass/spotify.html. Each one takes the bridge's spotify.state, the body
// box {w, h, u} (px, u = 1vmin) and the view {queue, recent, devices, liked, colours, reduceMotion, idPrefix, error, now?},
// and returns an HTML string plus chart callbacks, as in Weather (none needed so far: everything is drawn in vmin).
// Controls carry data-sp for the widget to turn a tap into a bridge call; every target is at least 4.4vmin and a
// seekable bar is a 3vmin hit area around a thin line. Cover and Ambient need a position:relative body inside the pane
// padding (their backgrounds are inset by minus the padding); Vinyl and Bars need the sp-spin and sp-eq keyframes.
// Titles are never sized from textW (it underestimates CJK): they ellipsise.
import { esc, cells, textW } from '../draw.js';
import { formatMs, view as screen } from './format.js';
import { GREY } from './colours.js';

const GREEN = '#1ed760', DIM = 'rgba(255,255,255,.6)';
const HINT = 'Reconnect Spotify in Settings to see this';
const HINTS = [HINT, 'Reconnect Spotify in Settings', 'Reconnect Spotify'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const vm = (v) => `${v.toFixed(2)}vmin`;
const out = (html) => ({ html, charts: [] });
const setup = (box) => ({ ...box, ...cells(box), W: box.w / box.u, H: box.h / box.u });
// The first of the sentences that fits `avail` vmin at `size`, else the last.
const fitText = (list, avail, size) => list.find((s) => textW(s, size) <= avail) ?? list[list.length - 1];
const lines = (n) => `display:-webkit-box;-webkit-line-clamp:${n};-webkit-box-orient:vertical;overflow:hidden`;

const dur = (t) => (t && num(t.durationMs) && t.durationMs > 0 ? t.durationMs : 0);
const pos = (s) => clamp(num(s.progressMs) ? s.progressMs : 0, 0, dur(s.track));
const frac = (s) => (dur(s.track) ? pos(s) / dur(s.track) : 0);
const moving = (s, view) => !!s.playing && !view.reduceMotion;
const HEX = /^#[0-9a-f]{6}$/i;
const coloursOf = (view) => (Array.isArray(view.colours) && view.colours.length === 3 && view.colours.every((c) => HEX.test(c)) ? view.colours : GREY);

function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

function ago(iso, now) {
  const t = Date.parse(iso);
  if (!num(t)) return '';
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
}

const ICONS = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>',
  next: '<path d="M6 5l9 7-9 7zM16 5h2.5v14H16z" fill="currentColor"/>', previous: '<path d="M18 5l-9 7 9 7zM5.5 5H8v14H5.5z" fill="currentColor"/>',
  shuffle: '<path d="M4 7h3c3 0 5 10 8 10h4M4 17h3c1.4 0 2.5-1.8 3.4-3.8M14.6 9.8C15.5 8.1 16.6 7 18 7h1M17 4l3 3-3 3M17 14l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  repeat: '<path d="M5 10V8a2 2 0 0 1 2-2h11l-3-3M19 14v2a2 2 0 0 1-2 2H6l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  note: '<path d="M9 17.5V6l10-2v11.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="6.6" cy="17.5" r="2.4" fill="currentColor"/><circle cx="16.6" cy="15.5" r="2.4" fill="currentColor"/>',
};
ICONS.liked = ICONS.heart.replace('fill="none"', 'fill="currentColor"');
ICONS.repeatOne = ICONS.repeat + '<circle cx="12" cy="12" r="2" fill="currentColor"/>';
const ic = (n, v, col = 'currentColor') => `<svg viewBox="0 0 24 24" aria-hidden="true" style="flex:none;display:block;width:${vm(v)};height:${vm(v)};color:${col}">${ICONS[n]}</svg>`;

// The cover at v vmin: the real image, else a neutral square with a music note.
function art(t, v, r = 1.2, shadow = true) {
  const box = `flex:none;width:${vm(v)};height:${vm(v)};border-radius:${r}vmin;${shadow ? 'box-shadow:0 .8vmin 2.4vmin rgba(0,0,0,.45);' : ''}`;
  if (t && t.imageUrl) return `<img src="${esc(t.imageUrl)}" alt="" style="${box}display:block;object-fit:cover">`;
  return `<div style="${box}background:linear-gradient(135deg,#3a3a3c,#1c1c1e);display:flex;align-items:center;justify-content:center;color:rgba(235,235,245,.5)">${ic('note', v * 0.5)}</div>`;
}
// The cover over the whole cell, under the pane padding.
const BLEED = 'position:absolute;inset:calc(var(--pane-pad) * -1)';
const fullArt = (t, v) => (t && t.imageUrl
  ? `<img src="${esc(t.imageUrl)}" alt="" style="${BLEED};width:calc(100% + var(--pane-pad) * 2);height:calc(100% + var(--pane-pad) * 2);object-fit:cover;display:block">`
  : `<div style="${BLEED};background:linear-gradient(135deg,#3a3a3c,#1c1c1e);display:flex;align-items:center;justify-content:center;color:rgba(235,235,245,.35)">${ic('note', v)}</div>`);

const RESET = 'padding:0;margin:0;border:0;background:none;color:inherit;font:inherit;text-shadow:inherit;text-align:left;cursor:pointer';
const LABEL = { play: 'Play', pause: 'Pause', next: 'Next', previous: 'Previous', shuffle: 'Shuffle', repeat: 'Repeat', like: 'Like' };
// The tap target around an icon of v vmin: at least 4.4vmin; a primary icon sits in a white disc.
const target = (v, primary) => Math.max(4.4, primary ? v * 1.7 : v * 1.3);
function btn(icon, action, v, o = {}) {
  const T = target(v, o.primary);
  const inner = o.primary
    ? `<span style="width:${vm(v * 1.7)};height:${vm(v * 1.7)};border-radius:50%;background:#fff;color:#000;display:flex;align-items:center;justify-content:center">${ic(icon, v)}</span>`
    : ic(icon, v, o.col || '#fff');
  return `<button type="button" data-sp="${action}" aria-label="${o.label || LABEL[action]}"${o.pressed !== undefined ? ` aria-pressed="${o.pressed}"` : ''} style="${RESET};flex:none;width:${vm(T)};height:${vm(T)};display:flex;align-items:center;justify-content:center">${inner}</button>`;
}
const playBtn = (s, v) => btn(s.playing ? 'pause' : 'play', s.playing ? 'pause' : 'play', v, { primary: true });
// A tappable block (a Recent track) when there is an action, else a plain one.
const tap = (action, inner, style) => (action
  ? `<button type="button" data-sp="${esc(action)}" style="${RESET};${style}">${inner}</button>`
  : `<div style="${style}">${inner}</div>`);

// Shuffle, previous, play or pause, next, repeat for icons of v vmin: the row's width and height in vmin.
const ctlW = (v, extras) => target(v, true) + 2 * target(v) + (extras ? 2 * target(v * 0.75) : 0) + (extras ? 4 : 2) * v * 0.3;
// The largest icons up to v that fit w x h vmin, without shuffle and repeat when they do not fit; null when nothing fits.
function controls(s, v, w, h, extras) {
  v = Math.min(v, Math.max(2, h / 1.7));
  if (extras && ctlW(2, true) > w) extras = false;
  while (v > 2 && ctlW(v, extras) > w) v -= 0.1;
  if (ctlW(v, extras) > w || target(v, true) > h + 0.01) return null;
  const rep = s.repeat === 'track' ? 'repeatOne' : 'repeat', on = (x) => (x ? GREEN : DIM);
  const html = `<div class="mk-row" style="justify-content:center;gap:${vm(v * 0.3)};flex:none">${extras ? btn('shuffle', 'shuffle', v * 0.75, { col: on(s.shuffle), pressed: !!s.shuffle }) : ''}${btn('previous', 'previous', v)}${playBtn(s, v)}${btn('next', 'next', v)}${extras ? btn(rep, 'repeat', v * 0.75, { col: on(s.repeat && s.repeat !== 'off'), label: s.repeat === 'track' ? 'Repeat one' : 'Repeat', pressed: !!(s.repeat && s.repeat !== 'off') }) : ''}</div>`;
  return { html, w: ctlW(v, extras), h: target(v, true) };
}
const likeBtn = (s, view, v) => (typeof view.liked === 'boolean' && s.track.id
  ? btn(view.liked ? 'liked' : 'heart', 'like', v, { col: view.liked ? GREEN : DIM, label: view.liked ? 'Remove from Liked Songs' : 'Save to Liked Songs', pressed: view.liked })
  : '');

// The progress line: a 3vmin seek area around a line `line` vmin thick, the times under it when asked (2.4vmin).
const PH = (times) => 3 + (times ? 2.4 : 0);
function progress(s, o = {}) {
  const bar = `<div data-sp="seek" style="height:3vmin;display:flex;align-items:center;cursor:pointer;flex:none;width:100%"><div style="position:relative;flex:1;height:${o.line || 0.7}vmin;border-radius:99px;background:rgba(255,255,255,.2)"><i style="position:absolute;left:0;top:0;bottom:0;width:${(frac(s) * 100).toFixed(1)}%;border-radius:99px;background:${o.col || '#fff'}"></i></div></div>`;
  const times = o.times ? `<div class="mk-row w-tertiary" style="${fs(2)};font-weight:600;line-height:1.2;white-space:nowrap"><span>${formatMs(pos(s))}</span><span class="mk-fill"></span><span>−${formatMs(dur(s.track) - pos(s))}</span></div>` : '';
  return `<div style="display:flex;flex-direction:column;width:100%;flex:none;min-width:0${o.more || ''}">${bar}${times}</div>`;
}

// The title, and under it the artist (and album) or the error; TH is its height in vmin.
const subSize = (big) => Math.max(2, big * 0.7);
const TH = (big) => big * 1.2 + subSize(big) * 1.2 + 0.2;
const errorOf = (s, view) => (view.error && view.error !== 'reconnect' ? view.error : s.error || '');
function titles(s, view, big, o = {}) {
  const t = s.track, err = errorOf(s, view), sz = subSize(big);
  const second = err
    ? `<span class="mk-ell" style="${fs(sz)};font-weight:500;line-height:1.2;max-width:100%;color:var(--orange)">${esc(err)}</span>`
    : `<span class="mk-ell w-muted" style="${fs(sz)};font-weight:500;line-height:1.2;max-width:100%${o.col ? `;color:${o.col}` : ''}">${esc(t.artists || '')}${o.album && t.album ? ` · ${esc(t.album)}` : ''}</span>`;
  return `<div style="display:flex;flex-direction:column;min-width:0;max-width:100%;gap:.2vmin${o.center ? ';align-items:center;text-align:center' : ''}${o.more || ''}"><span class="mk-ell" style="${fs(big)};font-weight:600;line-height:1.2;max-width:100%">${esc(t.title || '')}</span>${second}</div>`;
}
// The title and the artist (or the error) on one line.
function oneLine(s, view, size = 2.4) {
  const err = errorOf(s, view), t = s.track;
  return `<span class="mk-ell" style="flex:1;${fs(size)};line-height:1.2"><span style="font-weight:600">${esc(t.title || '')}</span>${err ? `<span style="color:var(--orange);font-weight:500"> · ${esc(err)}</span>`
    : t.artists ? `<span class="w-muted" style="font-weight:500"> · ${esc(t.artists)}</span>` : ''}</span>`;
}
const deviceLine = (s) => (s.device && s.device.name
  ? `<div class="mk-row" style="${fs(2)};font-weight:600;gap:.8vmin;color:${GREEN};min-width:0;line-height:1.2">${ic('speaker', 2.4, GREEN)}<span class="mk-ell">${esc(s.device.name)}</span></div>` : '');

// One cell high: the lead (the cover by default), the title and artist, then the controls or play/pause when they fit.
function line1(c, s, view, kind = 'ctl', lead) {
  const L = lead ?? art(s.track, Math.min(c.H, 4.4), 0.8, false), rest = c.W - 4.4 - 1.4;
  const ctl = kind === 'ctl' && rest - ctlW(2.6, false) - 1.4 >= 12 ? controls(s, 2.6, ctlW(2.6, false), c.H, false) : null;
  const right = ctl ? ctl.html : kind !== 'none' && rest - 4.42 - 1.4 >= 8 ? playBtn(s, 2.6) : '';
  return `<div class="mk-row" style="flex:1;gap:1.4vmin;position:relative;min-width:0">${L}${oneLine(s, view)}${right}</div>`;
}

// Not signed in, loading or nothing playing: a note, the message, the last device and play (which resumes there).
function idle(c, s, view) {
  const connected = !!(s && s.connected), msg = (connected && errorOf(s, view)) || screen(s).message;
  const short = (avail, size) => (s && !s.connected && !s.error ? fitText(['Connect Spotify in Settings on the tablet', 'Connect Spotify in Settings', 'Connect Spotify'], avail, size) : msg);
  const play = connected ? btn('play', 'play', 2.6, { primary: true }) : '';
  const dev = connected && s.device && s.device.name ? s.device.name : '';
  if (c.gh === 1) {
    const text = short(c.W - 4.4 - 1.4 - (play ? 5.8 : 0), 2.2);
    return out(`<div class="mk-row" style="flex:1;gap:1.4vmin;min-width:0">${art(null, Math.min(c.H, 4.4), 0.8, false)}<span class="mk-ell w-muted" style="flex:1;${fs(2.2)};font-weight:500">${esc(text)}</span>${play}</div>`);
  }
  const lead = Math.min(c.W * 0.35, c.H - 17, 14);
  return out(`<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1vmin;min-height:0;text-align:center">
    ${lead >= 5 ? art(null, lead) : ''}<span class="w-muted" style="${fs(2.2)};font-weight:500;line-height:1.2;max-width:100%;${lines(2)}">${esc(short(c.W * 2, 2.2))}</span>
    ${dev ? `<span class="mk-ell w-tertiary" style="${fs(2)};font-weight:500;max-width:100%">${esc(dev)}</span>` : ''}${play}</div>`);
}

// A line or a few for a list that cannot show (queue or recent loading, empty or needing a reconnect).
const listNote = (text, size = 2.2) => `<span class="w-muted" style="${fs(size)};font-weight:500;line-height:1.2;${lines(3)}">${esc(text)}</span>`;

export const STYLES = {
  // Cover, titles, progress with times, controls (shuffle and repeat when 6 wide), the device when tall. Strip: one row.
  now(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    if (gh === 1) return out(line1(c, s, view));
    if (gh === 2) {
      const cv = Math.min(H * 0.95, W * 0.38), rest = W - cv - 2, ctl = gw >= 4 ? controls(s, 3.4, rest - 18, H, false) : null;
      return out(`<div class="mk-row" style="flex:1;gap:2vmin;min-width:0">${art(s.track, cv)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1vmin">${titles(s, view, gw >= 5 ? 2.8 : 2.2)}${progress(s, { times: gw >= 5 })}</div>${ctl ? ctl.html : ''}</div>`);
    }
    if (W / H > 1.3) {
      const cv = Math.min(H * (gh >= 4 ? 0.78 : 0.62), W * 0.4), colW = W - cv - 2.6, dev = gh >= 4 ? deviceLine(s) : '';
      const ctl = controls(s, 4, colW, 6.8, gw >= 6);
      return out(`<div class="mk-row" style="gap:2.6vmin;flex:1;min-width:0">${art(s.track, cv)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1.4vmin">${titles(s, view, 3.4, { album: gw >= 8 })}${progress(s, { times: true })}${ctl ? ctl.html : ''}${dev}</div></div>`);
    }
    const ctl = controls(s, 3.4, W, 5.8, false), rest = TH(2.8) + 1 + PH(true) + (ctl ? ctl.h + 1 : 0);
    const cv = Math.min(W, H * 0.5, H - rest - 1.4 - 0.5);
    return out(`${cv >= 6 ? `<div style="display:flex;justify-content:center;margin-bottom:1.4vmin">${art(s.track, cv)}</div>` : ''}${titles(s, view, 2.8)}${progress(s, { times: true, more: ';margin-top:1vmin' })}
      ${ctl ? `<div style="margin-top:auto;display:flex;justify-content:center">${ctl.html}</div>` : ''}`);
  },

  // The cover fills the cell under a dark fade; titles and a thin progress over it, controls and like from 3x3.
  cover(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const bg = `${fullArt(s.track, Math.min(W, H) * 0.4)}<div style="${BLEED};background:linear-gradient(180deg,rgba(0,0,0,0) 35%,rgba(0,0,0,.75) 100%)"></div>`;
    if (gh === 1) return out(`${bg}${line1(c, s, view, 'play', '')}`);
    let foot = '';
    if (gh >= 3 && gw >= 3) {
      const like = likeBtn(s, view, 3), ctl = controls(s, 3.2, W - (like ? 6 : 0), 5.44, false);
      foot = ctl ? `<div class="mk-row">${ctl.html}<span class="mk-fill"></span>${like}</div>` : '';
    }
    return out(`${bg}<div style="position:relative;margin-top:auto;display:flex;flex-direction:column;gap:1vmin;min-width:0">${titles(s, view, gh <= 2 ? 2.6 : 3.6)}${progress(s, { line: 0.5 })}${foot}</div>`);
  },

  // The cell tinted by the cover's colours; the cover small, the titles large, progress and controls.
  ambient(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const [c0, c1] = coloursOf(view);
    const bg = `<div style="${BLEED};background:radial-gradient(120% 120% at 0% 0%,${c0}cc,transparent 60%),radial-gradient(120% 120% at 100% 100%,${c1}cc,transparent 60%),#111"></div>`;
    if (gh === 1) return out(`${bg}${line1(c, s, view, 'play')}`);
    if (gh === 2) {
      return out(`${bg}<div class="mk-row" style="position:relative;flex:1;gap:2vmin;min-width:0">${art(s.track, Math.min(H * 0.85, W * 0.35))}${titles(s, view, gw >= 5 ? 3 : 2.3, { more: ';flex:1' })}${gw >= 4 ? playBtn(s, 3.2) : ''}</div>`);
    }
    const big = gw >= 6 ? 5 : 3.4, ctl = controls(s, 3.6, W, 6.12, gw >= 4);
    const rest = TH(big) + 1.4 + PH(gw >= 4) + (ctl ? 1.4 + ctl.h : 0), cv = Math.min(Math.min(W, H) * 0.32, H - rest - 1.4);
    return out(`${bg}<div style="position:relative;display:flex;flex-direction:column;flex:1;gap:1.4vmin;min-height:0;min-width:0">${cv >= 5 ? art(s.track, cv) : ''}
      ${titles(s, view, big, { album: gw >= 6, more: ';margin-top:auto' })}${progress(s, { times: gw >= 4 })}${ctl ? ctl.html : ''}</div>`);
  },

  // A record that turns while playing, the cover as its label; titles, progress and controls beside or under it.
  vinyl(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const rec = (S) => `<div${moving(s, view) ? ' class="sp-spin"' : ''} style="flex:none;width:${vm(S)};height:${vm(S)};border-radius:50%;position:relative;box-shadow:0 .8vmin 2.4vmin rgba(0,0,0,.45);background:conic-gradient(from 300deg,transparent,rgba(255,255,255,.14) 8%,transparent 16%),repeating-radial-gradient(circle closest-side,transparent 0 2.4%,rgba(255,255,255,.07) 2.4% 3%),radial-gradient(circle closest-side,#1a1a1a 30%,#050505)">
      <div style="position:absolute;left:32%;top:32%;width:36%;height:36%;border-radius:50%;overflow:hidden">${art(s.track, S * 0.36, 0, false)}</div><i style="position:absolute;left:48.5%;top:48.5%;width:3%;height:3%;border-radius:50%;background:#000"></i></div>`;
    if (gh === 1) return out(line1(c, s, view, 'play', rec(Math.min(H, 4.4))));
    if (W / H > 1.4) {
      const S = Math.min(H * 0.95, W * 0.45), ctl = gh >= 3 ? controls(s, 3.6, W - S - 3, 6.12, true) : null;
      return out(`<div class="mk-row" style="flex:1;gap:3vmin;min-width:0">${rec(S)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1.2vmin">${titles(s, view, gh <= 2 ? 2.6 : 3.4, { album: gw >= 8 })}${progress(s, { times: gh >= 3 })}${ctl ? ctl.html : ''}</div></div>`);
    }
    const foot = Math.max(TH(2.6), 5.1), withBar = H - foot - 1 - PH(false) - 1 >= 8, S = Math.min(W, H - foot - 1 - (withBar ? PH(false) + 1 : 0));
    return out(`<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0;margin-bottom:1vmin">${rec(S)}</div><div class="mk-row" style="gap:1.4vmin;min-width:0">${titles(s, view, 2.6, { more: ';flex:1' })}${playBtn(s, 3)}</div>${withBar ? progress(s, { more: ';margin-top:1vmin' }) : ''}`);
  },

  // What plays, then what comes next as many as fit. Strip: Now, Next, Then. Rows are not tappable (Spotify
  // cannot jump into the queue without dropping it).
  queue(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const q = view.queue, list = Array.isArray(q) ? q : [];
    const note = q === 'reconnect' ? HINT : Array.isArray(q) && !q.length ? 'Queue is empty' : '';
    const item = (t, cv, d) => `<div class="mk-row" style="gap:1.4vmin;min-width:0">${art(t, cv, 0.8)}<div style="flex:1;display:flex;flex-direction:column;min-width:0"><span class="mk-ell" style="${fs(2.2)};font-weight:600;line-height:1.2">${esc(t.title || '')}</span><span class="mk-ell w-tertiary" style="${fs(2)};font-weight:500;line-height:1.2">${esc(t.artists || '')}</span></div>${d && dur(t) ? `<span class="w-tertiary" style="${fs(2)};font-weight:500;white-space:nowrap">${formatMs(dur(t))}</span>` : ''}</div>`;
    if (gh === 1) {
      const next = W >= 50 && (list[0] || note);
      const nx = !next ? '' : list[0] ? `<span class="mk-ell" style="flex:1;${fs(2.2)};font-weight:600"><span class="w-tertiary">Next </span>${esc(list[0].title || '')}</span>`
        : `<span class="mk-ell w-muted" style="flex:1;${fs(2.2)};font-weight:500">${esc(note === HINT ? fitText(HINTS, W / 2 - 2, 2.2) : note)}</span>`;
      return out(`<div class="mk-row" style="flex:1;gap:1.4vmin;min-width:0">${art(s.track, Math.min(H, 4.4), 0.8, false)}${oneLine(s, view)}${nx}</div>`);
    }
    if (gh === 2) {
      const k = clamp(Math.floor(W / 28), note && W >= 30 ? 2 : 1, 4), cv = Math.min(H * 0.55, H - 3.4, (W - 2 * (k - 1)) / k * 0.35);
      const head = (i) => `<span style="${fs(2)};font-weight:600;line-height:1.2;color:${i ? 'var(--label-3)' : GREEN}">${i ? (i === 1 ? 'Next' : 'Then') : 'Now'}</span>`;
      const cols = [s.track, ...list].slice(0, k).map((t, i) => `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:.4vmin">${head(i)}${item(t, cv, gw >= 4)}</div>`);
      if (note && cols.length < k) cols.push(`<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:.4vmin">${head(1)}${listNote(note, 2)}</div>`);
      return out(`<div class="mk-row" style="flex:1;gap:2vmin;min-width:0">${cols.join('')}</div>`);
    }
    const k = Math.floor((H - 8.7 - 4.6) / 7.4), shown = list.slice(0, Math.max(0, k));
    const rest = note ? listNote(note) : shown.length ? shown.map((t) => item(t, 4.6, gw >= 4)).join('') : '';
    return out(`<div class="mk-row" style="gap:1.4vmin;min-width:0">${art(s.track, 8)}<div style="flex:1;min-width:0;display:flex;flex-direction:column">${titles(s, view, 2.6)}${progress(s)}</div>${gw >= 3 ? playBtn(s, 3) : ''}</div>
      ${rest ? `<div class="w-muted" style="${fs(2.3)};font-weight:600;margin:1.4vmin 0 .4vmin;line-height:1.2">Next up</div><div style="flex:1;display:flex;flex-direction:column;justify-content:${note ? 'flex-start' : 'space-between'};min-height:0">${rest}</div>` : ''}`);
  },

  // Big touch targets: shuffle, previous, play, next, repeat; like and the device when roomy, volume when tall.
  controls(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    if (gh === 1) {
      const ctl = controls(s, 2.6, W, H, false), room = !ctl || W - ctl.w - 1.4 >= 14;
      return out(`<div class="mk-row" style="flex:1;gap:1.4vmin;min-width:0">${room ? oneLine(s, view) : '<span class="mk-fill"></span>'}${ctl ? ctl.html : ''}${room ? '' : '<span class="mk-fill"></span>'}</div>`);
    }
    if (gh === 2) {
      const named = gw >= 5, ctl = controls(s, Math.min(H * 0.3, W / (gw >= 6 ? 12 : 7)), W - (named ? 22 : 0), H, gw >= 6);
      return out(`<div class="mk-row" style="flex:1;gap:2vmin;min-width:0;justify-content:center">${named ? titles(s, view, 2.6, { more: ';flex:1' }) : ''}${ctl ? ctl.html : ''}</div>`);
    }
    const B = clamp(Math.min(W / 9, H / 5), 3.4, 7), ctl = controls(s, B, W, B * 1.7, gw >= 4);
    const d = s.device, like = gw >= 4 ? likeBtn(s, view, B * 0.6) : '', dev = gw >= 4 ? deviceLine(s) : '';
    const vol = gh >= 4 && d && d.supportsVolume && num(d.volumePercent) ? clamp(d.volumePercent, 0, 100) : null;
    return out(`${titles(s, view, 2.6, { center: true })}<div style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2vmin;min-height:0">${ctl ? ctl.html : ''}
      ${like || dev ? `<div class="mk-row" style="justify-content:center;gap:4vmin;max-width:100%">${like}${dev}</div>` : ''}</div>
      ${vol === null ? '' : `<div class="mk-row" style="gap:1.4vmin;width:100%;flex:none">${ic('speaker', 2.8, 'rgba(255,255,255,.7)')}<div data-sp="volume" style="flex:1;height:4.4vmin;display:flex;align-items:center;cursor:pointer;min-width:0"><div style="position:relative;flex:1;height:.8vmin;border-radius:99px;background:rgba(255,255,255,.2)"><i style="position:absolute;left:0;top:0;bottom:0;width:${vol}%;border-radius:99px;background:#fff"></i><i style="position:absolute;left:${vol}%;top:50%;width:2.4vmin;height:2.4vmin;margin:-1.2vmin;border-radius:50%;background:#fff"></i></div></div><span class="w-muted" style="${fs(2)};font-weight:600;min-width:5.4vmin;text-align:right">${Math.round(vol)}%</span></div>`}`);
  },

  // One line: cover, title and artist, play or pause (previous and next when wide), a thin green progress under it.
  mini(s, box, view) {
    const c = setup(box), { gw, W, H } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const cv = Math.min(H * 0.8, 7, W * 0.22), artist = gw >= 3 && H >= 5.5, bar = H >= cv + 1 + 3;
    const side = (gw >= 5 && W >= 40 ? btn('previous', 'previous', 2.6) : '') + playBtn(s, 2.6) + (gw >= 4 && W >= 30 ? btn('next', 'next', 2.6) : '');
    const text = artist ? `<div style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mk-ell" style="${fs(2.4)};font-weight:600;line-height:1.2">${esc(s.track.title || '')}</span><span class="mk-ell w-muted" style="${fs(2)};font-weight:500;line-height:1.2">${esc(errorOf(s, view) || s.track.artists || '')}</span></div>` : oneLine(s, view);
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:1vmin;min-width:0"><div class="mk-row" style="gap:1.6vmin;min-width:0">${cv >= 3.5 ? art(s.track, cv, 0.8) : ''}${text}${side}</div>${bar ? progress(s, { line: 0.4, col: GREEN }) : ''}</div>`);
  },

  // Equaliser bars in the cover's colours that dance while playing (decorative), the played part brighter; a tap seeks.
  bars(s, box, view) {
    const c = setup(box), { gw, gh, W } = c;
    if (!s || !s.connected || !s.track) return idle(c, s, view);
    const [c0, c1] = coloursOf(view), n = clamp(Math.floor(W / 1.6), 8, 64), done = frac(s), anim = moving(s, view);
    const bars = Array.from({ length: n }, (_, i) => {
      const r = rng(i * 7 + 3), base = 0.25 + r() * 0.65, d = 0.6 + r() * 0.9, delay = -r() * 2;
      return `<i${anim ? ' class="sp-eq"' : ''} style="flex:1;border-radius:.4vmin .4vmin 0 0;height:${(base * 100).toFixed(0)}%;background:linear-gradient(0deg,${c0},${c1});opacity:${i / n < done ? 1 : 0.35};transform-origin:bottom;animation-duration:${d.toFixed(2)}s;animation-delay:${delay.toFixed(2)}s"></i>`;
    }).join('');
    const eq = (more = '') => `<div data-sp="seek" style="flex:1;display:flex;align-items:flex-end;gap:.3vmin;min-height:3vmin;min-width:0;cursor:pointer${more}">${bars}</div>`;
    const times = `${formatMs(pos(s))} / ${formatMs(dur(s.track))}`;
    if (gh === 1) return out(`<div class="mk-row" style="flex:1;align-items:stretch;gap:1.6vmin;min-width:0"><div style="display:flex;align-items:center;max-width:45%;min-width:0">${oneLine(s, view)}</div>${eq()}</div>`);
    if (gh === 2 && W < 30) return out(`${titles(s, view, 2.2)}${eq(';margin-top:1vmin')}`);
    if (gh === 2) {
      return out(`<div class="mk-row" style="flex:1;align-items:stretch;gap:2vmin;min-width:0"><div style="flex:none;width:40%;display:flex;flex-direction:column;justify-content:center;min-width:0">${titles(s, view, 2.4)}<span class="w-tertiary" style="${fs(2)};font-weight:600;margin-top:.4vmin;white-space:nowrap">${times}</span></div>${eq()}</div>`);
    }
    const tW = Math.max(textW(formatMs(pos(s)), 2), textW(formatMs(dur(s.track)), 2)), ctl = gw >= 4 ? controls(s, 2.6, W - 2 * tW - 4, 4.42, false) : null;
    return out(`${titles(s, view, gw >= 6 ? 4 : 2.8)}${eq(';margin:1.4vmin 0 .8vmin')}<div class="mk-row w-tertiary" style="${fs(2)};font-weight:600;white-space:nowrap"><span>${formatMs(pos(s))}</span><span class="mk-fill"></span>${ctl ? `${ctl.html}<span class="mk-fill"></span>` : ''}<span>${formatMs(dur(s.track))}</span></div>`);
  },

  // The last tracks played with how long ago; a tap plays one again. Strip: covers side by side.
  recent(s, box, view) {
    const c = setup(box), { gw, gh, W, H } = c;
    if (!s || !s.connected) return idle(c, s, view);
    const r = view.recent, now = num(view.now) ? view.now : Date.now();
    if (r === null || r === undefined) return s.track ? STYLES.mini(s, box, view) : idle(c, s, view); // loading: the current track only
    const head = gh >= 3 ? `<div class="w-muted" style="${fs(2.3)};font-weight:600;line-height:1.2;margin-bottom:.6vmin">Recently played</div>` : '';
    if (!Array.isArray(r) || !r.length) {
      const text = r === 'reconnect' ? HINT : 'Nothing played recently';
      if (gh === 1) return out(`<div class="mk-row" style="flex:1;min-width:0"><span class="mk-ell w-muted" style="flex:1;${fs(2.2)};font-weight:500">${esc(r === 'reconnect' ? fitText(HINTS, W, 2.2) : text)}</span></div>`);
      return out(`${head}<div style="flex:1;display:flex;align-items:center;min-height:0">${listNote(text)}</div>`);
    }
    const act = (t) => (t.uri ? `recent:${t.uri}` : '');
    if (gh === 1) {
      const k = clamp(Math.floor(W / 20), 1, Math.min(5, r.length));
      return out(`<div class="mk-row" style="flex:1;gap:1.6vmin;min-width:0">${r.slice(0, k).map((t) => tap(act(t), `${art(t, Math.min(H, 4.4), 0.8, false)}<span class="mk-ell" style="flex:1;${fs(2.2)};font-weight:600">${esc(t.title || '')}</span>`, 'flex:1;min-width:0;display:flex;align-items:center;gap:1vmin;height:100%')).join('')}</div>`);
    }
    if (gh === 2) {
      const k = clamp(Math.floor(W / 12), 1, Math.min(5, r.length)), cv = Math.min(H - 3.2, (W - 1.6 * (k - 1)) / k);
      return out(`<div class="mk-row" style="flex:1;gap:1.6vmin;min-width:0">${r.slice(0, k).map((t) => tap(act(t), `${art(t, cv, 0.8)}<span class="mk-ell" style="${fs(2)};font-weight:600;line-height:1.2;max-width:100%">${esc(t.title || '')}</span>`, 'flex:1;min-width:0;display:flex;flex-direction:column;gap:.5vmin;align-items:flex-start')).join('')}</div>`);
    }
    const k = clamp(Math.floor((H - 3.4) / 7.8), 1, r.length);
    const rows = r.slice(0, k).map((t) => {
      const when = gw >= 4 ? ago(t.playedAt, now) : '';
      return tap(act(t), `${art(t, 5.4, 0.8)}<div style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mk-ell" style="${fs(2.2)};font-weight:600;line-height:1.2">${esc(t.title || '')}</span><span class="mk-ell w-tertiary" style="${fs(2)};font-weight:500;line-height:1.2">${esc(t.artists || '')}</span></div>${when ? `<span class="w-tertiary" style="${fs(2)};font-weight:500;white-space:nowrap">${when}</span>` : ''}`,
        'display:flex;align-items:center;gap:1.4vmin;min-width:0;width:100%');
    }).join('');
    return out(`${head}<div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0">${rows}</div>`);
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

// The Clock styles, ported from protos/liquid-glass/clock.html. Each one takes now (a Date), the body box {w, h, u}
// (px, u = 1vmin) and the view {seconds, date, battery, sun, cities, countdown, timer, idPrefix}, and returns an HTML
// string plus chart callbacks, as in Weather: every <div class="mk-chart" data-c="i"> is filled by the widget with
// <svg viewBox="0 0 w h">${charts[i](w, h)}</svg> (only Timeline needs one; the others draw in vmin from the box).
// Text is sized with textW so nothing clips from 2×1 to 12×8. Sky's sky and Timer's done flash rely on widget CSS:
// a position:relative body inside the pane padding, and the ck-flash animation.
import { esc, cells, textW } from '../draw.js';
import { isoWeek, dayOfYear, moonPhase, inWords, cityTime, progress as through } from './time.js';

const ACCENT = '#ff9f0a', GOLD = '#ffd60a', NIGHT = '#1c1c3a', NIGHT_DOT = '#5e5ce6';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const pad = (n) => String(n).padStart(2, '0');
const wrap = (m) => ((m % 1440) + 1440) % 1440;
// Rounds first so 502.7 reads 08:23, never 08:60.
const hm = (min) => { const m = Math.round(min); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; };
const dur = (min) => { const m = Math.round(min); return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)}` : `${m} min`; };
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dateLong = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
const dateShort = (d) => `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
const days = (n) => (n === 1 ? '1 day' : `${n} days`);

// Cell size in grid units and in vmin (W, H); id() gives svg ids unique within one render, view.idPrefix between widgets.
function setup(box, name, view) {
  let n = 0;
  const charts = [], id = () => `${view.idPrefix || ''}ck-${name}-${n++}`;
  const chart = (fn, style = '') => {
    const cid = id();
    charts.push((w, h) => fn(w, h, cid));
    return `<div class="mk-chart" style="${style}" data-c="${charts.length - 1}"></div>`;
  };
  return { ...box, ...cells(box), W: box.w / box.u, H: box.h / box.u, charts, id, chart };
}
const out = (c, html) => ({ html, charts: c.charts });

// The first of the candidates whose text fits `avail` vmin at `size`, else ''.
const pick = (list, avail, size) => [].concat(list).find((s) => s && textW(s.replace(/<[^>]+>/g, ''), size) <= avail) || '';
const span = (s, size, more = '') => `<span style="${fs(size)};white-space:nowrap${more}">${s}</span>`;
const MUTED = ';color:var(--label-2);font-weight:600', THIN = ';font-weight:300;line-height:1';

// One line of parts, in order, while they fit: a part is {html, w} or [candidates, size, style].
function row(c, parts, gap = 1.6, style = 'flex:1') {
  let left = c.W + gap;
  const html = [];
  for (const p of parts) {
    const s = p.html ? '' : pick(p[0], left - gap, p[1]);
    const it = p.html ? p : s && { html: span(s, p[1], p[2]), w: textW(s.replace(/<[^>]+>/g, ''), p[1]) };
    if (!it) continue;
    if (it.w + gap > left) break;
    left -= it.w + gap;
    html.push(it.html);
  }
  return `<div class="mk-row" style="${style};gap:${gap}vmin;white-space:nowrap">${html.join('')}</div>`;
}

// A column of [candidates, size, style] lines `avail` vmin wide: the ones with a candidate that fits, while the height lasts.
function side(avail, H, lines) {
  let used = 0;
  const html = [];
  for (const [cands, size, more] of lines) {
    const s = pick(cands, avail, size), lh = size * 1.25 + 0.6;
    if (!s || used + lh > H) continue;
    used += lh;
    html.push(span(s, size, more));
  }
  return html.length ? `<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${html.join('')}</div>` : '';
}

// A round face S vmin wide (svg in a 100×100 box) with an overlay in its middle.
const face = (S, svg, mid = '') => `<div style="position:relative;flex:none;width:${S.toFixed(2)}vmin;height:${S.toFixed(2)}vmin"><svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${svg}</svg>${mid ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">${mid}</div>` : ''}</div>`;

// A face centred in the cell; in a strip (or when `wide`), beside a column of lines; one cell high, all on one line.
function faced(c, S, f, lines, foot = '', wide = false) {
  if (c.gh === 1) return row(c, [{ html: f, w: S }, ...lines], 1.6);
  if (wide || (c.gh <= 2 && c.gw >= 4)) return `<div class="mk-row" style="flex:1;gap:3vmin">${f}${side(c.W - S - 3, c.H, lines)}</div>`;
  return `<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${f}</div>${foot}`;
}
// The face's size: the cell's height in a strip, else the smaller side less `less` vmin.
const faceSize = (c, less = 0) => (c.gh === 1 || (c.gh <= 2 && c.gw >= 4) ? c.H : Math.min(c.W, c.H - less));
// The height `side` gives the lines that fit `avail` vmin wide.
const linesH = (lines, avail) => lines.reduce((a, [cands, size]) => a + (pick(cands, avail, size) ? size * 1.25 + 0.6 : 0), 0);
const TERTIARY = ';color:var(--label-3)';
// A seeded generator, so the stars stay put from one tick to the next.
const rng = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const SKIES = {
  dawn: 'linear-gradient(180deg,#2b3a67 0%,#c56b8a 60%,#f6b26b 100%)', day: 'linear-gradient(180deg,#1e6fd9 0%,#5aa9f0 60%,#a9d5f5 100%)',
  dusk: 'linear-gradient(180deg,#1b1f4a 0%,#8c3b6e 55%,#f08a4b 100%)', night: 'linear-gradient(180deg,#05071a 0%,#0e1538 70%,#1b2552 100%)',
};

export const STYLES = {
  // The time as large as fits, the date above, a line of extras below when roomy: week, sun times, battery.
  digital(now, box, view) {
    const c = setup(box, 'digital', view), { gw, gh, W, H } = c, t = hhmm(now), s = pad(now.getSeconds()), sec = !!view.seconds;
    // The size at which the time and its seconds (a third as large, 2vmin at least, 1vmin apart) fill `avail`.
    const fit = (avail, maxF) => {
      const k = textW(t, 1);
      let f = sec ? (avail - 1) / (k + textW(s, 0.32)) : avail / k;
      if (sec && f * 0.32 < 2) f = (avail - 1 - textW(s, 2)) / k;
      return clamp(Math.min(f, maxF), 2, 40);
    };
    const timeW = (f) => textW(t, f) + (sec ? 1 + textW(s, Math.max(2, f * 0.32)) : 0);
    const time = (f) => `<span style="display:flex;align-items:baseline;flex:none"><b class="w-big" style="${fs(f)};letter-spacing:-.03em">${t}</b>${sec ? `<span style="${fs(f * 0.32)};color:${ACCENT};font-weight:500;margin-left:1vmin">${s}</span>` : ''}</span>`;
    const dates = view.date ? [dateLong(now), dateShort(now)] : [];
    if (gh === 1) { const f = fit(W, H * 0.85); return out(c, row(c, [{ html: time(f), w: timeW(f) }, [dates, 2.2, MUTED]], 2)); }
    const ds = gh <= 2 ? 2 : 2.6, date = pick(dates, W, ds);
    const sun = view.sun ? [[`Sunrise ${hm(view.sun.rise)} – sunset ${hm(view.sun.set)}`, `${hm(view.sun.rise)} – ${hm(view.sun.set)}`], 2.2] : null;
    const bat = num(view.battery) ? `${Math.round(view.battery)}%` : '';
    const parts = [gw >= 6 && [`Week ${isoWeek(now)}`, 2.2], sun, bat && { html: span(bat, 2.2, ';margin-left:auto'), w: textW(bat, 2.2) }].filter(Boolean);
    const extras = gw >= 4 && gh >= 3 && parts.length ? row(c, parts, 2, 'color:var(--label-2);font-weight:600') : '';
    const f = fit(W, (H - (date ? ds * 1.3 : 0) - (extras ? 3.4 : 0)) * 0.92);
    return out(c, `${date ? `<div class="w-muted" style="${fs(ds)};font-weight:600;white-space:nowrap">${date}</div>` : ''}
      <div style="flex:1;display:flex;align-items:center;min-height:0">${time(f)}</div>${extras}`);
  },

  // A dial with minute ticks, 12/3/6/9 when large, a date window, the hands, an orange second hand with seconds on.
  analog(now, box, view) {
    const c = setup(box, 'analog', view), { gw, H } = c, S = faceSize(c), sec = !!view.seconds;
    const ms = now.getSeconds() + now.getMilliseconds() / 1000, mn = now.getMinutes() + ms / 60, hr = (now.getHours() % 12) + mn / 60;
    const R = Math.PI / 180, sin = (deg) => Math.sin(deg * R), cos = (deg) => Math.cos(deg * R);
    const hand = (deg, len, wid, col, tail = 0) => `<line x1="${50 - sin(deg) * tail}" y1="${50 + cos(deg) * tail}" x2="${50 + sin(deg) * len}" y2="${50 - cos(deg) * len}" stroke="${col}" stroke-width="${wid}" stroke-linecap="round"/>`;
    let ticks = '';
    for (let i = 0; i < 60; i++) {
      const big = i % 5 === 0, r0 = big ? 40 : 43.5;
      ticks += `<line x1="${50 + sin(i * 6) * r0}" y1="${50 - cos(i * 6) * r0}" x2="${50 + sin(i * 6) * 46}" y2="${50 - cos(i * 6) * 46}" stroke="rgba(255,255,255,${big ? 0.85 : 0.3})" stroke-width="${big ? 1.6 : 0.6}" stroke-linecap="round"/>`;
    }
    // Text in the 100-unit box is size × S/100 vmin: the numerals (9.5) from 26vmin, the date (6.4) from 32vmin.
    const nums = S >= 26 ? [12, 3, 6, 9].map((n, i) => `<text x="${50 + sin(i * 90) * 33}" y="${50 - cos(i * 90) * 33 + 3.4}" fill="#fff" font-size="9.5" font-weight="500" text-anchor="middle">${n}</text>`).join('') : '';
    const win = S >= 32 ? `<rect x="60" y="45.5" width="15" height="9" rx="2" fill="rgba(255,255,255,.1)"/><text x="67.5" y="52.3" fill="${ACCENT}" font-size="6.4" font-weight="600" text-anchor="middle">${now.getDate()}</text>` : '';
    const dial = face(S, `<circle cx="50" cy="50" r="48" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.12)"/>${ticks}${nums}${win}
      ${hand(hr * 30, 25, 3.4, '#fff', 4)}${hand(mn * 6, 37, 2.4, '#fff', 4)}${sec ? hand(ms * 6, 41, 1, ACCENT, 9) : ''}<circle cx="50" cy="50" r="2.4" fill="${sec ? ACCENT : '#fff'}"/><circle cx="50" cy="50" r="1" fill="#000"/>`);
    return out(c, faced(c, S, dial, [[hhmm(now), c.gh === 1 ? 3 : clamp(H * 0.33, 2, 5.4), THIN], [[dateLong(now), dateShort(now)], 2.2, MUTED],
      ...(gw >= 6 ? [[`Week ${isoWeek(now)} · day ${dayOfYear(now)}`, 2, ';color:var(--label-3)']] : [])]));
  },

  // The time in words, the hour word in orange, as large as fits; the date and time small under it when tall.
  words(now, box, view) {
    const c = setup(box, 'words', view), { gh, W, H } = c, parts = inWords(now), hourAt = parts[2] === "o'clock" ? 1 : 2;
    const html = parts.map((p, i) => (i === hourAt ? `<span style="color:${ACCENT}">${p}</span>` : p));
    const foot = gh >= 3 ? pick([`${dateLong(now)} · ${hhmm(now)}`, `${dateShort(now)} · ${hhmm(now)}`, hhmm(now)], W, 2.2) : '';
    const avail = H - (foot ? 3.9 : 0);
    // One, two or three lines, whichever gives the largest text.
    let best = { f: 0 };
    for (const L of [[[0, 1, 2]], [[0, 1], [2]], [[0], [1, 2]], [[0], [1], [2]]]) {
      const f = Math.min(avail / (L.length * 1.2 + 0.1), W / Math.max(...L.map((ix) => textW(ix.map((i) => parts[i]).join(' '), 1))), 14);
      if (f > best.f) best = { f, L };
    }
    let body;
    if (best.f >= 2) body = `<div style="${fs(best.f)};font-weight:500;line-height:1.2;letter-spacing:-.01em;white-space:nowrap">${best.L.map((ix) => `<div>${ix.map((i) => html[i]).join(' ')}</div>`).join('')}</div>`;
    else { // too small: without "It's", else the digits
      const short = parts.join(' ').replace(/^It's ?/, ''), f = Math.min(avail / 1.3, W / textW(short, 1));
      body = f >= 2 ? `<div style="${fs(f)};font-weight:500;white-space:nowrap">${html.join(' ').replace(/^It's ?/, '')}</div>`
        : `<b class="w-big" style="${fs(Math.min(avail * 0.85, W / textW(hhmm(now), 1)))}">${hhmm(now)}</b>`;
    }
    return out(c, `<div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0">${body}</div>${foot ? span(foot, 2.2, ';color:var(--label-3);font-weight:600;margin-top:1vmin') : ''}`);
  },

  // Split-flap cards for hours and minutes, the seconds as a small card when roomy, the date above when tall.
  flip(now, box, view) {
    const c = setup(box, 'flip', view), { gw, gh, W, H } = c;
    const date = view.date && gh >= 3 ? pick([dateLong(now), dateShort(now)], W, 2.4) : '', head = date ? 4 : 0;
    // Card height k: two cards 1.05k wide and 2vmin apart (1vmin spare), the seconds card 0.45 as tall, its digits 2vmin at least.
    const size = (sec) => Math.min(H - head, (W - 3 - (sec ? 2 : 0)) / (2.1 + (sec ? 0.4725 : 0)));
    const sec = view.seconds && gw >= 5 && gh >= 2 && size(true) * 0.45 * 0.78 >= 2, k = size(sec);
    const card = (txt, K) => `<div style="position:relative;flex:none;height:${K.toFixed(2)}vmin;width:${(K * 1.05).toFixed(2)}vmin;border-radius:${(K * 0.1).toFixed(2)}vmin;background:linear-gradient(#2c2c2e 0 49.6%,#1c1c1e 50.4% 100%);display:flex;align-items:center;justify-content:center;${fs(K * 0.78)};font-weight:500;letter-spacing:-.04em;line-height:1;box-shadow:0 .6vmin 1.4vmin rgba(0,0,0,.5)">${txt}<i style="position:absolute;left:0;right:0;top:50%;height:2px;background:#000;opacity:.8"></i></div>`;
    return out(c, `${date ? span(date, 2.4, MUTED + ';margin-bottom:.8vmin') : ''}<div class="mk-row" style="flex:1;justify-content:center;gap:2vmin">${card(pad(now.getHours()), k)}${card(pad(now.getMinutes()), k)}${sec ? card(pad(now.getSeconds()), k * 0.45) : ''}</div>`);
  },

  // The local time first, then the chosen cities: name, day and offset, time, a day or night dot.
  world(now, box, view) {
    const c = setup(box, 'world', view), { gw, gh, W, H } = c, local = now.getHours() * 60 + now.getMinutes();
    const list = [{ name: 'Local time', minutes: local, dayOffset: 0 }, ...(view.cities || []).map((n) => cityTime(n, now)).filter(Boolean)].map((r, i) => {
      const off = r.minutes + r.dayOffset * 1440 - local, a = Math.abs(off);
      const sub = i === 0 ? dateShort(now) : `${r.dayOffset > 0 ? 'Tomorrow' : r.dayOffset < 0 ? 'Yesterday' : 'Today'}, ${off ? `${off > 0 ? '+' : '−'}${Math.floor(a / 60)}${a % 60 ? ':' + pad(a % 60) : ''} h` : 'same time'}`;
      return { name: esc(r.name), t: hm(r.minutes), day: r.minutes >= 420 && r.minutes < 1140, sub, short: i === 0 ? 'Here' : esc(r.name) };
    });
    const dot = (x) => `<i style="width:1.6vmin;height:1.6vmin;border-radius:50%;flex:none;background:${x.day ? GOLD : NIGHT_DOT};box-shadow:0 0 1vmin ${x.day ? GOLD : NIGHT_DOT}88"></i>`;
    if (gh === 1) return out(c, row(c, list.map((x) => ({ html: `<span style="${fs(2.2)}"><span class="w-muted">${x.short}</span> <b style="font-weight:500">${x.t}</b></span>`, w: textW(`${x.short} ${x.t}`, 2.2) })), 2.4));
    if (gh <= 2) { // cities side by side, as many as fit
      const cols = [];
      let left = W + 2;
      for (const x of list) {
        const cw = Math.max(textW(x.name, 2), textW(x.t, 4.6), textW(x.sub, 2));
        if (cw + 2 > left) break;
        left -= cw + 2;
        cols.push(`<div style="display:flex;flex-direction:column;min-width:0">${span(x.name, 2, MUTED)}<b class="w-big" style="${fs(4.6)}">${x.t}</b>${span(x.sub, 2, ';color:var(--label-3)')}</div>`);
      }
      return out(c, `<div class="mk-row" style="flex:1;justify-content:space-between;gap:2vmin">${cols.join('')}</div>`);
    }
    const ts = gw >= 4 ? 4.6 : 3.4, nameW = Math.max(...list.map((x) => textW(x.name, 2.2)));
    const stack = 2.6 + nameW + 1.4 + textW('00:00', ts) > W; // the time under the name when they do not fit side by side
    const subs = gw >= 4 && !stack && list.every((x) => 2.6 + textW(x.sub, 2) + 1.4 + textW('00:00', ts) <= W);
    const rowH = (stack ? 2.75 + ts : Math.max(ts, 2.75 + (subs ? 2.5 : 0))) + 1.2;
    const k = clamp(Math.floor((H - 4.2) / rowH), 1, list.length);
    const rows = list.slice(0, k).map((x, i) => `<div style="flex:1;display:flex;${stack ? 'flex-direction:column;justify-content:center;gap:.3vmin' : 'align-items:center;gap:1.4vmin'};min-height:0;border-top:${i ? 1 : 0}px solid rgba(255,255,255,.08)">
      <div class="mk-row" style="gap:1vmin;min-width:0;flex:${stack ? 'none' : 1}">${dot(x)}<div style="display:flex;flex-direction:column;min-width:0"><span class="mk-ell" style="${fs(2.2)};font-weight:600">${x.name}</span>${subs ? span(x.sub, 2, ';color:var(--label-3)') : ''}</div></div>
      <b class="w-big" style="${fs(ts)};${stack ? 'align-self:flex-end' : ''}">${x.t}</b></div>`).join('');
    return out(c, `<div class="mk-row" style="margin-bottom:.6vmin"><span class="w-title">World clock</span></div><div style="flex:1;display:flex;flex-direction:column;min-height:0">${rows}</div>`);
  },

  // The 24 hours on a ring, daylight gold and night dark, the time gone shaded, a dot for now, "Sunset in …" under it.
  dayRing(now, box, view) {
    const c = setup(box, 'dayRing', view), { gh, W, H } = c, m = now.getHours() * 60 + now.getMinutes();
    const sun = view.sun || { rise: 420, set: 1140 }, len = wrap(sun.set - sun.rise), day = wrap(m - sun.rise) < len; // a set before the rise wraps past midnight
    const left = !view.sun ? '' : day ? `Sunset in ${dur(wrap(sun.set - m))}` : `Sunrise in ${dur(wrap(sun.rise - m))}`;
    const sunLine = view.sun ? [[`Sunrise ${hm(sun.rise)} – sunset ${hm(sun.set)} · ${dur(len)} of light`, `${hm(sun.rise)} – ${hm(sun.set)} · ${dur(len)} of light`, `${hm(sun.rise)} – ${hm(sun.set)}`], 2, ';color:var(--label-2)']
      : [[dateLong(now), dateShort(now)], 2.2, MUTED];
    // From 3 high: the lines beside the ring when the cell is wide, else under it when they fit.
    const wide = gh >= 3 && W - H - 3 >= 30, below = gh >= 3 && !wide && view.sun ? [[left, 2.2, ';font-weight:600'], sunLine] : [];
    const footH = below.reduce((a, [s, size]) => a + (pick(s, W, size) ? size * 1.25 + 0.6 : 0), 0);
    const S = wide ? H : faceSize(c, footH ? footH + 1 : 0), id = c.id();
    const A = (x) => (x / 1440) * 2 * Math.PI - Math.PI / 2, P = (r, x) => [50 + r * Math.cos(A(x)), 50 + r * Math.sin(A(x))];
    const arc = (r, a, b) => `M${P(r, a).join(',')}A${r},${r} 0 ${b - a > 720 ? 1 : 0} 1 ${P(r, b).join(',')}`;
    const lf = Math.max(5, 200 / S), labels = lf <= 8; // the hour labels only while 2vmin is 8 units at most
    const [sx, sy] = P(42, m);
    const ring = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD}"/><stop offset="1" stop-color="${ACCENT}"/></linearGradient></defs>
      <circle cx="50" cy="50" r="42" fill="none" stroke="${NIGHT}" stroke-width="9"/>${len ? `<path d="${arc(42, sun.rise, sun.rise + len)}" fill="none" stroke="url(#${id})" stroke-width="9" stroke-linecap="round"/>` : ''}
      ${m ? `<path d="${arc(42, 0, m)}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="9"/>` : ''}
      ${labels ? [0, 6, 12, 18].map((k) => { const [x, y] = P(30, k * 60); return `<text x="${x}" y="${y + lf * 0.35}" fill="rgba(235,235,245,.5)" font-size="${lf}" font-weight="600" text-anchor="middle">${pad(k)}</text>`; }).join('') : ''}
      <circle cx="${sx}" cy="${sy}" r="7" fill="${GOLD}" opacity=".25"/><circle cx="${sx}" cy="${sy}" r="4.2" fill="#fff"/>`;
    // The time inside the ring (inside the labels when they show), the date under it when there is room.
    const inner = S * (labels ? 0.44 : 0.66), tf = Math.min(S * 0.15, inner / textW(hhmm(now), 1));
    const date = tf >= 2 && tf + 3 <= inner ? pick(dateShort(now), inner, 2) : '';
    const mid = tf >= 2 ? `<b class="w-big" style="${fs(tf)}">${hhmm(now)}</b>${date ? span(date, 2, MUTED) : ''}` : '';
    return out(c, faced(c, S, face(S, ring, mid), [...(mid ? [] : [[hhmm(now), gh === 1 ? 3 : 4, THIN]]), [left, gh === 1 ? 2.2 : 3, ';font-weight:600'], sunLine],
      footH ? `<div style="align-self:center;text-align:center;margin-top:1vmin">${side(W, footH, below)}</div>` : '', wide));
  },

  // The time and this month's grid with today in orange; wide cells put the time beside the grid; a strip shows the week.
  calendar(now, box, view) {
    const c = setup(box, 'calendar', view), { gw, gh, W, H } = c, t = hhmm(now), y = now.getFullYear(), mo = now.getMonth();
    const first = (new Date(y, mo, 1).getDay() + 6) % 7, n = new Date(y, mo + 1, 0).getDate(), weeks = Math.ceil((first + n) / 7);
    const week = `Week ${isoWeek(now)}`, dates = [dateLong(now), dateShort(now)];
    const time = (f) => `<b class="w-big" style="${fs(f)};letter-spacing:-.03em">${t}</b>`;
    const grid = (gW, gH) => {
      const m = Math.min(gW / 7, gH / (weeks + 1)), f = clamp(m * 0.42, 2, 3.2), dot = Math.min(m, Math.max(m * 0.86, f * 1.3));
      const cellsHtml = Array.from({ length: weeks * 7 }, (_, i) => {
        const dd = i - first + 1, ok = dd >= 1 && dd <= n, today = ok && dd === now.getDate();
        return `<span style="width:${dot.toFixed(2)}vmin;height:${dot.toFixed(2)}vmin;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:${today ? 600 : 500};${today ? `background:${ACCENT};color:#000;text-shadow:none` : `color:${i % 7 >= 5 ? 'var(--label-2)' : '#fff'}`}">${ok ? dd : ''}</span>`;
      }).join('');
      return `<div style="display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:repeat(${weeks + 1},1fr);width:${gW.toFixed(2)}vmin;height:${gH.toFixed(2)}vmin;flex:none;align-items:center;justify-items:center;${fs(f)}">${'MTWTFSS'.split('').map((d, i) => `<span style="color:var(--label-${i >= 5 ? 3 : 2});font-weight:600">${d}</span>`).join('')}${cellsHtml}</div>`;
    };
    if (gh === 1) return out(c, row(c, [{ html: time(3.4), w: textW(t, 3.4) }, [dates, 2.2, ';font-weight:600'], [week, 2, ';color:var(--label-3)']], 2));
    if (gh <= 2 && gw <= 3) { // time over date and week
      const f = Math.min(H * 0.45, W / textW(t, 1));
      return out(c, `${time(f)}${side(W, H - f, [[dates, 2.2, ';font-weight:600;margin-top:.6vmin'], [week, 2, ';color:var(--label-3)']])}`);
    }
    if (gh <= 2) { // time, date and week, then this week's days when they fit
      const f = clamp(Math.min(H * 0.5, W * 0.3 / textW(t, 1)), 2, 9), date = pick(dates, W - textW(t, f) - 2, 2.2);
      const used = textW(t, f) + 2 + Math.max(textW(date, 2.2), textW(week, 2)), monday = now.getDate() - (now.getDay() + 6) % 7;
      const strip = W - used - 2 >= 7 * 5.4 ? Array.from({ length: 7 }, (_, i) => { const x = new Date(y, mo, monday + i), today = i === (now.getDay() + 6) % 7;
        return `<div style="display:flex;flex-direction:column;align-items:center;gap:.4vmin;${fs(2)}"><span style="color:var(--label-3);font-weight:600">${'MTWTFSS'[i]}</span><span style="width:4.4vmin;height:4.4vmin;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:600;${today ? `background:${ACCENT};color:#000;text-shadow:none` : ''}">${x.getDate()}</span></div>`; }).join('') : '';
      return out(c, `<div class="mk-row" style="flex:1;gap:2vmin">${time(f)}<div style="display:flex;flex-direction:column;min-width:0">${date ? span(date, 2.2, ';font-weight:600') : ''}${span(week, 2, ';color:var(--label-3)')}</div>${strip ? `<span class="mk-fill"></span>${strip}` : ''}</div>`);
    }
    if (gw >= 6) { // the time beside the grid
      const gW = Math.min(W * 0.48, H * 1.15), lw = W - gW - 3, f = clamp(Math.min(H * 0.36, lw / textW(t, 1)), 2, 16);
      return out(c, `<div class="mk-row" style="flex:1;align-items:stretch;gap:3vmin"><div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0"><span class="w-title">${MONTHS[mo]} ${y}</span>${time(f)}
        <div>${span(pick(dates, lw, 2.6), 2.6, ';font-weight:600;display:block')}${span(pick([`${week} · day ${dayOfYear(now)}`, week], lw, 2.2), 2.2, ';color:var(--label-3);display:block')}</div></div>${grid(gW, H)}</div>`);
    }
    const mon = MONTHS[mo].slice(0, 3), f = clamp(Math.min(7, (W - 1.4 - textW(mon, 2)) / textW(t, 1)), 2, 7);
    return out(c, `<div class="mk-row" style="gap:1.4vmin;align-items:baseline">${time(f)}<span class="mk-fill"></span>${span(mon, 2, MUTED)}</div><div style="flex:1;display:flex;align-items:flex-end;justify-content:center;margin-top:1vmin;min-height:0">${grid(W, H - f - 1.2)}</div>`);
  },

  // How much of the day, the week, the month and the year has gone, as bars with %, the time left when roomy.
  progress(now, box, view) {
    const c = setup(box, 'progress', view), { gw, gh, W, H } = c, p = through(now), y = now.getFullYear();
    const mins = now.getHours() * 60 + now.getMinutes(), dow = (now.getDay() + 6) % 7;
    const monthLen = new Date(y, now.getMonth() + 1, 0).getDate(), yearLen = dayOfYear(new Date(y, 11, 31));
    const P = [['Day', p.day, `${dur(1440 - mins)} left`], ['Week', p.week, `${days(7 - dow)} to go`],
      ['Month', p.month, `${days(monthLen - now.getDate())} left`], ['Year', p.year, `${days(yearLen - dayOfYear(now))} left`]];
    const pc = (f) => Math.floor(clamp(f, 0, 1) * 100);
    const bar = (f, H) => `<div style="position:relative;height:${H}vmin;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden;flex:none"><i style="position:absolute;top:0;bottom:0;left:0;width:${(clamp(f, 0, 1) * 100).toFixed(1)}%;border-radius:99px;background:linear-gradient(90deg,${ACCENT}66,${ACCENT})"></i></div>`;
    if (gh === 1) { // as many as fit, the longest spans kept
      const items = P.map(([n, f]) => ({ html: `<span class="mk-row" style="gap:.8vmin;${fs(2.2)}"><span class="w-muted" style="font-weight:600">${n}</span><b style="font-weight:500">${pc(f)}%</b><span style="width:5vmin">${bar(f, 0.8)}</span></span>`, w: textW(`${n} ${pc(f)}%`, 2.2) + 6.6 }));
      let k = 4;
      while (k > 1 && items.slice(4 - k).reduce((a, x) => a + x.w + 2.4, -2.4) > W) k--;
      return out(c, row(c, items.slice(4 - k), 2.4));
    }
    if (gh <= 2) {
      const k = clamp(Math.floor(W / 18), 1, 4);
      return out(c, `<div class="mk-row" style="flex:1;gap:3vmin">${P.slice(4 - k).map(([n, f]) => `<div style="flex:1;display:flex;flex-direction:column;gap:.8vmin;min-width:0"><div class="mk-row" style="${fs(2.2)}"><span class="w-muted" style="font-weight:600">${n}</span><span class="mk-fill"></span><b style="font-weight:500">${pc(f)}%</b></div>${bar(f, 1.2)}</div>`).join('')}</div>`);
    }
    const k = clamp(Math.floor((H - 4) / 8), 1, 4), ps = gw >= 4 ? 3.4 : 2.6;
    const pct = (f) => (gw >= 6 ? (Math.floor(clamp(f, 0, 1) * 1000) / 10).toFixed(1) : String(pc(f)));
    const rows = P.slice(4 - k).map(([n, f, note]) => {
      const room = W - textW(n, 2.2) - textW(pct(f) + '%', ps) - 3, shown = gw >= 4 && textW(note, 2) <= room;
      return `<div style="display:flex;flex-direction:column;gap:.7vmin"><div class="mk-row" style="align-items:baseline"><span style="${fs(2.2)};font-weight:600">${n}</span>${shown ? span(note, 2, ';color:var(--label-3)') : ''}<span class="mk-fill"></span><b class="w-big" style="${fs(ps)}">${pct(f)}<small style="font-size:max(2vmin,.55em);color:var(--label-2)">%</small></b></div>${bar(f, gw >= 4 ? 1.4 : 1)}</div>`;
    }).join('');
    const date = pick(dateShort(now), W - textW(hhmm(now), 2.3) - 1.4, 2);
    return out(c, `<div class="mk-row" style="margin-bottom:.6vmin"><span class="w-title">${hhmm(now)}</span><span class="mk-fill"></span>${date ? span(date, 2, ';color:var(--label-3)') : ''}</div>
      <div style="flex:1;display:flex;flex-direction:column;justify-content:space-around;min-height:0">${rows}</div>`);
  },

  // Hours, minutes and (with seconds on) seconds as concentric rings, the time in the middle.
  arcs(now, box, view) {
    const c = setup(box, 'arcs', view), { gh } = c, S = faceSize(c), sec = !!view.seconds;
    const ms = now.getSeconds() + now.getMilliseconds() / 1000;
    const R = [[44, (now.getHours() % 12 + now.getMinutes() / 60) / 12, '#ff375f', 'Hours', now.getHours()], [35, (now.getMinutes() + ms / 60) / 60, '#30d158', 'Minutes', now.getMinutes()],
      ...(sec ? [[26, ms / 60, '#64d2ff', 'Seconds', now.getSeconds()]] : [])];
    const ring = (r, f, col) => { const L = 2 * Math.PI * r; return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-opacity=".18" stroke-width="7.5"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="7.5" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, L * f)} ${L}" transform="rotate(-90 50 50)"/>`; };
    const inner = S * (R[R.length - 1][0] - 4) * 2 / 100 * 0.85, tf = Math.min(S * 0.12, inner / textW(hhmm(now), 1));
    const mid = tf >= 2 ? `<b style="${fs(tf)};font-weight:400">${hhmm(now)}</b>` : '';
    return out(c, faced(c, S, face(S, R.map(([r, f, col]) => ring(r, f, col)).join(''), mid), [...(mid ? [] : [[hhmm(now), gh === 1 ? 3 : 4, THIN]]),
      ...R.map(([, , col, name, v]) => [[`${name} ${v}`, String(v)], gh === 1 ? 2.2 : 2.4, `;font-weight:600;color:${col}`])]));
  },

  // One column of four dots per digit (BCD), lit in orange, the digit under each column.
  binary(now, box, view) {
    const c = setup(box, 'binary', view), { gh, W, H } = c;
    const digits = (pad(now.getHours()) + pad(now.getMinutes()) + (view.seconds ? pad(now.getSeconds()) : '')).split('').map(Number), n = digits.length;
    // Columns `dot` wide and 0.28 dot apart, 0.6 dot more between the pairs; four dots and three gaps high, a fourth
    // gap above the digit.
    const labH = gh >= 2 ? 3 : 0, dot = Math.min((H - labH) / (labH ? 5.12 : 4.84), W / (n + 0.28 * (n - 1) + 0.6 * (n / 2 - 1))), gap = dot * 0.28;
    const labels = labH && dot + gap >= textW('0', 2) + 0.2;
    const col = (v, i) => `<div style="display:flex;flex-direction:column;align-items:center;gap:${gap.toFixed(2)}vmin;width:${dot.toFixed(2)}vmin;margin-left:${i && i % 2 === 0 ? (dot * 0.6).toFixed(2) : 0}vmin">${[8, 4, 2, 1].map((b) => `<i style="width:${dot.toFixed(2)}vmin;height:${dot.toFixed(2)}vmin;border-radius:50%;background:${v & b ? `${ACCENT};box-shadow:0 0 ${(dot * 0.5).toFixed(2)}vmin ${ACCENT}88` : 'rgba(255,255,255,.08)'}"></i>`).join('')}${labels ? span(v, 2, TERTIARY + ';font-weight:600;margin-top:.4vmin') : ''}</div>`;
    return out(c, `<div class="mk-row" style="flex:1;justify-content:center;gap:${gap.toFixed(2)}vmin">${digits.map(col).join('')}</div>`);
  },

  // Today from 06:00 to 24:00 as a ruler, daylight shaded, a needle for now; the sunset line when roomy.
  timeline(now, box, view) {
    const c = setup(box, 'timeline', view), { gw, gh, W, H, u } = c, m = now.getHours() * 60 + now.getMinutes(), t = hhmm(now);
    const sun = view.sun || { rise: 420, set: 1140 }, len = wrap(sun.set - sun.rise), day = wrap(m - sun.rise) < len;
    const next = !view.sun ? [] : day ? [`Sunset ${hm(sun.set)} · ${dur(wrap(sun.set - m))} of daylight left`, `Sunset ${hm(sun.set)}`] : [`Sunrise ${hm(sun.rise)}`];
    const ruler = (style = '') => c.chart((cw, ch) => {
      const f = 2 * u, labels = cw >= 12 * u && ch >= 7 * u, top = ch * 0.3, bot = ch - (labels ? f * 1.8 : 0), x = (v) => (v - 360) / 1080 * cw;
      // Daylight from the rise for len minutes, in two pieces when it crosses midnight, clipped to 06:00–24:00.
      const light = [[sun.rise, sun.rise + len], [sun.rise - 1440, sun.rise + len - 1440]].map(([a, b]) => [Math.max(a, 360), Math.min(b, 1440)]).filter(([a, b]) => b > a);
      let s = `<rect x="0" y="${top}" width="${cw}" height="${bot - top}" rx="${u}" fill="rgba(255,255,255,.05)"/>`;
      for (const [a, b] of light) s += `<rect x="${x(a)}" y="${top}" width="${x(b) - x(a)}" height="${bot - top}" fill="${GOLD}" opacity=".16"/>`;
      s += `<rect x="0" y="${top}" width="${clamp(x(m), 0, cw)}" height="${bot - top}" rx="${u}" fill="rgba(255,255,255,.08)"/>`;
      for (let hh = 6; hh <= 24; hh++) {
        const X = x(hh * 60), big = hh % 3 === 0;
        s += `<line x1="${X}" y1="${bot}" x2="${X}" y2="${bot - (bot - top) * (big ? 0.35 : 0.15)}" stroke="rgba(255,255,255,${big ? 0.5 : 0.22})" stroke-width="1.2"/>`;
        if (labels && big && hh < 24 && (cw / 6 > 6 * u || hh % 6 === 0)) s += `<text x="${X}" y="${ch - f * 0.3}" fill="rgba(235,235,245,.55)" font-size="${f}" font-weight="600" text-anchor="${hh === 6 ? 'start' : 'middle'}">${pad(hh)}</text>`;
      }
      const X = clamp(x(m), 1, cw - 1);
      return `${s}<line x1="${X}" y1="${top - u}" x2="${X}" y2="${bot}" stroke="${ACCENT}" stroke-width="3" stroke-linecap="round"/><circle cx="${X}" cy="${top - u}" r="${u * 0.9}" fill="${ACCENT}"/>`;
    }, style);
    const time = (f) => `<b class="w-big" style="${fs(f)}">${t}</b>`;
    if (gh === 1) return out(c, row(c, [{ html: time(3.4), w: textW(t, 3.4) }, [[dateLong(now), dateShort(now)], 2.2, MUTED], [next, 2, ';color:var(--label-2)']], 2));
    if (gh <= 2 && gw >= 4) { const f = Math.min(5, H * 0.4); return out(c, `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;flex:none">${time(f)}${span(dateShort(now), 2, MUTED)}</div>${ruler()}</div>`); }
    const f = Math.min(gw >= 6 ? 7 : 5, W * 0.5 / textW(t, 1)), date = pick([dateLong(now), dateShort(now)], W - textW(t, f) - 1.6, 2.2);
    const foot = gh >= 3 ? pick(next, W, 2) : '';
    return out(c, `<div class="mk-row" style="align-items:baseline;gap:1.6vmin">${time(f)}${date ? span(date, 2.2, ';font-weight:600') : ''}</div>${ruler('margin-top:1vmin')}${foot ? span(foot, 2, MUTED + ';margin-top:.6vmin') : ''}`);
  },

  // Days, hours and minutes to the target, a ring that empties over the last week (the last 24 h when under a day away).
  countdown(now, box, view) {
    const c = setup(box, 'countdown', view), { gw, gh, W, H } = c, cd = view.countdown;
    const title = cd && cd.label ? esc(cd.label) : 'Countdown';
    const message = (text, short) => (gh === 1 ? row(c, [[[text, short], 2.2, ';font-weight:600'], [title, 2.2, MUTED]], 2)
      : `<span class="w-title">${title}</span><div style="${fs(2.2)};font-weight:600;margin-top:.6vmin">${text}</div>`);
    if (!cd) return out(c, message('Set a date in the editor', 'Set a date'));
    const at = cd.at, leftMin = Math.max(0, (at - now) / 60000);
    const target = `${cd.weekly ? DAYS[at.getDay()].slice(0, 3) : dateShort(at)} ${hhmm(at)}`;
    // Passed once its minute is over: at the exact minute it shows 0, as a weekly one does.
    if (!cd.weekly && at < new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes())) return out(c, message(`Passed · ${target}`, 'Passed'));
    const parts = [[Math.floor(leftMin / 1440), 'days'], [Math.floor((leftMin % 1440) / 60), 'hours'], [Math.floor(leftMin % 60), 'min']];
    const f = clamp(leftMin / (leftMin < 1440 ? 1440 : 10080), 0, 1), L = 2 * Math.PI * 44;
    const ring = (S) => face(S, `<circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="7"/><circle cx="50" cy="50" r="44" fill="none" stroke="${ACCENT}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, L * f)} ${L}" transform="rotate(-90 50 50)"/>`);
    // The figures as large as fit `avail` vmin wide, each over its unit, 2vmin apart.
    const figsW = (big) => parts.reduce((a, [v, k]) => a + Math.max(textW(String(v), big), textW(k, 2)), 4);
    const figs = (avail, max) => {
      let big = max;
      while (big > 2 && figsW(big) > avail) big -= 0.25;
      return `<div class="mk-row" style="gap:2vmin;align-items:baseline">${parts.map(([v, k]) => `<div style="display:flex;flex-direction:column"><b class="w-big" style="${fs(big)}">${v}</b>${span(k, 2, TERTIARY + ';font-weight:600')}</div>`).join('')}</div>`;
    };
    const head = `${title} in`;
    if (gh === 1) return out(c, row(c, [[[`${parts[0][0]} d ${parts[1][0]} h ${parts[2][0]} min`, `${parts[0][0]} d ${parts[1][0]} h`, `${parts[0][0]} d`], 2.4, ';font-weight:500'], [head, 2.2, MUTED]], 2));
    if (gh <= 2) {
      const S = gw >= 4 ? H : 0, avail = W - (S ? S + 3 : 0);
      return out(c, `<div class="mk-row" style="flex:1;gap:3vmin">${S ? ring(S) : ''}<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${pick(head, avail, 2.3) ? span(head, 2.3, MUTED) : ''}${figs(avail, clamp(H * 0.32, 3, 6))}</div></div>`);
    }
    const tW = pick(target, W - textW(head, 2.3) - 1.4, 2);
    const S = gw >= 4 && gh >= 4 ? Math.min(H * 0.36, W * 0.36) : 0;
    return out(c, `<div class="mk-row">${pick(head, W, 2.3) ? `<span class="w-title">${head}</span>` : ''}<span class="mk-fill"></span>${tW ? span(tW, 2, TERTIARY) : ''}</div>
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.4vmin;min-height:0">${S ? ring(S) : ''}${figs(W, clamp(W * 0.11, 4, 9))}</div>`);
  },

  // Hours over minutes (one line when that is larger), huge, the minutes in orange, the date above, the seconds as a bar.
  stack(now, box, view) {
    const c = setup(box, 'stack', view), { gh, W, H } = c, hh = pad(now.getHours()), mm = pad(now.getMinutes());
    const dates = view.date ? [dateLong(now), dateShort(now)] : [], digits = (f) => `${fs(f)};font-weight:600;line-height:1.2;letter-spacing:-.05em;white-space:nowrap`;
    const oneLine = (f) => `<div style="${digits(f)};display:flex">${hh}:<span style="color:${ACCENT}">${mm}</span></div>`;
    if (gh === 1) { const f = Math.min(H / 1.2, W * 0.6 / textW(`${hh}:${mm}`, 1)); return out(c, row(c, [{ html: oneLine(f), w: textW(`${hh}:${mm}`, f) }, [dates, 2.2, MUTED]], 2)); }
    const date = pick(dates, W, 2.2), avail = H - (date ? 3.4 : 0) - (view.seconds ? 1.8 : 0);
    // Line boxes 1.2em high (the whole glyph box), the second pulled up 0.32em to stack them tight.
    const fit = (lines) => Math.min(avail / (lines.length * 0.88 + 0.32 + 0.05), W / Math.max(...lines.map((l) => textW(l, 1))));
    const one = fit([`${hh}:${mm}`]), two = fit([hh, mm]), f = clamp(Math.max(one, two), 2, 60);
    const body = one >= two ? oneLine(f) : `<div style="${digits(f)}">${hh}</div><div style="${digits(f)};color:${ACCENT};margin-top:-.32em">${mm}</div>`;
    return out(c, `${date ? span(date, 2.2, MUTED) : ''}<div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0">${body}</div>
      ${view.seconds ? `<div style="height:.6vmin;flex:none;margin-top:1.2vmin;border-radius:99px;background:rgba(255,255,255,.1)"><i style="display:block;height:100%;width:${(now.getSeconds() / 59 * 100).toFixed(1)}%;border-radius:99px;background:${ACCENT}"></i></div>` : ''}`);
  },

  // Today's moon drawn large, its name, how much is lit, the days to the next full and new moons.
  moon(now, box, view) {
    const c = setup(box, 'moon', view), { gw, gh, W, H } = c, p = moonPhase(now), id = c.id();
    const k = Math.cos(2 * Math.PI * p.phase), waxing = p.phase < 0.5, r = 46;
    const term = `M50,4 A${r},${r} 0 0 ${waxing ? 1 : 0} 50,96 A${Math.abs(k) * r},${r} 0 0 ${(k > 0) === waxing ? 0 : 1} 50,4Z`;
    const disc = (S) => face(S, `<defs><radialGradient id="${id}" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#f2f2f7"/><stop offset="1" stop-color="#b8b8c4"/></radialGradient></defs>
      <circle cx="50" cy="50" r="${r}" fill="#1c1c24"/><path d="${term}" fill="url(#${id})"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(255,255,255,.12)"/>`);
    const full = Math.round(p.toFull), nw = Math.round(p.toNew);
    const info = (big) => [[p.name, big, ';font-weight:500'], [`${Math.round(p.lit * 100)}% lit`, 2.2, MUTED],
      [[`Full in ${days(full)} · new in ${days(nw)}`, `Full in ${days(full)}`], 2, TERTIARY]];
    if (gh === 1 || (gh <= 2 && gw >= 4)) return out(c, faced(c, H, disc(H), info(gh === 1 ? 2.2 : gw >= 5 ? 3.2 : 2.4)));
    if (gh <= 2) { const S = Math.min(W, H - 3.4); return out(c, faced(c, S, disc(S), [], (pick(p.name, W, 2.2) && span(p.name, 2.2, ';font-weight:500;align-self:center;margin-top:.6vmin')) || '')); }
    const lines = info(gw >= 6 ? 3.6 : 2.6), iH = linesH(lines, W), S = Math.min(W, H - 4 - iH - 1);
    return out(c, `<div class="mk-row"><span class="w-title">Moon</span><span class="mk-fill"></span>${span(hhmm(now), 2, TERTIARY)}</div>
      <div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${disc(S)}</div>${side(W, iH, lines)}`);
  },

  // The cell becomes the sky for the time of day (dawn, day, dusk, night with stars), the sun or moon on its arc.
  sky(now, box, view) {
    const c = setup(box, 'sky', view), { gw, gh, W, H } = c, m = now.getHours() * 60 + now.getMinutes(), t = hhmm(now);
    const sun = view.sun || { rise: 420, set: 1140 }, len = wrap(sun.set - sun.rise), day = wrap(m - sun.rise) < len;
    const near = (a) => Math.min(wrap(m - a), wrap(a - m)) < 60;
    const phase = near(sun.rise) ? 'dawn' : near(sun.set) ? 'dusk' : day ? 'day' : 'night';
    const f = day ? wrap(m - sun.rise) / (len || 1) : wrap(m - sun.set) / (1440 - len || 1);
    const bx = 8 + f * 84, by = 78 - Math.sin(Math.PI * f) * 58, R = Math.min(W, H) * 0.09;
    const r = rng(7), stars = phase === 'night' ? Array.from({ length: 40 }, () => `<i style="position:absolute;left:${(r() * 100).toFixed(1)}%;top:${(r() * 70).toFixed(1)}%;width:2px;height:2px;border-radius:50%;background:#fff;opacity:${(0.3 + r() * 0.6).toFixed(2)}"></i>`).join('') : '';
    const orb = day ? 'radial-gradient(circle,#fff6c8 0 40%,#ffd60a 41% 60%,rgba(255,214,10,0) 72%)' : 'radial-gradient(circle at 40% 40%,#f2f2f7 0 50%,#c7c7d1 58%,rgba(200,200,220,0) 72%)';
    // Fills the pane, padding included: the widget's body is position:relative inside the padding.
    const bg = `<div style="position:absolute;inset:calc(var(--pane-pad) * -1);background:${SKIES[phase]};overflow:hidden;z-index:0">${stars}<i style="position:absolute;left:${bx.toFixed(1)}%;top:${by.toFixed(1)}%;width:${(R * 2.4).toFixed(2)}vmin;height:${(R * 2.4).toFixed(2)}vmin;margin:${(-R * 1.2).toFixed(2)}vmin;border-radius:50%;background:${orb}"></i></div>`;
    const when = view.sun ? (day ? ` · sunset ${hm(sun.set)}` : ` · sunrise ${hm(sun.rise)}`) : '';
    const dates = [...(gw >= 5 && when ? [dateLong(now) + when, dateShort(now) + when] : []), dateLong(now), dateShort(now)];
    const time = (fz) => `<b class="w-big" style="${fs(fz)};text-shadow:0 .4vmin 2vmin rgba(0,0,0,.35)">${t}</b>`;
    if (gh === 1) { const fz = Math.min(H * 0.8, W * 0.5 / textW(t, 1)); return out(c, `${bg}<div style="position:relative;flex:1;display:flex">${row(c, [{ html: time(fz), w: textW(t, fz) }, [dates, 2.2, ';font-weight:600;color:rgba(255,255,255,.9)']], 2)}</div>`); }
    const fz = clamp(Math.min(H * (gh <= 2 ? 0.5 : 0.3), W * 0.2, W / textW(t, 1)), 2, 16), date = pick(dates, W, 2.2);
    return out(c, `${bg}<div style="position:relative;display:flex;flex-direction:column;flex:1;justify-content:flex-end;min-height:0">${time(fz)}${date ? span(date, 2.2, ';font-weight:600;color:rgba(255,255,255,.9)') : ''}</div>`);
  },

  // Twelve dots: the hour dot white and large, the minute dot orange, a small dot for the seconds; the time under it.
  dots(now, box, view) {
    const c = setup(box, 'dots', view), { gh } = c, S = faceSize(c, 4), hi = now.getHours() % 12, mi = Math.round(now.getMinutes() / 5) % 12;
    const at = (i, r) => [50 + Math.sin(i * Math.PI / 6) * r, 50 - Math.cos(i * Math.PI / 6) * r];
    let s = '';
    for (let i = 0; i < 12; i++) if (i !== hi && i !== mi) s += `<circle cx="${at(i, 40)[0]}" cy="${at(i, 40)[1]}" r="2.2" fill="rgba(255,255,255,.25)"/>`;
    // The minute dot over the hour dot, so both show when they share a place.
    s += `<circle cx="${at(hi, 40)[0]}" cy="${at(hi, 40)[1]}" r="7" fill="#fff" opacity=".95"/><circle cx="${at(mi, 40)[0]}" cy="${at(mi, 40)[1]}" r="5" fill="${ACCENT}" opacity=".95"/>`;
    if (view.seconds) { const [x, y] = at(now.getSeconds() / 5, 28); s += `<circle cx="${x}" cy="${y}" r="1.6" fill="${ACCENT}"/>`; }
    return out(c, faced(c, S, face(S, s), [[hhmm(now), gh === 1 ? 3 : 4.6, THIN], [['White: hour · orange: minutes', 'Hour white, minute orange'], 2, MUTED]],
      span(hhmm(now), 2, TERTIARY + ';font-weight:600;align-self:center;margin-top:.6vmin')));
  },

  // A ring that runs down, the time left and when it ends; chips for 5, 10 and 25 minutes. The widget handles the taps
  // on [data-timer]; when it is done the ring flashes (the ck-flash animation in the widget CSS, none under reduced motion).
  timer(now, box, view) {
    const c = setup(box, 'timer', view), { gw, gh, W, H } = c, tm = view.timer || { state: 'idle', total: 1500, left: 1500 };
    const total = Math.max(1, Math.round(tm.total) || 0), state = tm.state;
    const left = state === 'idle' ? total : state === 'done' ? 0 : clamp(Math.round(tm.left) || 0, 0, total);
    const mmss = `${Math.floor(left / 60)}:${pad(left % 60)}`, L = 2 * Math.PI * 44;
    const sub = state === 'running' ? (tm.endsAt instanceof Date && num(tm.endsAt.getTime()) ? `ends ${hhmm(tm.endsAt)}` : '') : { idle: 'Tap to start', paused: 'Paused', done: 'Done' }[state] || '';
    const hint = { idle: 'Tap to start', running: 'Tap to pause', paused: 'Tap to resume', done: 'Tap to stop' }[state] || '';
    const ring = (S) => {
      const inner = S * 0.62, tf = Math.min(S * 0.17, inner / textW(mmss, 1)), subT = tf >= 2 && tf + 3 <= inner ? pick(sub, inner, 2) : '';
      const mid = tf >= 2 ? `<b class="w-big" style="${fs(tf)}">${mmss}</b>${subT ? span(subT, 2, MUTED) : ''}` : '';
      return { w: S, mid, html: `<div data-timer="toggle" class="${state === 'done' ? 'ck-flash' : ''}" style="flex:none;cursor:pointer">${face(S, `<circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="6"/><circle cx="50" cy="50" r="44" fill="none" stroke="${ACCENT}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, L * left / total)} ${L}" transform="rotate(-90 50 50) scale(1 -1) translate(0 -100)"/>`, mid)}</div>` };
    };
    const chip = (mins) => ({ html: `<span data-timer="${mins}" style="${fs(2)};font-weight:600;padding:.4vmin 1.4vmin;border-radius:99px;white-space:nowrap;cursor:pointer;${total === mins * 60 ? `background:${ACCENT};color:#000;text-shadow:none` : 'background:rgba(255,255,255,.1)'}">${mins} min</span>`, w: textW(`${mins} min`, 2) + 2.8 });
    const chipList = [5, 10, 25].map(chip), chipsW = chipList.reduce((a, x) => a + x.w, 2);
    const chips = `<div class="mk-row" style="gap:1vmin;justify-content:center;flex:none">${chipList.map((x) => x.html).join('')}</div>`;
    if (gh === 1) { const r = ring(H); return out(c, row(c, [r, [mmss, 3, THIN], [sub, 2.2, MUTED], ...chipList], 1.6)); }
    if (gh <= 2) {
      if (gw < 4) return out(c, `<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${ring(Math.min(W, H)).html}</div>`);
      const r = ring(H), avail = W - H - 3;
      return out(c, `<div class="mk-row" style="flex:1;gap:3vmin">${r.html}<div style="display:flex;flex-direction:column;gap:1vmin;min-width:0">${pick('Focus timer', avail, 2.3) ? span('Focus timer', 2.3, MUTED) : ''}${r.mid ? '' : span(mmss, 3, THIN)}${chipsW <= avail ? chips : ''}</div></div>`);
    }
    const withChips = gh >= 4 && chipsW <= W, S = Math.min(W, H - 4 - (withChips ? 4.4 : 0)), h2 = pick(hint, W - textW('Focus timer', 2.3) - 1.4, 2);
    return out(c, `<div class="mk-row"><span class="w-title">${pick('Focus timer', W, 2.3) ? 'Focus timer' : 'Timer'}</span><span class="mk-fill"></span>${h2 ? span(h2, 2, TERTIARY) : ''}</div>
      <div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${ring(S).html}</div>${withChips ? chips : ''}`);
  },

  // One dot per day of the year, the days gone filled, today in orange, how many days are left.
  year(now, box, view) {
    const c = setup(box, 'year', view), { gh, W, H } = c, y = now.getFullYear(), n = dayOfYear(new Date(y, 11, 31)), today = dayOfYear(now);
    const left = `${days(n - today)} left`;
    if (gh === 1) return out(c, row(c, [[String(y), 2.2, ';font-weight:600'], [left, 2.2, MUTED], { html: `<div style="flex:1;min-width:4vmin;height:.8vmin;border-radius:99px;background:rgba(255,255,255,.1)"><i style="display:block;height:100%;width:${(today / n * 100).toFixed(1)}%;border-radius:99px;background:${ACCENT}"></i></div>`, w: 4 }], 2));
    const gH = H - 4.4;
    let best = null; // the columns that give the largest dots
    for (let k = 7; k <= 120; k++) { const s = Math.min(W / k, gH / Math.ceil(n / k)); if (!best || s > best.s) best = { k, s }; }
    const dot = (best.s * 0.62).toFixed(2), sz = best.s.toFixed(3);
    const grid = Array.from({ length: n }, (_, i) => `<i style="width:${dot}vmin;height:${dot}vmin;border-radius:50%;background:${i + 1 < today ? 'rgba(255,255,255,.75)' : i + 1 === today ? `${ACCENT};box-shadow:0 0 ${dot}vmin ${ACCENT}` : 'rgba(255,255,255,.12)'}"></i>`).join('');
    const l2 = pick(left, W - textW(String(y), 2.3) - 1.4, 2);
    return out(c, `<div class="mk-row" style="margin-bottom:.6vmin;align-items:baseline"><span class="w-title">${y}</span><span class="mk-fill"></span>${l2 ? span(l2, 2, MUTED) : ''}</div>
      <div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0"><div style="display:grid;grid-template-columns:repeat(${best.k},${sz}vmin);grid-auto-rows:${sz}vmin;align-items:center;justify-items:center">${grid}</div></div>`);
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

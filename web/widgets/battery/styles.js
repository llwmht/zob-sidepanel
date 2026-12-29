// The Battery styles, ported from protos/liquid-glass/battery.html. Each one takes the app's `battery` reply (or an
// older page's {level, charging}), the body box {w, h, u} (px, u = 1vmin) and the view {now, idPrefix}, and returns
// {html, charts} as the other styled widgets. Words, colour and time come from stateOf. Text is sized with textW so
// nothing clips from 2×1 to 12×8; one cell high, rings and dials become a small mark with the % beside it.
import { cells, textW, esc } from '../draw.js';
import { stateOf, pointsOf, SRC, GREEN, ORANGE } from './format.js';

const MIN = 60000, DAY = 24 * 60 * MIN;
const L2 = 'var(--label-2)', TRACK = 'rgba(255,255,255,.14)';
const vm = (v) => `${v.toFixed(2)}vmin`, fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const SHORT = { full: 'Full', charging: 'Charging', held: 'Held', plugged: 'Plugged in' };

function setup(b, box, view) {
  const st = stateOf(b, (view && +view.now) || Date.now()), low = st.kind === 'battery' && st.level <= 20;
  return {
    ...cells(box), W: box.w / box.u, H: box.h / box.u, st, low, bolt: st.kind === 'charging',
    words: [st.words, SHORT[st.kind] || (low ? 'Low' : 'Battery')], // long to short
    time: st.time ? [st.time, st.time.replace(/^Full in | left$/g, '')] : [],
  };
}
const out = (html) => ({ html, charts: [] });

// The first of the candidates whose text fits `avail` vmin at `size`, else ''.
const pick = (list, avail, size) => list.find((s) => textW(s, size) <= avail) || '';
const span = (s, size, more = '') => `<span style="${fs(size)};white-space:nowrap${more}">${s}</span>`;
const BOLD = ';font-weight:600', MUTED = `;color:${L2}`;
// The largest size from `max` down to 2 at which wOf(size) fits `avail`; 0 when not even 2 does.
const fit = (wOf, avail, max) => { let s = Math.max(2, max); while (s > 2 && wOf(s) > avail) s -= 0.2; return wOf(s) <= avail ? s : 0; };

const pct = (c, size, weight = 300) => `<b style="${fs(size)};font-weight:${weight};letter-spacing:-.02em;line-height:1;white-space:nowrap;color:${c.low ? c.st.colour : '#fff'}">${c.st.level}<small style="font-size:max(2vmin,.45em);font-weight:500;color:${L2}">%</small></b>`;
const pctW = (c, size) => textW(String(c.st.level), Math.max(2, size)) + textW('%', Math.max(2, size * 0.45));
const bolt = (s, col = GREEN) => `<svg viewBox="0 0 24 24" style="width:${vm(s)};height:${vm(s)};flex:none"><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="${col}"/></svg>`;

// One line of items in order while they fit: an item is [html, width in vmin] or {list, size, more} (candidates).
function line(c, items, gap = 1.4, style = 'flex:1') {
  let left = c.W + gap;
  const html = [];
  for (const it of items) {
    let p = it;
    if (!Array.isArray(it)) { const s = pick(it.list, left - gap, it.size); p = s && [span(s, it.size, it.more), textW(s, it.size)]; }
    if (!p) continue;
    if (p[1] + gap > left) break;
    left -= p[1] + gap;
    html.push(p[0]);
  }
  return `<div class="mk-row" style="${style};gap:${gap}vmin;white-space:nowrap">${html.join('')}</div>`;
}
const wordsColour = (c) => (c.low ? `;color:${c.st.colour}` : '');
// One cell high: the mark, the bolt while charging, the %, the state and the time, as many as fit.
const strip = (c, mark, markW, { ps = Math.min(3.4, c.H * 0.7), boltToo = true, weight = 400 } = {}) => line(c, [
  ...(mark ? [[mark, markW]] : []), ...(c.bolt && boltToo ? [[bolt(2.4), 2.4]] : []), [pct(c, ps, weight), pctW(c, ps)],
  { list: c.words, size: 2.2, more: BOLD + wordsColour(c) }, { list: c.time, size: 2, more: MUTED }]);

// The state (and the time) in a column `avail` vmin wide.
function texts(c, avail, size, timed = true, center = false) {
  // The long words, smaller before the short ones.
  const [w, ws] = [[c.words[0], size], [c.words[0], Math.min(size, 2.1)], [c.words[1], size], [c.words[1], 2]].find(([x, z]) => textW(x, z) <= avail) || [];
  const t = timed ? pick(c.time, avail, tsz(size)) : '';
  return `<div style="display:flex;flex-direction:column;gap:.4vmin;min-width:0${center ? ';align-items:center;text-align:center' : ''}">${w ? span(w, ws, BOLD + wordsColour(c)) : ''}${t ? span(t, tsz(size), MUTED) : ''}</div>`;
}
const tsz = (size) => Math.max(2, size * 0.85); // the time under the state
const textsH = (c, size, timed) => size * 1.25 + (timed && c.time.length ? tsz(size) * 1.25 + 0.4 : 0);
// The state's size: from `min` in small cells up to 4.4vmin in large ones.
const grow = (v, min) => Math.max(min, Math.min(4.4, v));
// A mark and its texts beside it (wide) or under it.
const layout = (side, mark, words) => `<div style="flex:1;display:flex;${side ? 'flex-direction:row;gap:2.6vmin' : 'flex-direction:column;gap:1vmin'};align-items:center;justify-content:center;min-height:0">${mark}${words}</div>`;
const holder = (w, h, inner) => `<div style="position:relative;flex:none;width:${vm(w)};height:${vm(h)}">${inner}</div>`;
// The bolt (while charging) and the % centred in a mark whose inside is `avail` vmin wide.
function inside(c, avail, max, extra = '', pad = 0) {
  const bs = (s) => (c.bolt ? s * 0.6 + 0.4 : 0), ps = fit((s) => pctW(c, s) + bs(s), avail, max) || 2;
  return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05${pad ? `;padding-top:${vm(pad)}` : ''}"><div class="mk-row" style="gap:.4vmin">${c.bolt ? bolt(ps * 0.6) : ''}${pct(c, ps)}</div>${extra}</div>`;
}

const ringSvg = (c) => `<svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%"><circle cx="50" cy="50" r="44" fill="none" stroke="${TRACK}" stroke-width="7"/><circle cx="50" cy="50" r="44" fill="none" stroke="${c.st.colour}" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="${c.st.level} 100" transform="rotate(-90 50 50)"/></svg>`;
function arcPath(r, a0, sweep, f) {
  const pt = (d) => [50 + r * Math.cos(d * Math.PI / 180), 50 + r * Math.sin(d * Math.PI / 180)], [x0, y0] = pt(a0), [x1, y1] = pt(a0 + sweep * f);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${sweep * f > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
// A 240° dial in a 100×86 box like PC stats' Gauges.
const dialSvg = (c) => `<svg viewBox="0 0 100 86" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><path d="${arcPath(42, 150, 240, 1)}" fill="none" stroke="${TRACK}" stroke-width="8" stroke-linecap="round"/><path d="${arcPath(42, 150, 240, Math.max(0.004, c.st.level / 100))}" fill="none" stroke="${c.st.colour}" stroke-width="8" stroke-linecap="round"/></svg>`;

// A battery outline W×H vmin filled to the level, lying or standing, with the bolt while charging (the cap outside).
function cellSvg(c, W, H, vertical) {
  const r = Math.min(W, H) * 0.18, f = c.st.level;
  const cap = vertical ? `left:30%;right:30%;top:-${vm(H * 0.07)};height:${vm(H * 0.07)}` : `top:30%;bottom:30%;right:-${vm(W * 0.05)};width:${vm(W * 0.05)}`;
  const fill = vertical ? `left:${vm(W * 0.06)};right:${vm(W * 0.06)};bottom:${vm(W * 0.06)};height:calc(${f}% - ${vm(W * 0.12)})` : `left:${vm(H * 0.1)};top:${vm(H * 0.1)};bottom:${vm(H * 0.1)};width:calc(${f}% - ${vm(H * 0.2)})`;
  return `<div style="position:relative;flex:none;width:${vm(W)};height:${vm(H)};border-radius:${vm(r)};box-shadow:inset 0 0 0 ${vm(Math.min(W, H) * 0.045)} rgba(255,255,255,.55)">
    <div style="position:absolute;${cap};border-radius:${vm(r * 0.4)};background:rgba(255,255,255,.55)"></div>
    <div style="position:absolute;${fill};border-radius:${vm(r * 0.6)};background:linear-gradient(${vertical ? '0deg' : '90deg'},${c.st.colour},${c.st.colour}cc)"></div>
    ${c.bolt ? `<div style="position:absolute;inset:0;display:grid;place-items:center">${bolt(Math.min(W, H) * 0.55, '#fff')}</div>` : ''}</div>`;
}

// The 24 h chart, ch vmin high: x by time over now − 24 h … now, the line and its area broken at gaps over 15 min
// (the app not running), green bands where the level rose while plugged.
function historySvg(c, pts, now, ch) {
  const x = (t) => ((t - now + DAY) / DAY * 100).toFixed(2), y = (v) => (40 - v * 0.4).toFixed(2);
  const runs = [];
  pts.forEach((p, i) => (i && p.t - pts[i - 1].t <= 15 * MIN ? runs[runs.length - 1].push(p) : runs.push([p])));
  let d = '', area = '', bands = '';
  for (const run of runs) {
    const seg = run.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)} ${y(p.level)}`).join('');
    d += seg;
    area += `${seg}L${x(run[run.length - 1].t)} 40L${x(run[0].t)} 40Z`;
    // One band per plugged stretch whose level rose, from its first rise to its last (flat steps inside don't split it).
    let s = null, e = null;
    run.forEach((p, i) => {
      if (i && p.plugged && run[i - 1].plugged && p.level > run[i - 1].level) { if (s === null) s = run[i - 1].t; e = p.t; }
      if ((!p.plugged || i === run.length - 1) && s !== null) { bands += `<rect x="${x(s)}" y="0" width="${(x(e) - x(s)).toFixed(2)}" height="40" fill="${GREEN}" opacity=".12"/>`; s = null; }
    });
  }
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" style="flex:none;width:100%;height:${vm(ch)};display:block;overflow:visible">${bands}<line x1="0" x2="100" y1="${y(20)}" y2="${y(20)}" stroke="rgba(255,255,255,.12)" stroke-dasharray="1 1.5" vector-effect="non-scaling-stroke"/><path d="${area}" fill="${c.st.colour}" opacity=".18"/><path d="${d}" fill="none" stroke="${c.st.colour}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
const STATUS = { full: 'Full', charging: 'Charging', held: 'Held', plugged: 'Plugged in', battery: 'Discharging' };

export const STYLES = {
  // Today's ring: the level round, the % inside (bolt while charging), the state and time under it or beside it.
  ring(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c;
    if (gh === 1) return out(strip(c, holder(H * 0.8, H * 0.8, ringSvg(c)), H * 0.8));
    const side = W / H > 1.6, timed = gh >= 3 || side, ts = grow(Math.min(W, H) * 0.05, 2.2);
    const S = side ? Math.min(H, W * 0.45) : Math.min(W, H - 1 - textsH(c, ts, timed));
    return out(layout(side, holder(S, S, ringSvg(c) + inside(c, S * 0.62, S * 0.26)), side ? texts(c, W - S - 2.6, grow(S * 0.07, 2.6)) : texts(c, W, ts, timed, true)));
  },

  // A drawn battery filled to the level, lying or standing with the cell's shape; the % and state beside or under.
  cell(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c;
    if (gh === 1) { const ch = H * 0.6; return out(strip(c, cellSvg(c, ch * 2, ch, false), ch * 2.1, { boltToo: false })); }
    const vertical = H > W * 1.2, ps0 = Math.min(12, Math.max(3, H * 0.3));
    if (vertical || W <= 26) { // the % and state under the battery
      const ps = fit((s) => pctW(c, s), W, vertical ? Math.min(6, ps0) : 3.2), timed = H >= 24, under = ps + 1.6 + textsH(c, 2.1, timed);
      const room = H - under - 1;
      const [cw, ch] = vertical ? [Math.min(W, room / 1.07 * 0.55), Math.min(room / 1.07, W * 1.6)] : (() => { const w = Math.min(W / 1.05, room * 2.2); return [w, Math.min(room, w * 0.45)]; })();
      const ch2 = vertical ? cw / 0.55 : ch;
      return out(`<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1vmin;min-height:0">${cellSvg(c, cw, ch2, vertical)}<div style="display:flex;flex-direction:column;align-items:center;gap:.6vmin">${pct(c, ps)}${texts(c, W, 2.1, timed, true)}</div></div>`);
    }
    const ts = grow(ps0 * 0.3, 2.1), tw = Math.min(W * 0.5, Math.max(pctW(c, ps0), textW(c.words[0], ts), c.time.length ? textW(c.time[0], tsz(ts)) : 0));
    const cw = Math.min((W - tw - 2.4) / 1.05, H * 2.4), ch = Math.min(H * 0.6, cw * 0.45), ps = fit((s) => pctW(c, s), tw, Math.min(ps0, Math.max(3, ch * 0.9))) || 2;
    // The gap clears the cap, which sticks out on the right.
    return out(`<div class="mk-row" style="flex:1;justify-content:center;gap:${vm(2.4 + cw * 0.05)}">${cellSvg(c, cw, ch, false)}<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${pct(c, ps)}${texts(c, tw, ts, H >= ps + 1.6 + textsH(c, ts, true))}</div></div>`);
  },

  // The % very large and thin (coloured when low), the state and the time under it.
  big(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c;
    const wOf = (s) => pctW(c, s) + (c.bolt ? s * 0.5 + 1 : 0);
    if (gh === 1) return out(strip(c, null, 0, { ps: fit((s) => pctW(c, s), W - (c.bolt ? 3.8 : 0), H * 0.95) || 2, weight: 300 }));
    const timed = H >= 20, ts = grow(H * 0.045, 2.4), s = fit(wOf, W, (H - 1 - textsH(c, ts, timed)) / 0.9) || 2;
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:1vmin;min-height:0"><div class="mk-row" style="gap:1vmin">${c.bolt ? bolt(s * 0.5) : ''}${pct(c, s).replace('line-height:1;', 'line-height:.9;')}</div>${timed ? texts(c, W, ts) : line(c, [{ list: c.words, size: 2.4, more: BOLD + wordsColour(c) }, { list: c.time, size: 2.1, more: MUTED }], 1.4, 'flex:none')}</div>`); // low: the time beside the state when it fits
  },

  // A 240° dial like PC stats' Gauges, the % and a word inside, the state and time beside or under.
  gauge(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c;
    if (gh === 1) { const S = H * 0.9 / 0.86; return out(strip(c, holder(S, S * 0.86, dialSvg(c)), S)); }
    const side = W / H > 1.6, timed = gh >= 3 || side, ts = grow(Math.min(W, H) * 0.05, 2.2);
    const S = side ? Math.min(W * 0.5, H * 1.05) : Math.min(W * 0.9, H * 1.05, (H - 1 - textsH(c, ts, timed)) / 0.86);
    const ns = Math.max(2, S * 0.1), word = S >= 18 ? pick([c.words[1]], S * 0.55, ns) : '';
    const extra = word ? span(word, ns, `${BOLD};color:${L2};margin-top:.4vmin`) : '';
    return out(layout(side, holder(S, S * 0.86, dialSvg(c) + inside(c, S * 0.55, S * 0.24, extra, S * 0.06)), side ? texts(c, W - S - 2.6, grow(S * 0.07, 2.4)) : texts(c, W, ts, timed, true)));
  },

  // The level over the last 24 h, the area under it, charging shaded green, a dotted 20 % line; the % and state on
  // top, "24 h ago … Now" under it. Big when there is no room or under 1 h of history.
  history(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c, now = (view && +view.now) || Date.now();
    const pts = pointsOf(b && b.history, now).filter((p) => p.t >= now - DAY), ch = H - 7 - (gh >= 3 ? 3 : 0);
    if (gh === 1 || ch < 4 || pts.length < 2 || pts[pts.length - 1].t - pts[0].t < 60 * MIN) return STYLES.big(b, box, view);
    const head = line(c, [[pct(c, 4.6, 400), pctW(c, 4.6)], { list: c.words, size: 2.2, more: BOLD + wordsColour(c) }, ['<span class="mk-fill"></span>', 0], { list: c.time, size: 2.1, more: MUTED }], 1.4, 'flex:none;margin-bottom:1vmin');
    const foot = gh >= 3 ? `<div class="mk-row" style="flex:none;margin-top:.6vmin">${span('24 h ago', 2, MUTED)}<span class="mk-fill"></span>${span('Now', 2, MUTED)}</div>` : '';
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0">${head}${historySvg(c, pts, now, ch)}${foot}</div>`);
  },

  // Level, power, status, time, temperature and health as label / value rows, 2 columns when wide, as many as fit.
  details(b, box, view) {
    const c = setup(b, box, view), { W, H } = c, k = c.st.kind;
    b = b || {};
    const health = typeof b.health === 'string' && b.health ? b.health.replace(/\b\w/g, (x) => x.toUpperCase()) : '—';
    const rows = [['Level', `${c.st.level}%`, c.st.colour], ['Power', Object.prototype.hasOwnProperty.call(SRC, b.plugged) ? SRC[b.plugged] : k === 'battery' ? 'Battery' : 'Plugged in'], ['Status', STATUS[k]],
      [k === 'charging' ? 'Full in' : 'Time left', c.time[1] || '—'], ['Temperature', Number.isFinite(b.temperature) ? `${b.temperature.toFixed(1)} °C` : '—'],
      ['Health', health, health === '—' || health === 'Good' ? '' : ORANGE]];
    const per = Math.max(1, Math.floor((H + 0.6) / 4.4)), cols = W > 52 && rows.length > per ? 2 : 1, shown = rows.slice(0, per * cols);
    return out(`<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-flow:column;grid-template-rows:repeat(${Math.min(per, Math.ceil(shown.length / cols))},4.4vmin);column-gap:3vmin;align-content:center;min-height:0">${shown.map(([key, v, col]) => `<div class="mk-row" style="gap:1vmin;border-bottom:1px solid rgba(255,255,255,.07)"><span class="mk-ell mk-fill" style="${fs(2.2)}${MUTED}">${key}</span>${span(esc(v), 2.4, BOLD + (col ? `;color:${col}` : ''))}</div>`).join('')}</div>`);
  },

  // Ten bars lighting up to the level (the last one paler while charging), the % and state beside or under.
  segments(b, box, view) {
    const c = setup(b, box, view), { gh, W, H } = c, on = Math.round(c.st.level / 10);
    const bars = (w, h) => `<div style="display:flex;flex:none;gap:${vm(Math.min(0.6, w * 0.03))};width:${vm(w)};height:${vm(h)}">${Array.from({ length: 10 }, (_, i) => `<i style="flex:1;border-radius:${vm(Math.min(0.6, w * 0.03))};background:${i < on ? c.st.colour : TRACK}${c.bolt && i === on - 1 ? ';opacity:.55' : ''}"></i>`).join('')}</div>`;
    if (gh === 1) { const bw = Math.min(W * 0.4, 24); return out(strip(c, bars(bw, H * 0.6), bw, { boltToo: false })); }
    if (W / H > 1.5) {
      const tw = Math.min(20, W * 0.35), ps = fit((s) => pctW(c, s), tw, Math.min(H * 0.45, 7)) || 2;
      return out(`<div class="mk-row" style="flex:1;justify-content:center;gap:2.4vmin">${bars(W - tw - 2.4, Math.max(3, Math.min(H * 0.7, 16)))}<div style="display:flex;flex-direction:column;gap:.6vmin;width:${vm(tw)}">${pct(c, ps)}${texts(c, tw, 2.1, H >= ps + 1.6 + textsH(c, 2.1, true))}</div></div>`);
    }
    const ps = fit((s) => pctW(c, s), W, 5) || 2, timed = H - ps - 2.6 - textsH(c, 2.1, true) >= 6, bh = Math.max(3, Math.min(30, H - ps - 2.6 - textsH(c, 2.1, timed)));
    return out(`<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1vmin;min-height:0">${bars(W, bh)}<div style="display:flex;flex-direction:column;align-items:center;gap:.6vmin">${pct(c, ps)}${texts(c, W, 2.1, timed, true)}</div></div>`);
  },

  // One line: a small battery, the %, the state, the time and the temperature, as many as fit.
  strip(b, box, view) {
    const c = setup(b, box, view), { H } = c, h = Math.min(4, H * 0.6), ps = Math.min(3.4, H * 0.7), t = b && b.temperature;
    return out(line(c, [[cellSvg(c, h * 2, h, false), h * 2.1], [pct(c, ps, 500), pctW(c, ps)], { list: c.words, size: 2.2, more: BOLD + wordsColour(c) },
      ['<span class="mk-fill"></span>', 0], { list: c.time, size: 2.1, more: MUTED }, { list: Number.isFinite(t) ? [`${Math.round(t)} °C`] : [], size: 2, more: MUTED }]));
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

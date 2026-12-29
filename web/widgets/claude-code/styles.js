// The Claude Code styles, ported from protos/liquid-glass/claude-code.html. Each one takes `claude` ({usage, sessions}
// from pc.state), the body box {w, h, u} (px, u = 1vmin) and the view {now, idPrefix, stale, window}, and returns
// an HTML string plus chart callbacks, as in Weather: every <div class="mk-chart" data-c="i"> is filled by the widget with
// <svg viewBox="0 0 w h">${charts[i](w, h)}</svg> (only Timeline needs one; the others draw in vmin from the box).
// Text is sized with textW so nothing clips from 2×1 to 12×8. Attention's glow relies on a position:relative body
// inside the pane padding, as Weather's Hero.
import { esc, cells, textW } from '../draw.js';
import { limits, formatAge, formatTokens, pace, WINDOW_MS } from './format.js';

const L2 = 'var(--label-2)', L3 = 'var(--label-3)', GREY = '#8e8e93';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const STATE = {
  permission: ['#ff453a', 'Needs permission', 'PERMISSION', 'Permission'],
  waiting: ['#ffd60a', 'Waiting for you', 'YOUR TURN', 'Your turn'],
  working: ['#30d158', 'Working', 'WORKING', 'Working'],
};
const RANK = { permission: 0, waiting: 1 }; // any other state counts as working
const stateOf = (s) => (Object.prototype.hasOwnProperty.call(STATE, s.state) && STATE[s.state]) || STATE.working;
const rank = (s) => (Object.prototype.hasOwnProperty.call(RANK, s.state) ? RANK[s.state] : 2);
const waits = (s) => rank(s) < 2;
const TITLE_H = 3.7; // the title row and its margin, in vmin

// Sessions needing a permission first, then waiting, then working; the order among equals is kept.
const ordered = (list) => (Array.isArray(list) ? list : []).filter(Boolean).map((s, i) => [s, i])
  .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([s]) => s);
const nameOf = (s) => String(s.project || 'Session');
const doing = (s, sep = ' · ') => [s.tool, s.detail].filter((x) => typeof x === 'string' && x).join(sep);

// 108 min → "1 h 48", 2 days 5 hours → "2 d 5 h".
const leftText = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 60 ? m + ' min' : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
};

// The limits, the sessions in order and the cell in grid units and vmin (W, H); id() gives svg ids unique within one
// render, view.idPrefix between widgets.
function setup(claude, box, view, name) {
  let n = 0;
  const charts = [], id = () => `${view.idPrefix || ''}cc-${name}-${n++}`;
  const chart = (fn, style = '') => {
    const cid = id();
    charts.push((w, h) => fn(w, h, cid));
    return `<div class="mk-chart" style="${style}" data-c="${charts.length - 1}"></div>`;
  };
  const usage = (claude && claude.usage) || null;
  return {
    ...box, ...cells(box), W: box.w / box.u, H: box.h / box.u, charts, id, chart, now: +view.now || Date.now(),
    usage, L: limits(usage), S: ordered(claude && claude.sessions), stale: view.stale === true,
  };
}
const out = (c, html) => ({ html, charts: c.charts });

// The first of the candidates whose text fits `avail` vmin at `size`, else ''.
const pick = (list, avail, size) => [].concat(list).find((s) => s && textW(s, size) <= avail) || '';
// The text cut with an ellipsis to fit `avail` vmin at `size`.
const cut = (s, avail, size) => {
  if (textW(s, size) <= avail) return s;
  while (s.length > 1 && textW(s + '…', size) > avail) s = s.slice(0, -1);
  return s + '…';
};
const span = (s, size, more = '') => `<span style="${fs(size)};white-space:nowrap${more}">${s}</span>`;
const MUTED = `;color:${L2};font-weight:600`, FAINT = `;color:${L3}`;
const cand = (list, size, more = '') => ({ list: [].concat(list), size, more });

// One line of items in order while they fit: an item is [html, width in vmin] or cand(texts, size, style).
function line(c, items, gap = 1.6, style = 'flex:1') {
  let left = c.W + gap;
  const html = [];
  for (const it of items) {
    let p = it;
    if (!Array.isArray(it)) { const s = pick(it.list, left - gap, it.size); p = s && [span(esc(s), it.size, it.more), textW(s, it.size)]; }
    if (!p) continue;
    if (p[1] + gap > left) break;
    left -= p[1] + gap;
    html.push(p[0]);
  }
  return `<div class="mk-row" style="${style};gap:${gap}vmin;white-space:nowrap">${html.join('')}</div>`;
}

// "Claude Code" on the left, the first of `right` that fits beside it.
function title(c, right = []) {
  const tw = textW('Claude Code', 2.3) + 1, r = pick(right, c.W - tw - 1.4, 2); // + the title's letter spacing
  return `<div class="mk-row" style="flex:none;margin-bottom:.8vmin"><span class="w-title" style="white-space:nowrap">Claude Code</span><span class="mk-fill"></span>${r ? span(esc(r), 2, FAINT) : ''}</div>`;
}

const dot = (col, d = 1.4) => `<i style="flex:none;display:inline-block;width:${d}vmin;height:${d}vmin;border-radius:50%;background:${col};box-shadow:0 0 1vmin ${col}88"></i>`;
const pct = (p, size, col = '#fff', weight = 300) => `<b style="${fs(size)};font-weight:${weight};line-height:1;color:${col};white-space:nowrap">${p}<small style="font-size:max(2vmin,.55em);font-weight:500;color:${L2}">%</small></b>`;
const pctW = (p, size) => textW(String(p), Math.max(2, size)) + textW('%', Math.max(2, size * 0.55));
// The largest size up to `max` at which the % fits `avail` vmin; 0 when not even 2vmin does.
const pctFit = (p, avail, max) => { let s = Math.max(2, max); while (s > 2 && pctW(p, s) > avail) s -= 0.2; return pctW(p, s) <= avail ? s : 0; };

const isStale = (c, l) => c.stale || l.stale || (l.resetsAt !== null && l.resetsAt <= c.now); // or its window has reset since
const pctCol = (c, l) => (isStale(c, l) ? L3 : l.percent >= 75 ? l.colour : '#fff');
const arcCol = (c, l) => (isStale(c, l) ? GREY : l.colour); // bars, rings and dials
// The reset in words, long to short: "Resets in 1 h 48" (or "1 h 48 left"), or "Updated 40 min ago" when stale.
function resetTexts(c, l, suffix = '') {
  if (isStale(c, l)) {
    const at = l.stale && l.updatedAt !== null ? l.updatedAt : Date.parse(c.usage && c.usage.updatedAt);
    if (isNaN(at)) return ['Not up to date', 'Old'];
    const a = formatAge(c.now - at);
    return [`Updated ${a} ago`, `${a} ago`];
  }
  if (l.resetsAt === null) return [];
  const t = leftText(l.resetsAt - c.now);
  return suffix ? [`${t} ${suffix}`, t] : [`Resets in ${t}`, t];
}
const ageOf = (c, s) => { const t = Date.parse(s.since); return isNaN(t) ? '' : formatAge(c.now - t); };

// A limit on one line: its short name and %.
const limItem = (c, l, size = 2.6) => [`<span class="mk-row" style="gap:.6vmin">${span(esc(l.short), 2, MUTED)}${pct(l.percent, size, pctCol(c, l), 400)}</span>`, textW(l.short, 2) + 0.6 + pctW(l.percent, size)];
// A session on one line: its dot and project, the age when asked.
const sessItem = (c, s, age = false, size = 2.2) => {
  let a = age ? ageOf(c, s) : '';
  if (a && c.W - 2.8 - textW(a, 2) < 10) a = ''; // the name first
  const nm = cut(nameOf(s), Math.min(22, c.W - 3.2 - (a ? 0.6 + textW(a, 2) : 0)), size); // 1 vmin spare against the estimate
  return [`<span class="mk-row" style="gap:.6vmin">${dot(stateOf(s)[0], 1.6)}${span(esc(nm), size, ';font-weight:600')}${a ? span(a, 2, FAINT) : ''}</span>`, 2.2 + textW(nm, size) + (a ? 0.6 + textW(a, 2) : 0)];
};

// Token counts (no percentages from Claude) or nothing yet, as lines of candidates.
function usageLines(c) {
  const u = c.usage;
  if (!u || u.source !== 'tokens') return [['No usage yet', 'No usage']];
  const rows = [['5 h', u.fiveHour], ['7 d', u.sevenDay]].filter(([, w]) => w && Number.isFinite(w.tokens))
    .map(([n, w]) => [`${n} · ${formatTokens(w.tokens)} tokens`, `${n} · ${formatTokens(w.tokens)}`]);
  return [...rows, ['This PC']];
}
// Those lines filling `avail` vmin wide and `H` high.
const usageBlock = (c, avail, H) => {
  let used = 0;
  return `<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${usageLines(c).map((cands, i, all) => {
    const s = pick(cands, avail, 2.2);
    if (!s || used + 3.4 > H) return '';
    used += 3.4;
    return span(esc(s), 2.2, i === all.length - 1 ? FAINT : MUTED);
  }).join('')}</div>`;
};
// A limit style with no limits to draw: the token counts, or "No usage yet".
function noLimits(c) {
  if (c.gh === 1) return out(c, line(c, usageLines(c).map((l, i, all) => cand(l, 2.2, i === all.length - 1 ? FAINT : MUTED))));
  return out(c, `${c.gh >= 3 ? title(c) : ''}${usageBlock(c, c.W, c.H - (c.gh >= 3 ? TITLE_H : 0))}`);
}
// A session style with no session.
function noSessions(c) {
  const words = ['No open sessions', 'No sessions'];
  if (c.gh === 1) return out(c, line(c, [cand(words, 2.2, MUTED)]));
  return out(c, `${c.gh >= 3 ? title(c) : ''}<div class="mk-row" style="flex:1">${span(esc(pick(words, c.W, 2.2) || 'None'), 2.2, MUTED)}</div>`);
}

// A usage bar: name and % over the bar, the reset (and the note when asked) under it, all within `avail` vmin.
function bar(c, l, avail, o = {}) {
  const big = o.big || 2.6, name = pick(o.short ? [l.short] : [l.name, l.short], avail - pctW(l.percent, big) - 1.4, 2.1);
  const resets = resetTexts(c, l), reset = o.reset ? pick([...(o.note && l.note ? resets.map((t) => `${l.note} · ${t}`) : []), ...resets], avail, 2) : '';
  return `<div style="display:flex;flex-direction:column;gap:.5vmin;min-width:0;flex:1">
    <div class="mk-row">${name ? span(esc(name), 2.1, MUTED) : ''}<span class="mk-fill"></span>${pct(l.percent, big, pctCol(c, l), 500)}</div>
    <div style="position:relative;height:1vmin;border-radius:99px;background:rgba(255,255,255,.1)"><i style="position:absolute;inset:0 auto 0 0;width:${l.percent}%;border-radius:99px;background:${arcCol(c, l)}"></i></div>
    ${reset ? span(esc(reset), 2, FAINT) : ''}</div>`;
}
const barH = (reset) => (reset ? 7.4 : 4.4);

// A session row: dot, project, tool · detail when asked, age when asked.
function sessRow(c, s, o = {}) {
  const d = o.detail ? doing(s) : '', a = o.age ? ageOf(c, s) : '';
  return `<div class="mk-row" style="gap:1.2vmin;flex:none">${dot(stateOf(s)[0])}<div style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mk-ell" style="${fs(2.3)};font-weight:600">${esc(nameOf(s))}</span>${d ? `<span class="mk-ell" style="${fs(2)}${FAINT}">${esc(d)}</span>` : ''}</div>${a ? span(a, 2, FAINT) : ''}</div>`;
}

// A ring S vmin wide, with the % (and the name when there is room) inside when it fits.
function ring(c, l, S, inside = true) {
  const C = 2 * Math.PI * 42, ps = inside ? pctFit(l.percent, S * 0.62, S * 0.22) : 0;
  const name = ps && S >= 16 && textW(l.short, 2) <= S * 0.55 ? l.short : '';
  return `<div style="position:relative;flex:none;width:${S.toFixed(2)}vmin;height:${S.toFixed(2)}vmin"><svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="9"/><circle cx="50" cy="50" r="42" fill="none" stroke="${arcCol(c, l)}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * l.percent / 100).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 50 50)"/></svg>
    ${ps ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">${pct(l.percent, ps, pctCol(c, l))}${name ? span(esc(name), 2, MUTED) : ''}</div>` : ''}</div>`;
}

// k of n items in a grid of `cols` columns, each S vmin square with `under` vmin of text under it, as large as fits;
// fewer items when not even `minS` fits.
function gridFit(n, W, H, under, minS) {
  for (let k = n; k >= 1; k--) {
    let best = null;
    for (let cols = 1; cols <= k; cols++) {
      const rows = Math.ceil(k / cols), S = Math.min((W - (cols - 1) * 2) / cols, (H - rows * under - (rows - 1) * 1.4) / rows);
      if (!best || S > best.S) best = { k, cols, S };
    }
    if (best.S >= minS || k === 1) return { ...best, S: Math.max(1, best.S) };
  }
}
const grid = (cols, inner) => `<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:1.4vmin 2vmin;align-content:center;justify-items:center;align-items:center;min-height:0">${inner}</div>`;
const col = (inner, gap = 0.6) => `<div style="display:flex;flex-direction:column;align-items:center;gap:${gap}vmin;min-width:0">${inner}</div>`;

// The limits as nested rings S vmin wide, the first one outside.
function ringsSvg(c, L, S, thick) {
  const th = Math.min(100 * thick, 42 / (L.length * 1.3 + 0.3)), gap = th * 0.3; // the inner ring keeps a hole
  return `<svg viewBox="0 0 100 100" style="flex:none;width:${S.toFixed(2)}vmin;height:${S.toFixed(2)}vmin;transform:rotate(-90deg)">${L.map((l, i) => {
    const r = (50 - th / 2 - i * (th + gap)).toFixed(2), C = 2 * Math.PI * r;
    const col = arcCol(c, l);
    return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-opacity=".2" stroke-width="${th.toFixed(2)}"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="${th.toFixed(2)}" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, C * l.percent / 100).toFixed(2)} ${C.toFixed(2)}"/>`;
  }).join('')}</svg>`;
}

// A 240° dial S vmin wide like PC stats' Gauges, with the % (and the name when there is room) inside when it fits.
function dial(c, l, S, inside = true, named = true) {
  const r = 45, a0 = 150, sweep = 240, id = c.id(), f = clamp(l.percent / 100, 0.004, 1);
  const pt = (a) => { const t = a * Math.PI / 180; return [(50 + r * Math.cos(t)).toFixed(2), (50 + r * Math.sin(t)).toFixed(2)]; };
  const arc = (a, b) => { const [x0, y0] = pt(a), [x1, y1] = pt(b); return `M${x0},${y0}A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x1},${y1}`; };
  const [ex, ey] = pt(a0 + sweep * f), ps = inside ? pctFit(l.percent, S * 0.6, S * 0.28) : 0, ns = Math.max(2, S * 0.1);
  const name = named && ps && textW(l.short, ns) <= S * 0.6 && ps + ns * 1.25 <= S * 0.7 ? l.short : '';
  return `<div style="position:relative;flex:none;width:${S.toFixed(2)}vmin;height:${S.toFixed(2)}vmin"><svg viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${arcCol(c, l)}" stop-opacity=".35"/><stop offset="1" stop-color="${arcCol(c, l)}"/></linearGradient></defs><path d="${arc(a0, a0 + sweep)}" stroke="rgba(255,255,255,.1)" stroke-width="10" fill="none" stroke-linecap="round"/><path d="${arc(a0, a0 + sweep * f)}" stroke="url(#${id})" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="${ex}" cy="${ey}" r="3.2" fill="#fff"/></svg>
    ${ps ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05">${pct(l.percent, ps, pctCol(c, l))}${name ? span(esc(name), ns, MUTED) : ''}</div>` : ''}</div>`;
}

export const STYLES = {
  // The limits as bars with their reset, then one row per session; a strip puts the bars side by side.
  overview(claude, box, view) {
    const c = setup(claude, box, view, 'overview'), { gw, gh, W, H, L, S } = c;
    const dots = S.map((s) => [dot(stateOf(s)[0], 1.8), 1.8]);
    if (gh === 1) return out(c, line(c, [...(L.length ? L.map((l) => limItem(c, l)) : usageLines(c).map((l) => cand(l, 2.2, MUTED))), ...dots]));
    if (gh === 2) {
      const dotsW = S.length * 2.8, k = L.length ? Math.max(1, Math.min(L.length, Math.floor((W + 3) / 18))) : 0;
      const showDots = S.length && W - k * 15 - (k - 1) * 3 >= dotsW + 3, room = (W - (showDots ? dotsW + 3 : 0) - (k - 1) * 3) / Math.max(1, k);
      const short = L.slice(0, k).some((l) => textW(l.name, 2.1) + pctW(l.percent, 2.6) + 1.4 > room); // one kind of name for all
      const left = k ? L.slice(0, k).map((l) => bar(c, l, room, { reset: H >= 9, short })).join('') : `<div style="flex:1;min-width:0">${usageBlock(c, room, H)}</div>`;
      return out(c, `<div class="mk-row" style="flex:1;gap:3vmin">${left}${showDots ? `<div class="mk-row" style="gap:1vmin;flex:none">${dots.map(([h]) => h).join('')}</div>` : ''}</div>`);
    }
    const wide = gw >= 8 && gh <= 3, bw = wide ? (W - 3) / 2 : W; // wide and low: the sessions beside the bars
    let reset = gw >= 3, used = L.length * barH(reset) + Math.max(0, L.length - 1) * 1.4;
    if (!L.length) used = usageLines(c).length * 3.4;
    if (TITLE_H + used > H && reset) { reset = false; used = L.length * barH(false) + (L.length - 1) * 1.4; }
    const titled = TITLE_H + used <= H, n = S.length, short = L.some((x) => textW(x.name, 2.1) + pctW(x.percent, 2.6) + 1.4 > bw);
    const bars = L.length ? `<div style="display:flex;flex-direction:column;gap:1.4vmin;${wide ? 'flex:1;min-width:0' : 'flex:none'}">${L.map((l) => bar(c, l, bw, { reset, note: gw >= 6 && !wide, short })).join('')}</div>` : usageBlock(c, bw, H);
    const detail = gw >= 4, rowH = detail ? 5.4 : 2.9, avail = H - (titled ? TITLE_H : 0) - (wide ? 0 : used + 1.8);
    let rows = Math.max(0, Math.floor((avail + 1.2) / (rowH + 1.2)));
    if (rows < n) rows = Math.max(0, Math.floor((avail - 2.5) / (rowH + 1.2)));
    const more = n > rows && rows > 0 ? span(`+${n - rows} more`, 2, FAINT) : '';
    const list = n ? S.slice(0, rows).map((s) => sessRow(c, s, { detail, age: gw >= 4 })).join('') + more
      : avail >= 2.8 ? span(esc(pick(['No open sessions', 'No sessions'], bw, 2.2)), 2.2, MUTED) : '';
    const sess = `<div style="flex:1;display:flex;flex-direction:column;gap:1.2vmin;${wide ? 'min-width:0' : 'margin-top:1.8vmin'};min-height:0">${list}</div>`;
    return out(c, `${titled ? title(c, [`${n} session${n === 1 ? '' : 's'}`, String(n)]) : ''}${wide ? `<div class="mk-row" style="flex:1;align-items:flex-start;gap:3vmin;min-height:0">${bars}${sess}</div>` : bars + sess}`);
  },

  // A ring per limit in its colour, the % and name inside, the time to its reset under it.
  gauges(claude, box, view) {
    const c = setup(claude, box, view, 'gauges'), { gw, gh, W, H, L } = c;
    if (!L.length) return noLimits(c);
    if (gh === 1) return out(c, line(c, L.map((l) => { const [h, w] = limItem(c, l); return [`<span class="mk-row" style="gap:.8vmin">${ring(c, l, 3.6, false)}${h}</span>`, 4.4 + w]; })));
    if (gh === 2) { // a ring with its name and reset beside it, as many as fit; rings alone when none does
      const S = H * 0.95, side = (l) => Math.max(textW(l.short, 2.2), textW(resetTexts(c, l)[1] || '', 2));
      const slot = Math.max(...L.map(side)) + S + 1.6, k = Math.min(L.length, Math.floor((W + 2) / (slot + 2)));
      if (k >= 1) return out(c, `<div class="mk-row" style="flex:1;justify-content:space-around;gap:2vmin">${L.slice(0, k).map((l) => `<div class="mk-row" style="gap:1.6vmin">${ring(c, l, S)}<div style="display:flex;flex-direction:column">${span(esc(l.short), 2.2, MUTED)}${span(esc(resetTexts(c, l)[1] || ''), 2, FAINT)}</div></div>`).join('')}</div>`);
      const g = gridFit(L.length, W, H, 0, 9);
      return out(c, grid(g.cols, L.slice(0, g.k).map((l) => ring(c, l, g.S)).join('')));
    }
    const g = gridFit(L.length, W, H - TITLE_H, 3.4, 8);
    return out(c, `${title(c)}${grid(g.cols, L.slice(0, g.k).map((l) => col(`${ring(c, l, g.S)}${span(esc(pick(resetTexts(c, l, gw >= 4 ? 'left' : ''), (W - (g.cols - 1) * 2) / g.cols, 2)), 2, FAINT)}`)).join(''))}`);
  },

  // A card per session tinted by its state: project, state, tool · detail, age.
  sessions(claude, box, view) {
    const c = setup(claude, box, view, 'sessions'), { gw, gh, W, H, S } = c;
    if (!S.length) return noSessions(c);
    if (gh === 1) return out(c, line(c, S.map((s) => sessItem(c, s, gw >= 5))));
    const card = (s, cw, detail) => {
      const [colr, word, , short] = stateOf(s), d = detail ? doing(s) : '', a = ageOf(c, s);
      return `<div style="border-radius:1.8vmin;padding:1.2vmin 1.4vmin;background:${colr}1f;border:1px solid ${colr}55;display:flex;flex-direction:column;gap:.3vmin;min-width:0;min-height:0;overflow:hidden">
        <div class="mk-row" style="gap:1vmin">${dot(colr)}<span class="mk-ell" style="${fs(2.4)};font-weight:600">${esc(nameOf(s))}</span><span class="mk-fill"></span>${a ? span(a, 2, FAINT) : ''}</div>
        ${span(esc(pick([word, short], cw - 3, 2.1) || short), 2.1, `;font-weight:600;color:${colr}`)}${d ? `<span class="mk-ell" style="${fs(2)};color:${L2}">${esc(d)}</span>` : ''}</div>`;
    };
    const cardH = (detail) => 9.2 + (detail ? 2.8 : 0);
    if (gh === 2) {
      const k = Math.max(1, Math.min(S.length, Math.floor((W + 1) / 21))), cw = (W - (k - 1)) / k;
      return out(c, `<div style="flex:1;display:grid;grid-template-columns:repeat(${k},minmax(0,1fr));gap:1vmin;min-height:0">${S.slice(0, k).map((s) => card(s, cw, H >= cardH(true))).join('')}</div>`);
    }
    const detail = gw >= 3 || H - TITLE_H >= 3 * cardH(true), rows = Math.max(1, Math.floor((H - TITLE_H + 1) / (cardH(detail) + 1)));
    const cols = clamp(Math.ceil(S.length / rows), 1, Math.max(1, Math.floor((W + 1) / 27))), cw = (W - (cols - 1)) / cols, shown = Math.min(S.length, rows * cols);
    return out(c, `${title(c, shown < S.length ? [`${shown} of ${S.length}`] : [`${S.length} open`])}<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-rows:${cardH(detail)}vmin;gap:1vmin;min-height:0;align-content:start">${S.slice(0, shown).map((s) => card(s, cw, detail)).join('')}</div>`);
  },

  // The most urgent waiting session large, the others under it; "All clear" while every session works.
  attention(claude, box, view) {
    const c = setup(claude, box, view, 'attention'), { gw, gh, W, H, L, S } = c;
    const need = S.filter(waits), first = need[0], five = L.find((l) => l.key === 'five_hour');
    if (!first) {
      const n = S.length, at = five ? [` · 5 h at ${five.percent}%`, ` · 5 h ${five.percent}%`, ''] : [''];
      const sub = (n ? [`${n} session${n === 1 ? '' : 's'} working`, `${n} working`] : ['No open sessions', 'No sessions']).flatMap((t) => at.map((x) => t + x));
      const green = STATE.working[0];
      if (gh === 1) return out(c, line(c, [[dot(green, 2.4), 2.4], [`<b style="${fs(3)};font-weight:500">All clear</b>`, textW('All clear', 3)], cand(sub, 2.2, `;color:${L2}`)]));
      const big = clamp(Math.min(gh === 2 ? 3.4 : 4.4, (W - (gh === 2 ? 4.4 : 0)) / textW('All clear', 1)), 2, 4.4);
      const words = `<b style="${fs(big)};font-weight:500;white-space:nowrap">All clear</b>${span(esc(pick(sub, W - (gh === 2 ? 4.4 : 0), 2.2)), 2.2, `;color:${L2}`)}`;
      if (gh === 2) return out(c, `<div class="mk-row" style="flex:1;gap:2vmin">${dot(green, 2.4)}<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${words}</div></div>`);
      return out(c, `<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:1vmin">${dot(green, 3.2)}${words}</div>`);
    }
    const [colr, word, , short] = stateOf(first), nm = nameOf(first), d = doing(first, ': ');
    const glow = `<div style="position:absolute;inset:calc(var(--pane-pad) * -1);background:radial-gradient(120% 140% at 0% 0%,${colr}55,transparent 70%);z-index:0"></div>`;
    const rest = need.length - 1;
    if (gh === 1) return out(c, `${glow}${line(c, [[dot(colr, 2.4), 2.4], cand([word, short], 2.4, `;font-weight:600;color:${colr}`), cand([nm, cut(nm, 14, 2.2)], 2.2, ';font-weight:600'), cand(rest ? [`+${rest}`] : [], 2, FAINT)], 1.6, 'flex:1;position:relative')}`);
    if (gh === 2) {
      const plus = rest && pick([word, short], W - 9, 2) ? rest : 0, avail = W - 5 - (plus ? 4 : 0), ws = pick([word, short], avail, 3) || short;
      return out(c, `${glow}<div class="mk-row" style="position:relative;flex:1;gap:2vmin">${dot(colr, 3)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:.4vmin">${span(esc(ws), clamp(avail / textW(ws, 1), 2, 3), `;font-weight:600;color:${colr}`)}<span class="mk-ell" style="${fs(2.3)};font-weight:600">${esc(nm)}${gw >= 5 && d ? ` · <span style="color:${L2}">${esc(d)}</span>` : ''}</span></div>${plus ? span(`+${plus}`, 2, FAINT) : ''}</div>`);
    }
    const ws = textW(word, 2.6) <= W ? word : short, big = clamp(Math.min(gw >= 6 ? 6 : 4, W / textW(ws, 1)), 2, 6), ps = gw >= 6 ? 3.4 : 2.6;
    const used = TITLE_H + big * 1.1 + ps * 1.25 + (d ? 2.75 : 0) + 3, k = Math.max(0, Math.floor((H - used + 1) / 3.9));
    const others = need.slice(1), shown = others.length > k ? Math.max(0, k - 1) : others.length;
    const a = ageOf(c, first);
    return out(c, `${glow}<div style="position:relative;display:flex;flex-direction:column;flex:1;gap:1vmin;min-height:0">${title(c, a ? [`${a} ago`, a] : [])}
      <b style="${fs(big)};font-weight:600;color:${colr};line-height:1.05;white-space:nowrap">${esc(ws)}</b><span class="mk-ell" style="${fs(ps)};font-weight:600">${esc(nm)}</span>
      ${d ? `<span class="mk-ell" style="${fs(2.2)};color:${L2}">${esc(d)}</span>` : ''}
      <span class="mk-fill"></span>${others.slice(0, shown).map((s) => sessRow(c, s, { age: true })).join('')}${shown < others.length && k > 0 ? span(`+${others.length - shown} more`, 2, FAINT) : ''}</div>`);
  },

  // Each session as a bar over the last hour, from when its current state began.
  timeline(claude, box, view) {
    const c = setup(claude, box, view, 'timeline'), { gw, gh, W, S, u, now } = c;
    if (!S.length) return noSessions(c);
    if (gh === 1) return out(c, line(c, S.map((s) => sessItem(c, s, true))));
    const HOUR = 3600e3;
    const chart = c.chart((cw, ch) => {
      const f = 2 * u, labW = gw >= 4 ? Math.min(18, W * 0.3) * u : 0, axis = f * 1.6, tw = cw - labW;
      const fit = Math.max(1, Math.floor((ch - axis) / (2.6 * u))), more = S.length > fit && fit > 1; // the last row says "+N more"
      const n = Math.min(S.length, more ? fit - 1 : fit), rowH = Math.max(0, Math.min(6 * u, (ch - axis) / (more ? fit : n)));
      const X = (t) => labW + clamp(1 - (now - t) / HOUR, 0, 1) * tw;
      let s = '';
      (tw > 60 * u ? [60, 45, 30, 15, 0] : tw > 22 * u ? [60, 30, 0] : [60, 0]).forEach((m) => {
        const x = X(now - m * 60e3), anchor = m === 60 ? 'start' : m ? 'middle' : 'end';
        s += `<path d="M${x.toFixed(1)},0V${(ch - axis).toFixed(1)}" stroke="rgba(255,255,255,.08)"/><text x="${x.toFixed(1)}" y="${(ch - f * 0.3).toFixed(1)}" fill="rgba(235,235,245,.5)" font-size="${f}" font-weight="600" text-anchor="${anchor}">${m ? '−' + m + ' min' : 'Now'}</text>`;
      });
      S.slice(0, n).forEach((ss, i) => {
        const y = i * rowH + rowH * 0.2, bh = rowH * 0.6, since = Date.parse(ss.since), x0 = isNaN(since) ? labW : X(since);
        if (labW) s += `<text x="0" y="${(y + bh / 2 + f * 0.35).toFixed(1)}" fill="#fff" font-size="${f}" font-weight="600">${esc(cut(nameOf(ss), labW / u - 1.4, 2))}</text>`;
        s += `<rect x="${Math.min(x0, cw - bh).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(bh, cw - x0).toFixed(1)}" height="${bh.toFixed(1)}" rx="${(bh / 2).toFixed(1)}" fill="${stateOf(ss)[0]}" opacity=".85"/>`;
      });
      if (more) s += `<text x="0" y="${(n * rowH + rowH / 2 + f * 0.35).toFixed(1)}" fill="rgba(235,235,245,.5)" font-size="${f}" font-weight="600">+${S.length - n} more</text>`;
      return s;
    });
    return out(c, `${gh >= 3 ? title(c, ['last hour']) : ''}${chart}`);
  },

  // The % used of the chosen window (view.window, else the 5 hours) against the % of its time gone, a marker on the bar,
  // and the pace: the limit hit too soon or, over a week, the share lost at the reset.
  budget(claude, box, view) {
    const c = setup(claude, box, view, 'budget'), { gw, gh, W, H, L, now } = c, key = Object.keys(WINDOW_MS).includes(view.window) ? view.window : 'five_hour';
    const lim = L.find((l) => l.key === key);
    if (!lim) return noLimits(c);
    const week = key !== 'five_hour', of = `of ${lim.short}`;
    const over = lim.resetsAt !== null && lim.resetsAt <= now; // an old reading of a window that has reset: it says nothing of the new one
    const p = over ? null : pace(lim, WINDOW_MS[key], now), gone = p && p.gone;
    const lost = week && p && p.projected !== null ? 100 - Math.round(p.projected) : 0; // the 5 hours come back too often to say it
    const verdict = over ? null
      : lim.percent >= 100 ? ['#ff453a', ['Limit reached']]
      : !p ? null
      : gone < 0.1 ? [L2, ['Too early to tell', 'Too early']] // a pace from the first 30 min (17 h of a week) says little
      : p.projected > 115 || lost < 0 ? ['#ff9f0a', [`At this pace you hit the limit in ${leftText(p.hitIn)}`, `Limit in ${leftText(p.hitIn)}`, 'Fast pace']]
      : lost > 0 ? ['#30d158', [`At this pace ${lost}% is lost at reset`, `${lost}% lost at reset`, `${lost}% lost`]]
      : ['#30d158', ['On pace to last the window', 'On pace']];
    const vText = (avail, size) => (verdict ? pick(verdict[1], avail, size) : '');
    if (verdict && isStale(c, lim)) verdict[0] = L3; // an old reading: no colour
    const vSpan = (avail, size) => { const t = vText(avail, size); return t ? span(esc(t), size, `;font-weight:600;color:${verdict[0]}`) : ''; };
    const pc = pctCol(c, lim), fill = isStale(c, lim) ? GREY : lim.colour;
    const meter = (h) => `<div style="position:relative;height:${h}vmin;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden"><i style="position:absolute;inset:0 auto 0 0;width:${lim.percent}%;background:linear-gradient(90deg,${fill}aa,${fill})"></i></div>`;
    if (gh === 1) return out(c, line(c, [[pct(lim.percent, 3.2, pc), pctW(lim.percent, 3.2)], cand([of], 2, FAINT), ...(verdict ? [cand(verdict[1], 2.2, `;font-weight:600;color:${verdict[0]}`)] : [])]));
    if (gh === 2) {
      const pw = Math.max(pctW(lim.percent, 4.4), textW(of, 2)), avail = W - pw - 2.4;
      return out(c, `<div class="mk-row" style="flex:1;gap:2.4vmin"><div style="display:flex;flex-direction:column;flex:none">${pct(lim.percent, 4.4, pc)}${span(esc(of), 2, FAINT)}</div><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:.6vmin">${vSpan(avail, 2.2)}${meter(1.2)}</div></div>`);
    }
    const goneP = gone === null ? null : Math.round(gone * 100), other = L.find((l) => l.key === (key === 'seven_day' ? 'five_hour' : 'seven_day'));
    const big = clamp(Math.min(gw >= 6 ? 8 : 6, (W * 0.5) / pctW(lim.percent, 1)), 2.6, 8), bw = pctW(lim.percent, big), name = week ? of + ' ' : '';
    const beside = pick([...(p ? [`${name}used, ${goneP}% of the time gone`] : []), `${name}used`, ...(week ? [of, lim.short] : [])], W - bw - 1.4, 2.4);
    const mark = goneP === null ? '' : (() => {
      const lab = pick([`${goneP}% of time`, `${goneP}%`], W, 2), lw = textW(lab, 2), x = clamp(gone * W, lw / 2, W - lw / 2);
      return `<div style="position:relative;height:4.4vmin"><i style="position:absolute;left:${(gone * 100).toFixed(1)}%;top:-2.2vmin;width:2px;height:3.6vmin;background:#fff"></i>${lab ? `<span style="position:absolute;left:${x.toFixed(2)}vmin;transform:translateX(-50%);top:1.6vmin;${fs(2)};white-space:nowrap;color:${L3}">${esc(lab)}</span>` : ''}</div>`;
    })();
    const resetT = pick(resetTexts(c, lim), W * 0.55, 2), otherT = other ? pick([`${other.name} ${other.percent}%`, `${other.short} ${other.percent}%`], W - textW(resetT, 2) - 2.8, 2) : '';
    return out(c, `${title(c)}<div class="mk-row" style="align-items:baseline;gap:1.4vmin;flex:none">${pct(lim.percent, big, pc)}${beside ? span(esc(beside), 2.4, MUTED) : ''}</div>
      <div style="margin-top:1.2vmin;flex:none">${meter(1.6)}${mark}</div>${vSpan(W, gw <= 2 ? 2.2 : 2.4)}
      <span class="mk-fill"></span><div class="mk-row" style="flex:none">${resetT ? span(esc(resetT), 2, FAINT) : ''}<span class="mk-fill"></span>${otherT ? span(esc(otherT), 2, FAINT) : ''}</div>`);
  },

  // One line: the limits' % and a dot per session (with its name when wide).
  compact(claude, box, view) {
    const c = setup(claude, box, view, 'compact'), { gw, gh, H, L, S } = c;
    const big = gh === 1 ? 2.6 : clamp(H * 0.32, 2.6, 6);
    const lim = (l) => gh === 1 ? limItem(c, l) : [`<div style="display:flex;flex-direction:column;min-width:0">${span(esc(l.short), 2, MUTED)}${pct(l.percent, big, pctCol(c, l))}</div>`, Math.max(textW(l.short, 2), pctW(l.percent, big))];
    const left = L.length ? L.map(lim) : usageLines(c).slice(0, 1).map((l) => cand(l, 2.2, MUTED));
    const right = S.length ? S.map((s) => (gw >= 6 ? sessItem(c, s, false, 2) : [dot(stateOf(s)[0], 2), 2])) : [cand(['No open sessions', 'No sessions'], 2, FAINT)];
    return out(c, line(c, [...left, ['<span class="mk-fill"></span>', 0], ...right], gw <= 2 ? 1.6 : 3));
  },

  // A tile per project like a departures board, the state in large type in its colour.
  board(claude, box, view) {
    const c = setup(claude, box, view, 'board'), { gh, W, H, L, S } = c, n = S.length;
    if (!n) return noSessions(c);
    if (gh === 1) return out(c, line(c, S.map((s) => { const [colr, , caps] = stateOf(s), room = Math.min(16, W - textW(caps, 2.2) - 0.8), nm = room >= 5 ? cut(nameOf(s), room, 2) : ''; return [`<span class="mk-row" style="gap:.8vmin"><b style="${fs(2.2)};font-weight:600;color:${colr}">${caps}</b>${nm ? span(esc(nm), 2, MUTED) : ''}</span>`, textW(caps, 2.2) + (nm ? 0.8 + textW(nm, 2) : 0)]; })));
    const hdr = gh >= 3 ? TITLE_H : 0, age = gh >= 4, thMin = 8.6 + (age ? 2.6 : 0);
    const colsMax = Math.max(1, Math.floor((W + 1) / 19)), rowsMax = Math.max(1, Math.floor((H - hdr + 1) / (thMin + 1)));
    let cols, rows;
    if (gh <= 2) { cols = Math.min(n, colsMax); rows = 1; } else {
      cols = clamp(Math.round(Math.sqrt(n * W / (H - hdr))), 1, Math.min(n, colsMax));
      rows = Math.min(rowsMax, Math.ceil(n / cols));
      cols = Math.min(colsMax, Math.max(cols, Math.ceil(n / rows)));
      rows = Math.min(rows, Math.ceil(n / cols));
    }
    const shown = Math.min(n, cols * rows), iw = (W - (cols - 1)) / cols - 2.8, th = (H - hdr - (rows - 1)) / rows;
    const widest = Math.max(...S.slice(0, shown).map((s) => textW(stateOf(s)[2], 1))); // one size for every tile
    const size = clamp(Math.min(iw / widest, (th - 6.2 - (age ? 2.6 : 0)) / 1.1, gh <= 2 ? 2.6 : 4.4), 2, 4.4);
    const tile = (s) => {
      const [colr, , caps] = stateOf(s), a = age ? ageOf(c, s) : '';
      return `<div style="border-radius:1.6vmin;background:rgba(255,255,255,.06);border-top:.6vmin solid ${colr};padding:1.2vmin 1.4vmin;display:flex;flex-direction:column;justify-content:space-between;min-width:0;min-height:0;overflow:hidden">
        <span class="mk-ell" style="${fs(2.2)};font-weight:600;color:${L2}">${esc(nameOf(s))}</span><b style="${fs(size)};font-weight:600;color:${colr};letter-spacing:.02em;white-space:nowrap;line-height:1.1">${caps}</b>${a ? span(a, 2, FAINT) : ''}</div>`;
    };
    const lims = L.map((l) => `${l.short} ${l.percent}%`), right = shown < n ? [`+${n - shown} more`, `+${n - shown}`] : [lims.join(' · '), lims.slice(0, 2).join(' · '), lims.slice(0, 1).join('')];
    return out(c, `${hdr ? title(c, right) : ''}<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));gap:1vmin;min-height:0">${S.slice(0, shown).map(tile).join('')}</div>`);
  },

  // The limits as nested rings (the current session outside), the legend beside or under them.
  rings(claude, box, view) {
    const c = setup(claude, box, view, 'rings'), { gw, gh, W, H, L } = c;
    if (!L.length) return noLimits(c);
    if (gh === 1) return out(c, line(c, [[ringsSvg(c, L, H * 0.9, 0.13), H * 0.9], ...L.map((l) => limItem(c, l))]));
    const ps = gh <= 2 ? 2.6 : 3.2, rowGap = gh <= 2 ? 0.4 : 1, hdr = gh >= 3 ? TITLE_H : 0;
    const lh = L.length * ps * 1.25 + (L.length - 1) * rowGap;
    const rowW = (full, reset) => Math.max(...L.map((l) => 4.4 + pctW(l.percent, ps) + (full ? textW(l.short, 2.1) + 1 : 0) + (reset ? 13 : 0)));
    // The largest rings among: legend beside or under, with names or not, with resets or not (names and resets win a little).
    let best = null;
    for (const full of [true, false]) for (const reset of full && gw >= 6 && gh >= 3 ? [true, false] : [false]) {
      const lw = rowW(full, reset);
      for (const [S, side] of [[Math.min(H, W - lw - 3), true], [Math.min(W, H - hdr - lh - 1), false]]) {
        const score = S + (full ? 8 : 0) + (reset ? 2 : 0);
        if (S >= 6 && (!best || score > best.score)) best = { S, side, full, reset, lw, score };
      }
    }
    const legend = (full, reset) => `<div style="display:flex;flex-direction:column;gap:${rowGap}vmin;min-width:0">${L.map((l) => `<div class="mk-row" style="gap:1vmin">${dot(arcCol(c, l))}${full ? span(esc(l.short), 2.1, MUTED) : ''}<span class="mk-fill"></span>${pct(l.percent, ps, pctCol(c, l), 400)}${reset ? `<span style="${fs(2)};width:12vmin;text-align:right;white-space:nowrap;color:${L3}">${esc(pick(resetTexts(c, l, 'left'), 12, 2))}</span>` : ''}</div>`).join('')}</div>`;
    if (!best) return out(c, `${hdr ? title(c) : ''}${legend(rowW(true, false) <= W, false)}`);
    const rings = ringsSvg(c, L, best.S, 0.13);
    if (best.side) {
      const titled = hdr && textW('Claude Code', 2.3) + 1 <= W - best.S - 3 && TITLE_H + lh <= H;
      return out(c, `<div class="mk-row" style="flex:1;gap:3vmin">${rings}<div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center">${titled ? title(c) : ''}${legend(best.full, best.reset)}</div></div>`);
    }
    return out(c, `${hdr ? title(c) : ''}<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${rings}</div>${legend(best.full, best.reset)}`);
  },

  // The nested rings filling the cell; a wide strip shows one ring per limit with its %.
  ringsOnly(claude, box, view) {
    const c = setup(claude, box, view, 'ringsOnly'), { W, H, L } = c;
    if (!L.length) return noLimits(c);
    if (W / H >= 2.4) {
      const S = Math.min(H * 0.95, (W - (L.length - 1) * 2) / L.length * 0.85);
      if (L.every((l) => pctFit(l.percent, S * 0.62, S * 0.22))) return out(c, `<div class="mk-row" style="flex:1;justify-content:space-around">${L.map((l) => ring(c, l, S)).join('')}</div>`);
      const s = Math.min(S, H * 0.9); // too small for the % inside: beside it
      return out(c, line(c, L.map((l) => [`<span class="mk-row" style="gap:.6vmin">${ring(c, l, s, false)}${pct(l.percent, 2.2, pctCol(c, l), 400)}</span>`, s + 0.6 + pctW(l.percent, 2.2)]), 1.6, 'flex:1;justify-content:space-around'));
    }
    return out(c, `<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${ringsSvg(c, L, Math.min(W, H) * 0.94, 0.14)}</div>`);
  },

  // A 240° dial per limit, the % and name inside, the time to its reset under it.
  dials(claude, box, view) {
    const c = setup(claude, box, view, 'dials'), { gw, gh, W, H, L } = c;
    if (!L.length) return noLimits(c);
    if (gh === 1) return out(c, line(c, L.map((l) => { const [h, w] = limItem(c, l); return [`<span class="mk-row" style="gap:.8vmin">${dial(c, l, H * 0.9, false)}${h}</span>`, H * 0.9 + 0.8 + w]; })));
    if (gh === 2 && gw >= 5) { // strip: each dial with its name and reset beside it
      const size = Math.min(H * 0.92, W / L.length * 0.5), side = Math.max(...L.map((l) => Math.max(textW(l.short, 2.2), textW(resetTexts(c, l)[1] || '', 2))));
      const k = clamp(Math.floor((W + 2) / (size + 1.4 + side + 2)), 1, L.length);
      return out(c, `<div class="mk-row" style="flex:1;justify-content:space-around;gap:2vmin">${L.slice(0, k).map((l) => `<div class="mk-row" style="gap:1.4vmin">${dial(c, l, size, true, false)}<div style="display:flex;flex-direction:column">${span(esc(l.short), 2.2, MUTED)}${span(esc(resetTexts(c, l)[1] || ''), 2, FAINT)}</div></div>`).join('')}</div>`);
    }
    const hdr = gh >= 3 ? TITLE_H : 0, under = gh >= 3 ? 3.4 : 0, g = gridFit(L.length, W, H - hdr, under, 8);
    return out(c, `${hdr ? title(c) : ''}${grid(g.cols, L.slice(0, g.k).map((l) => col(`${dial(c, l, g.S)}${under ? span(esc(pick(resetTexts(c, l, 'left'), (W - (g.cols - 1) * 2) / g.cols, 2)), 2, FAINT) : ''}`)).join(''))}`);
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

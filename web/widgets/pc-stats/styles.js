// The 9 PC stats styles, ported from protos/liquid-glass/pc-stats.html. Each one takes the pc.state stats,
// the body box {w, h, u} (px, u = 1vmin) and the view {cpuWarn, gpuWarn, name, idPrefix}, and returns an HTML string
// plus chart callbacks: every <div class="mk-chart" data-c="i"> is filled by the widget with
// <svg viewBox="0 0 w h">${charts[i](w, h)}</svg>, as in Markets.
import { esc, smooth, linePath, cells, textW } from '../draw.js';
import { formatGB } from './format.js';

const COL = { cpu: '#ff9f0a', gpu: '#30d158', ram: '#64d2ff', down: '#64d2ff', up: '#bf5af2', hot: '#ff453a' };
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const nums = (a) => (Array.isArray(a) ? a.filter(num) : []); // histories may hold nulls (no reading)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Number(v.toFixed(1));
const msg = (t) => `<div class="pcs-message w-muted">${t}</div>`;
const NEWER = msg('Needs a newer agent');
// A current agent always sends history.netDown; a missing field then means no reading, not an old agent.
const newAgent = (stats) => Array.isArray((stats.history || {}).netDown);

// CPU, GPU and memory, each with its colour (red when hot), load %, temperature and histories.
// No GPU or no reading: pct/temp null and empty histories, so each style draws "—" on an empty track.
function parts(stats, view) {
  const c = stats.cpu || {}, g = stats.gpu, r = stats.ram || {}, h = stats.history || {};
  const part = (k, col, src, warn, tempH, loadH) => {
    const temp = num(src.tempC) ? src.tempC : null, hot = temp !== null && temp >= warn;
    return { k, s: k, col: hot ? COL.hot : col, hot, temp, pct: num(src.load) ? Math.round(src.load) : null, tempH: nums(tempH), loadH: nums(loadH) };
  };
  const ramPct = num(r.usedGB) && r.totalGB > 0 ? Math.round(r.usedGB / r.totalGB * 100) : null;
  return [
    part('CPU', COL.cpu, c, num(view.cpuWarn) ? view.cpuWarn : 85, h.cpuTemp, h.cpuLoad),
    part('GPU', COL.gpu, g || {}, num(view.gpuWarn) ? view.gpuWarn : 80, g ? h.gpuTemp : [], g ? h.gpuLoad : []),
    // The agent keeps no memory history: its line is flat at today's use.
    { k: 'Memory', s: 'RAM', mem: true, col: COL.ram, hot: false, temp: null, pct: ramPct, tempH: [], loadH: ramPct === null ? [] : [ramPct], used: r.usedGB, total: r.totalGB },
  ];
}
const hot = (m) => (m.hot ? 'pcs-hot' : '');
const unit = (t, em = 0.45) => `<small style="font-size:max(2vmin,${em}em);color:var(--label-2);font-weight:500">${t}</small>`;
const deg = (m) => (m.temp === null ? '—' : Math.round(m.temp) + '°');
const pctOf = (m) => (m.pct === null ? '—' : m.pct + '%');
const usedOf = (m) => (num(m.used) ? r1(m.used) : '—');
const valOf = (m) => (m.mem ? (num(m.used) ? formatGB(m.used) : '—') : deg(m));
const sub = (m) => (m.mem ? `${usedOf(m)} of ${num(m.total) ? formatGB(m.total) : '—'}` : m.pct === null ? '—' : `${m.pct}% load`);
// The caption that fits `avail` vmin at 2vmin: "23% load" / "14.2 of 25.9 GB", else "23%" / "14.2 GB", never cut.
const subFit = (m, avail) => (textW(sub(m), 2) <= avail ? sub(m) : m.mem ? valOf(m) : pctOf(m));
// Drive sizes come in GiB, shown like Explorer: "312 GB", and TB (GiB / 1024) with one decimal from 1000 GB ("3.6 TB", "1 TB").
const gb = (v) => (!num(v) ? '—' : Math.round(v) >= 1000 ? r1(v / 1024) + ' TB' : Math.round(v) + ' GB');

// Cell size in grid units plus a chart registry; id() gives gradient ids unique within one render, and
// view.idPrefix keeps them unique between widgets on the same page.
function setup(box, name, view) {
  const charts = [];
  let n = 0;
  const id = () => `${view.idPrefix || ''}pcs-${name}-${n++}`;
  const chart = (fn, style = '') => {
    const cid = id();
    charts.push((w, h) => fn(w, h, cid));
    return `<div class="mk-chart" style="${style}" data-c="${charts.length - 1}"></div>`;
  };
  return { ...box, ...cells(box), charts, chart, id };
}

// Scales a series to its own range (at least `minSpan` wide) so a small change still reads as a shape.
function fit(vals, minSpan, floor) {
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), mid = (lo0 + hi0) / 2, span = Math.max(hi0 - lo0, minSpan) * 1.3;
  let lo = mid - span / 2, hi = mid + span / 2;
  if (floor !== undefined && lo < floor) { hi += floor - lo; lo = floor; }
  return { lo, hi };
}
// A part's 5-minute line: its temperature (o.temp, when there is one) or its load.
const spark = (c, m, o = {}) => c.chart((cw, ch, id) => {
  const t = o.temp && m.tempH.length ? m.tempH : null, vals = t || m.loadH;
  if (!vals.length) return '';
  const r = t ? fit(vals, 12) : fit(vals, 20, 0);
  return linePath(vals, cw, ch, { color: m.col, area: o.area !== undefined ? o.area : 0.32, width: o.width || 2, lo: r.lo, hi: r.hi, dot: o.dot !== undefined ? o.dot : 2.6, pad: 3, id }).svg;
}, o.style || '');

// A 240° dial; frac null draws the track only.
function gaugeSvg(frac, color, size, thick, id) {
  const r = size / 2 - thick / 2, c = size / 2, a0 = 150, sweep = 240;
  const pt = (a) => { const t = a * Math.PI / 180; return [c + r * Math.cos(t), c + r * Math.sin(t)]; };
  const arc = (a, b) => { const [x0, y0] = pt(a), [x1, y1] = pt(b); return `M${x0},${y0}A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x1},${y1}`; };
  let s = `<path d="${arc(a0, a0 + sweep)}" stroke="rgba(255,255,255,.1)" stroke-width="${thick}" fill="none" stroke-linecap="round"/>`;
  if (frac !== null) {
    const f = clamp(frac, 0.004, 1), [ex, ey] = pt(a0 + sweep * f);
    s = `<defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>${s}
      <path d="${arc(a0, a0 + sweep * f)}" stroke="url(#${id})" stroke-width="${thick}" fill="none" stroke-linecap="round"/><circle cx="${ex}" cy="${ey}" r="${thick * 0.32}" fill="#fff"/>`;
  }
  return `<svg viewBox="0 0 ${size} ${size}">${s}</svg>`;
}
// A dial: value in the middle with its unit (°C parts, % memory), the part's name under it from 9vmin.
function gaugeEl(c, m, size) {
  const u = c.u, v = m.mem ? m.pct : m.temp === null ? null : Math.round(m.temp);
  const frac = v === null ? null : (m.mem ? m.pct : m.temp) / 100;
  return `<div class="pcs-gauge" style="width:${size}px;height:${size}px">${gaugeSvg(frac, m.col, size, Math.max(5, size * 0.1), c.id())}
    <div class="pcs-gv"><b class="${hot(m)}" style="font-size:${Math.max(2.2 * u, size * 0.3)}px;font-weight:300;letter-spacing:-.02em">${v === null ? '—' : v + unit(m.mem ? '%' : '°')}</b>
    ${size >= 9 * u ? `<span style="font-size:${Math.max(2 * u, size * 0.11)}px">${m.s}</span>` : ''}</div></div>`;
}

// Nested rings, outermost first; `thick` is the ring width as a share of the size. No reading: the track only.
function ringsSvg(list, size, thick = 0.11) {
  const th = size * thick, gap = th * 0.3, c = size / 2;
  return `<svg viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px;flex:none;transform:rotate(-90deg)">${list.map((m, i) => {
    const r = Math.max(0, c - th / 2 - i * (th + gap)), L = 2 * Math.PI * r;
    return `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${m.col}" stroke-opacity=".2" stroke-width="${th}"/>${m.pct === null ? ''
      : `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${m.col}" stroke-width="${th}" stroke-linecap="round" stroke-dasharray="${Math.max(0.01, L * clamp(m.pct, 0, 100) / 100)} ${L}"/>`}`;
  }).join('')}</svg>`;
}

// The PC's name over the parts, when the cell is tall enough and the name fits on one line (no wrap, no cut).
const named = (view, w, u, room = 0) => (view.name && textW(view.name, 2.3) + room <= w / u ? esc(view.name) : '');
const title = (gh, view, w, u) => (gh >= 3 ? `<div class="w-title" style="margin-bottom:.6vmin;min-height:2.8vmin">${named(view, w, u)}</div>` : '');

export const STYLES = {
  // A dial per part and, when tall, its caption and its own 5-minute line. Strip: caption and line beside.
  gauges(stats, box, view) {
    const c = setup(box, 'gauges', view), { gw, gh, w, h, u } = c, M = parts(stats, view);
    if (gh <= 2 && gw >= 5) {
      const size = Math.max(1, Math.min(h * 0.92, w / 3 * 0.45));
      const avail = (w / u + 2.4) / 3 - 3.8 - size / u - 1.6; // a strip column (less its padding), less the dial and the gap
      return { html: `<div class="pcs-strip">${M.map((m) => `<div class="mk-row" style="gap:1.6vmin">${gaugeEl(c, m, size)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-self:stretch;justify-content:center">
        <div class="w-muted mk-ell ${hot(m)}" style="font-size:2vmin;font-weight:600">${subFit(m, avail)}</div>${spark(c, m, { temp: !m.mem, style: 'flex:none;height:45%;margin-top:.6vmin', dot: 2 })}</div></div>`).join('')}</div>`, charts: c.charts };
    }
    if (gw <= 3 && gh >= 4) { // tall: dials stacked, caption and line beside
      const size = Math.max(1, Math.min(w * 0.46, (h - 4 * u) / 3 * 0.92));
      return { html: `${title(gh, view, w, u)}<div style="flex:1;display:flex;flex-direction:column;justify-content:space-around">${M.map((m) => `<div class="mk-row">${gaugeEl(c, m, size)}
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;height:${size}px;justify-content:center"><div class="w-tertiary mk-ell ${hot(m)}" style="font-size:2vmin">${m.mem ? valOf(m) : pctOf(m)}</div>${spark(c, m, { temp: !m.mem, style: 'flex:none;height:50%', dot: 2 })}</div></div>`).join('')}</div>`, charts: c.charts };
    }
    const n = gw <= 2 ? 1 : 3, lines = gh >= 4;
    const avail = h - (gh >= 3 ? 4 * u : 0) - (lines ? 12 * u : 0);
    const size = Math.max(1, Math.min(avail * 0.96, w / n * 0.86));
    return { html: `${title(gh, view, w, u)}<div style="flex:1;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:2vmin;min-height:0">${M.slice(0, n).map((m) => `<div style="display:flex;flex-direction:column;align-items:center;min-width:0">
      <div style="flex:1;display:flex;align-items:center">${gaugeEl(c, m, size)}</div>
      ${lines ? `<div class="w-muted ${hot(m)}" style="font-size:2vmin;font-weight:600;margin-top:.4vmin;white-space:nowrap">${subFit(m, (w / n) / u - 2)}</div>${spark(c, m, { temp: !m.mem, style: 'flex:none;width:100%;height:7vmin;margin-top:.6vmin', dot: 2 })}` : ''}</div>`).join('')}</div>`, charts: c.charts };
  },

  // One row per part: its value on the left, its 5-minute area on the right, each on its own scale.
  chart(stats, box, view) {
    const c = setup(box, 'chart', view), { gw, gh, w, h, u } = c, M = parts(stats, view);
    const val = (m, fs) => {
      const v = m.mem ? m.pct : m.temp === null ? null : Math.round(m.temp);
      return `<b class="${hot(m)}" style="font-size:${fs}vmin;font-weight:300;letter-spacing:-.02em;line-height:1">${v === null ? '—' : v + unit(m.mem ? '%' : '°C')}</b>`;
    };
    // The temperature range over the 5 minutes; memory has no history, so its use instead.
    const span = (m) => (m.mem ? subFit(m, labW) : m.tempH.length ? `${Math.round(Math.min(...m.tempH))}° – ${Math.round(Math.max(...m.tempH))}°` : '');
    if (gh <= 2 && gw >= 5) {
      return { html: `<div class="pcs-strip">${M.map((m) => `<div class="pcs-col"><div class="mk-row"><span class="w-muted" style="font-size:2vmin;font-weight:600">${m.s}</span><span class="mk-fill"></span>${val(m, 3.4)}</div>
        ${spark(c, m, { temp: !m.mem, area: 0.4, width: 2.2, style: 'margin-top:.6vmin' })}</div>`).join('')}</div>`, charts: c.charts };
    }
    const labW = gw >= 6 ? 20 : gw >= 4 ? 15 : 12;
    const rows = gh <= 2 ? [M[0]] : M, rh = (h - (gh >= 3 ? 4 * u : 0)) / rows.length, fs = clamp(rh / u * 0.38, 2.6, gw >= 6 ? 6.4 : 4.6);
    const head = gh >= 3 ? `<div class="mk-row" style="margin-bottom:.6vmin;min-height:2.8vmin"><span class="w-title">${named(view, w, u, 12)}</span><span class="mk-fill"></span><span class="w-tertiary" style="font-size:2vmin;white-space:nowrap">last 5 min</span></div>` : '';
    return { html: `${head}<div style="flex:1;display:grid;grid-template-rows:repeat(${rows.length},minmax(0,1fr));gap:1vmin;min-height:0">${rows.map((m, i) => `<div style="display:grid;grid-template-columns:${labW}vmin minmax(0,1fr);gap:1.6vmin;min-height:0;border-top:${i ? 1 : 0}px solid rgba(255,255,255,.08);padding-top:${i ? 0.8 : 0}vmin">
        <div style="display:flex;flex-direction:column;justify-content:center;min-width:0"><span class="w-muted" style="font-size:2vmin;font-weight:600">${gw >= 4 ? m.k : m.s}</span>${val(m, fs)}${rh > 9 * u ? `<span class="w-tertiary mk-ell ${hot(m)}" style="font-size:2vmin">${span(m)}</span>` : ''}</div>
        <div style="display:flex;flex-direction:column;min-height:0">${spark(c, m, { temp: !m.mem, area: 0.4, width: 2.2 })}</div></div>`).join('')}</div>`, charts: c.charts };
  },

  // A segmented bar per part for its load (memory: used), the temperature as a tag, a 5-minute line when roomy.
  meters(stats, box, view) {
    const c = setup(box, 'meters', view), { gw, gh, w, h, u } = c, M = parts(stats, view);
    const meter = (m, o) => {
      const n = clamp(Math.floor(o.w / (2.4 * u)), 8, 24), on = m.pct === null ? 0 : clamp(Math.round(m.pct / 100 * n), 1, n);
      const tag = !m.mem && o.w >= 14 * u ? `<span style="font-size:2vmin;font-weight:600;padding:.1vmin .8vmin;border-radius:99px;background:${m.hot ? 'rgba(255,69,58,.25)' : 'rgba(255,255,255,.1)'};color:${m.hot ? '#ff6961' : 'var(--label-2)'}">${deg(m)}</span>` : '';
      return `<div class="pcs-meter"><div class="mk-row" style="gap:1vmin"><span class="w-muted" style="font-size:2.1vmin;font-weight:600">${o.w < 16 * u ? m.s : m.k}</span>${tag}<span class="mk-fill"></span>
        <b style="font-size:${o.fs}vmin;font-weight:400;letter-spacing:-.01em">${m.pct === null ? '—' : m.pct + unit('%', 0.55)}</b></div>
        <div class="pcs-seg" style="height:${o.segH}vmin;margin-top:.7vmin">${Array.from({ length: n }, (_, i) => `<i style="${i < on ? `background:${m.col};opacity:${(0.45 + 0.55 * (i + 1) / on).toFixed(2)};${i === on - 1 ? `box-shadow:0 0 1.2vmin ${m.col}` : ''}` : ''}"></i>`).join('')}</div>
        ${o.spark ? `<div class="mk-row" style="margin-top:.7vmin;gap:1.6vmin"><span class="w-tertiary" style="font-size:2vmin;white-space:nowrap">${m.mem ? sub(m) : 'load, 5 min'}</span>
          <div style="flex:1;height:3.6vmin;position:relative">${spark(c, m, { area: 0.25, width: 1.6, dot: 2, style: 'position:absolute;inset:0' })}</div></div>` : ''}</div>`;
    };
    if (gh <= 2 && gw >= 5) return { html: `<div class="pcs-strip">${M.map((m) => `<div class="pcs-col" style="justify-content:center">${meter(m, { w: w / 3, fs: 3.4, segH: 1.8 })}</div>`).join('')}</div>`, charts: c.charts };
    const per = (h - (gh >= 3 ? 4 * u : 0)) / 3;
    return { html: `${title(gh, view, w, u)}<div style="flex:1;display:flex;flex-direction:column;justify-content:space-around">${M.map((m) => meter(m, { w, fs: clamp(per / u * 0.32, 2.2, 4.2), segH: clamp(per / u * 0.16, 0.9, 2.2), spark: per > 9 * u && gw >= 4 })).join('')}</div>`, charts: c.charts };
  },

  // CPU load, GPU load and memory used as nested rings, as big as the cell allows, numbers beside or below.
  rings(stats, box, view) {
    const c = setup(box, 'rings', view), { gw, gh, w, h, u } = c, M = parts(stats, view), side = w / h >= 1.35;
    const legRows = !side && gh >= 4 && h - w > 6 * u;
    const legMin = (gw >= 6 ? 34 : 17) * u, gapPx = (gw >= 6 ? 4 : 2) * u; // room the numbers need beside the rings
    const size = Math.max(1, side ? Math.max(h * 0.55, Math.min(h, w * 0.52, w - legMin - gapPx)) : Math.min(w, h - (legRows ? 10.5 * u : 0)));
    const fs = side ? clamp(Math.min(h / u / 3 * 0.5, (w - size) / u * 0.12), 2.2, 4) : 2.6;
    const leg = `<div style="display:flex;flex-direction:column;justify-content:center;gap:${side ? 1.2 : 0.4}vmin;min-width:0;flex:${side ? 1 : 'none'}">${M.map((m) => `<div class="mk-row" style="gap:1vmin">
      <i style="width:1.2vmin;height:1.2vmin;border-radius:50%;background:${m.col};flex:none"></i><span class="w-muted" style="font-size:2vmin;font-weight:600">${w < 40 * u ? m.s : m.k}</span><span class="mk-fill"></span>
      <b class="${hot(m)}" style="font-size:${fs}vmin;font-weight:400">${pctOf(m)}</b>${side && gw >= 6 ? `<span class="w-tertiary ${hot(m)}" style="font-size:2vmin;width:9vmin;text-align:right">${valOf(m)}</span>` : ''}</div>`).join('')}</div>`;
    if (side) return { html: `<div class="mk-row" style="flex:1;gap:${gw >= 6 ? 4 : 2}vmin">${ringsSvg(M, size)}${leg}</div>`, charts: c.charts };
    return { html: `<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${ringsSvg(M, size)}</div>${legRows ? leg : ''}`, charts: c.charts };
  },

  // The same rings filling the cell, nothing else. A wide strip gets one ring per part with its name and % inside.
  ringsOnly(stats, box, view) {
    const c = setup(box, 'ringsOnly', view), { w, h, u } = c, M = parts(stats, view);
    if (w / h >= 2.4) {
      const sz = Math.max(1, Math.min(h, w / 3 * 0.85));
      return { html: `<div class="mk-row" style="flex:1;justify-content:space-around">${M.map((m) => `<div style="position:relative;flex:none">${ringsSvg([m], sz, 0.14)}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1">
        <span class="w-muted" style="font-size:${Math.max(2, sz / u * 0.13)}vmin;font-weight:600">${m.s}</span><b class="${hot(m)}" style="font-size:${Math.max(2.2, sz / u * 0.2)}vmin;font-weight:400">${pctOf(m)}</b></div></div>`).join('')}</div>`, charts: c.charts };
    }
    return { html: `<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${ringsSvg(M, Math.max(1, Math.min(w, h)))}</div>`, charts: c.charts };
  },

  // Each part's load over the last 5 minutes as columns, like an activity monitor.
  history(stats, box, view) {
    const c = setup(box, 'history', view), { gh, w, h, u } = c, M = parts(stats, view), side = gh <= 2 || w / h >= 2.2;
    const lane = (m, lw) => {
      const n = clamp(Math.floor(lw / (1.1 * u)), 8, 60), src = m.loadH;
      const vals = src.length ? Array.from({ length: n }, (_, i) => clamp(src[Math.floor(i * src.length / n)], 0, 100)) : [];
      const head = lw < 14 * u // narrow lane: name over the value
        ? `<div style="margin-bottom:.4vmin;line-height:1.15"><div class="w-muted" style="font-size:2vmin;font-weight:600">${m.s}</div><b class="${hot(m)}" style="font-size:2.2vmin;font-weight:600">${pctOf(m)}</b></div>`
        : `<div class="mk-row" style="margin-bottom:.4vmin;gap:1vmin"><span class="w-muted" style="font-size:2vmin;font-weight:600">${lw < 18 * u ? m.s : m.k}</span><span class="mk-fill"></span>
        <b class="${hot(m)}" style="font-size:2.2vmin;font-weight:600">${pctOf(m)}</b>${lw > 26 * u && !m.mem ? `<span class="w-tertiary ${hot(m)}" style="font-size:2vmin">${deg(m)}</span>` : ''}</div>`;
      return `<div class="pcs-hl">${head}<div class="pcs-cols">${vals.map((v) => `<i style="height:${Math.max(3, v)}%;background:${m.col};opacity:${(0.35 + 0.65 * v / 100).toFixed(2)}"></i>`).join('')}</div></div>`;
    };
    const head = gh >= 3 ? '<div class="mk-row" style="margin-bottom:.6vmin"><span class="w-title">Load</span><span class="mk-fill"></span><span class="w-tertiary" style="font-size:2vmin">last 5 min</span></div>' : '';
    return { html: `${head}<div class="pcs-lanes" style="grid-template-${side ? 'columns' : 'rows'}:repeat(3,minmax(0,1fr))">${M.map((m) => lane(m, side ? (w - 2.4 * u) / 3 : w)).join('')}</div>`, charts: c.charts };
  },

  // One square per logical core, brighter the busier it is; total load, temperature and clock in the header.
  cores(stats, box, view) {
    const c = setup(box, 'cores', view), { gw, gh, w, h, u } = c, cpu = stats.cpu || {}, cores = cpu.cores;
    if (!Array.isArray(cores) || !cores.length) return { html: newAgent(stats) ? msg('No core data') : NEWER, charts: c.charts };
    const n = cores.length, strip = gh <= 2 && gw >= 5, M = parts(stats, view);
    const headH = strip ? 0 : gh >= 2 ? 4.4 * u : 0, H = h - headH, side = strip ? Math.min(30 * u, w * 0.3) : 0, W = w - side;
    let best = null; // columns that keep the squares closest to square
    for (const k of [2, 4, 8, 16]) {
      const r = Math.ceil(n / k), cw = (W - (k - 1) * 0.6 * u) / k, ch = (H - (r - 1) * 0.6 * u) / r, s = -Math.abs(Math.log(Math.max(cw, 1) / Math.max(ch, 1)));
      if (!best || s > best.s) best = { c: k, r, s, cw, ch };
    }
    const sq = Math.min(best.cw, best.ch), pct = sq >= 6 * u;
    const grid = `<div style="flex:1;display:grid;grid-template-columns:repeat(${best.c},1fr);grid-template-rows:repeat(${best.r},1fr);gap:.6vmin;min-height:0;min-width:0">${cores.map((x) => {
      const v = num(x) ? clamp(x, 0, 100) : 0;
      return `<div class="pcs-core" style="border-radius:${clamp(sq * 0.18, 2, 14)}px;background:rgba(255,159,10,${(0.1 + 0.9 * v / 100).toFixed(2)});font-size:${clamp(sq / u * 0.32, 2, 3)}vmin;color:${v > 55 ? '#000' : 'var(--label-2)'}">${pct ? Math.round(v) : ''}</div>`;
    }).join('')}</div>`;
    const load = num(cpu.load) ? Math.round(cpu.load) : null, ghz = num(cpu.clockGHz) ? ` · ${r1(cpu.clockGHz)} GHz` : '';
    const loadTxt = load === null ? '—' : load + '%', degTxt = `<span class="${hot(M[0])}">${deg(M[0])}</span>`;
    if (strip) {
      return { html: `<div class="mk-row" style="flex:1;gap:2vmin;align-items:stretch"><div style="width:${side}px;flex:none;display:flex;flex-direction:column;justify-content:center">
      <span class="w-title">CPU · ${n} cores</span><b style="font-size:4.4vmin;font-weight:300">${load === null ? '—' : load + unit('%', 0.5)}</b><span class="w-tertiary" style="font-size:2vmin">${degTxt}${ghz}</span></div>${grid}</div>`, charts: c.charts };
    }
    const head = gw >= 4
      ? `<span class="w-title">CPU · ${n} cores</span><span class="mk-fill"></span><span class="w-muted" style="font-size:2vmin;font-weight:600">${loadTxt} · ${degTxt}${ghz}</span>`
      : `<span class="w-title">CPU</span><span class="mk-fill"></span><span class="w-muted" style="font-size:2vmin;font-weight:600">${loadTxt}</span>`;
    return { html: `${headH ? `<div class="mk-row" style="margin-bottom:.8vmin">${head}</div>` : ''}${grid}`, charts: c.charts };
  },

  // Download above the line, upload below, each on its own scale.
  network(stats, box, view) {
    const c = setup(box, 'network', view), { gw, gh } = c, hist = stats.history || {};
    if (!stats.net && !newAgent(stats)) return { html: NEWER, charts: c.charts };
    const net = stats.net || {}; // no rate yet (first sample after an idle gap): the figures read "—"
    const mb = (v) => (num(v) ? v.toFixed(1) : '—');
    const fig = (fs) => `<div style="display:flex;flex-direction:column;gap:.4vmin;flex:none"><div><span style="color:${COL.down};font-size:${fs * 0.6}vmin">↓</span> <b style="font-size:${fs}vmin;font-weight:300">${mb(net.down)}</b> <small class="w-muted" style="font-size:2vmin">MB/s</small></div>
      <div><span style="color:${COL.up};font-size:${fs * 0.6}vmin">↑</span> <b style="font-size:${fs * 0.7}vmin;font-weight:300">${mb(net.up)}</b> <small class="w-muted" style="font-size:2vmin">MB/s</small></div></div>`;
    const dH = nums(hist.netDown), uH = nums(hist.netUp);
    const mirror = c.chart((cw, ch, id) => {
      const mid = ch * 0.62;
      // One side of the line: an area from the centre line; it needs two points, and an idle series stays flat.
      const side = (vals, top, col, g, width) => {
        if (vals.length < 2) return '';
        const max = Math.max(...vals) * 1.1 || 1;
        const pts = vals.map((v, i) => [i * cw / (vals.length - 1), top ? mid - v / max * (mid - 2) : mid + v / max * (ch - mid - 2)]), d = smooth(pts);
        return `<defs><linearGradient id="${g}" x1="0" y1="${top ? 1 : 0}" x2="0" y2="${top ? 0 : 1}"><stop offset="0" stop-color="${col}" stop-opacity=".05"/><stop offset="1" stop-color="${col}" stop-opacity=".55"/></linearGradient></defs>
        <path d="${d}L${cw},${mid}L0,${mid}Z" fill="url(#${g})"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${width}"/>`;
      };
      return side(dH, true, COL.down, id + 'd', 2) + side(uH, false, COL.up, id + 'u', 1.6) + `<path d="M0,${mid}H${cw}" stroke="rgba(255,255,255,.25)"/>`;
    });
    if (gh <= 2 && gw >= 5) return { html: `<div class="mk-row" style="flex:1;gap:3vmin;align-items:stretch"><div style="display:flex;flex-direction:column;justify-content:center"><span class="w-title">Network</span>${fig(4.2)}</div>${mirror}</div>`, charts: c.charts };
    if (gh <= 2) return { html: `<span class="w-title">Network</span>${fig(3.6)}`, charts: c.charts };
    return { html: `<div class="mk-row"><span class="w-title">Network</span><span class="mk-fill"></span>${gw >= 4 ? '<span class="w-tertiary" style="font-size:2vmin">last 5 min</span>' : ''}</div>${fig(gw >= 6 ? 6 : 4.6)}<div style="flex:1;display:flex;flex-direction:column;margin-top:1vmin;min-height:0">${mirror}</div>`, charts: c.charts };
  },

  // A bar per drive for the space used, the free space in words, size and activity when roomy.
  disks(stats, box, view) {
    const c = setup(box, 'disks', view), { gw, gh, h, u } = c, disks = stats.disks;
    if (!Array.isArray(disks)) return { html: newAgent(stats) ? msg('No disk data') : NEWER, charts: c.charts };
    if (!disks.length) return { html: msg('No drives'), charts: c.charts };
    const strip = gh <= 2 && gw >= 5;
    const row = (d, o) => {
      const size = num(d.sizeGB) ? d.sizeGB : 0, used = num(d.usedGB) ? d.usedGB : 0, f = size > 0 ? clamp(used / size, 0, 1) : 0;
      const col = f > 0.9 ? COL.hot : f > 0.75 ? COL.cpu : COL.ram, rate = d.rateMBs;
      // Unknown rate (null): no activity at all; 0: idle.
      const act = !num(rate) ? '' : rate > 0 ? `<i style="display:inline-block;width:1vmin;height:1vmin;border-radius:50%;background:${COL.gpu};margin-right:.6vmin"></i>${r1(rate)} MB/s` : 'idle';
      return `<div style="display:flex;flex-direction:column;justify-content:center;min-width:0;gap:.6vmin">
        <div class="mk-row" style="gap:1vmin"><b style="font-size:${o.fs}vmin;font-weight:600">${esc(d.name || '')}</b>${o.name && d.label ? `<span class="w-tertiary mk-ell" style="font-size:2vmin">${esc(d.label)}</span>` : ''}<span class="mk-fill"></span>
          <span class="w-muted" style="font-size:2vmin;font-weight:600;white-space:nowrap">${gb(Math.max(0, size - used))} free</span></div>
        <div style="height:${o.barH}vmin;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden"><i style="display:block;height:100%;width:${(f * 100).toFixed(1)}%;border-radius:99px;background:linear-gradient(90deg,${col}88,${col})"></i></div>
        ${o.act ? `<div class="mk-row"><span class="w-tertiary" style="font-size:2vmin">${gb(used)} of ${gb(size)}</span><span class="mk-fill"></span><span class="w-tertiary" style="font-size:2vmin">${act}</span></div>` : ''}</div>`;
    };
    // Drives that do not fit are counted, not hidden silently.
    const more = (k) => `<span class="w-tertiary" style="font-size:2vmin;font-weight:600;white-space:nowrap">+${disks.length - k} more</span>`;
    if (strip) {
      const k = Math.min(disks.length, Math.max(1, Math.floor(gw / 3)));
      return { html: `<div class="pcs-strip">${disks.slice(0, k).map((d) => `<div class="pcs-col" style="justify-content:center">${row(d, { fs: 2.6, barH: 1.4 })}</div>`).join('')}${k < disks.length ? `<div class="pcs-col" style="flex:none;justify-content:center">${more(k)}</div>` : ''}</div>`, charts: c.charts };
    }
    const head = gh >= 3 ? 4.2 * u : 0, fit = (room) => Math.max(1, Math.min(disks.length, Math.floor(room / ((gw >= 4 ? 9 : 6) * u))));
    let per = fit(h - head);
    if (per < disks.length) per = fit(h - head - 3 * u); // room for the "+N more" line
    return { html: `${head ? '<div class="w-title" style="margin-bottom:.6vmin">Disks</div>' : ''}<div style="flex:1;display:flex;flex-direction:column;justify-content:space-around;min-height:0">${disks.slice(0, per).map((d) => row(d, { fs: 2.6, barH: gw >= 4 ? 1.6 : 1.2, name: gw >= 4, act: gw >= 4 && (h - head) / per > 8.5 * u })).join('')}</div>${per < disks.length ? more(per) : ''}`, charts: c.charts };
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

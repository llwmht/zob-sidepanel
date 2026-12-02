// The Weather styles, ported from protos/liquid-glass/weather.html. Each one takes the model from parseWeather,
// the body box {w, h, u} (px, u = 1vmin) and the view {label, idPrefix}, and returns an HTML string plus chart
// callbacks: every <div class="mk-chart" data-c="i"> is filled by the widget with
// <svg viewBox="0 0 w h">${charts[i](w, h)}</svg>, as in Markets.
import { esc, smooth, cells, textW } from '../draw.js';
import { wxIcon, wxIconAt } from './icons.js';

const BLUE = '#64d2ff', SUN = '#ffd60a', MOON = '#e5e5ea';
const L2 = 'rgba(235,235,245,.66)', L3 = 'rgba(235,235,245,.5)';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const T = (v) => { if (!num(v)) return '—'; const r = Math.round(v); return (r < 0 ? '−' : '') + Math.abs(r) + '°'; };
const N = (v, unit = '') => (num(v) ? Math.round(v) + (unit ? `<small style="font-size:max(2vmin,.55em);font-weight:500;color:var(--label-2);margin-left:.2vmin">${unit}</small>` : '') : '—');
const fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const hm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const dur = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
// Temperature colours, as on iOS: cold blue to warm orange.
const tempCol = (t) => (t <= 0 ? '#64d2ff' : t <= 5 ? '#5ac8fa' : t <= 10 ? '#a3e35a' : t <= 18 ? '#ffd60a' : '#ff9f0a');
// Cold blue to warm orange across [lo, hi], for the chart styles.
const heatCol = (t, lo, hi) => { const f = clamp((t - lo) / (hi - lo || 1), 0, 1); return `hsl(${(215 - f * 180).toFixed(1)} 82% ${(52 + f * 6).toFixed(1)}%)`; };
const WIND = '#5ac8fa';
const AIR_BANDS = [[0, 20, '#30d158', 'Good'], [20, 40, '#a3e35a', 'Fair'], [40, 60, '#ffd60a', 'Moderate'], [60, 80, '#ff9f0a', 'Poor'], [80, Infinity, '#ff453a', 'Very poor']];
const airBand = (v) => AIR_BANDS.find(([, b]) => v < b);
const compassOf = (d) => (num(d) ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8] : '');
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// The clock hour i hours from now, '11' for 11:00.
const hourAt = (m, i) => m.hours[i]?.label ?? String((Math.floor(m.place.nowMin / 60) + i) % 24).padStart(2, '0');
// The first of the sentences that fits `avail` vmin at `size`, else the last.
const fitText = (list, avail, size) => list.find((s) => textW(s, size) <= avail) ?? list[list.length - 1];
// Hour labels under a chart of n slots at x = X(i), 7vmin apart at least: 'Now', then the clock hours.
function hourTicks(m, n, X, ch, u) {
  const fsz = 2 * u, step = Math.max(1, Math.ceil(7 * u / (X(1) - X(0))));
  let s = '';
  for (let i = 0; i < n; i += step) s += `<text x="${X(i)}" y="${ch - fsz * 0.3}" fill="${L3}" font-size="${fsz}" font-weight="600" text-anchor="middle">${i ? hourAt(m, i) : 'Now'}</text>`;
  return s;
}
const today = (m) => m.days[0] || {};
// The next hours, the first one showing the current reading under 'Now'.
const ahead = (m) => m.hours.map((x, i) => (i ? x : { ...x, t: m.now.t, kind: m.now.kind }));
const hiLo = (m) => `H ${T(today(m).hi)} L ${T(today(m).lo)}`;
const col = (inner, gap = 0.5) => `<div style="display:flex;flex-direction:column;align-items:center;gap:${gap}vmin;min-width:0">${inner}</div>`;

// Cell size in grid units plus a chart registry; id() gives gradient ids unique within one render, and
// view.idPrefix keeps them unique between widgets on the same page.
function setup(box, name, view) {
  const charts = [];
  let n = 0;
  const id = () => `${view.idPrefix || ''}wx-${name}-${n++}`;
  const chart = (fn, style = '') => {
    const cid = id();
    charts.push((w, h) => fn(w, h, cid));
    return `<div class="mk-chart" style="${style}" data-c="${charts.length - 1}"></div>`;
  };
  return { ...box, ...cells(box), charts, chart };
}

// The title row: the place on the left when it fits on one line beside `right` (rightW vmin wide).
function head(c, view, right = '', rightW = 0) {
  const label = view.label || 'Weather', fits = textW(label, 2.3) + rightW + 1.4 <= c.w / c.u;
  return `<div class="mk-row" style="margin-bottom:.6vmin">${fits ? `<span class="w-title">${esc(label)}</span>` : ''}<span class="mk-fill"></span>${right}</div>`;
}
const note = (s) => `<span class="w-tertiary" style="${fs(2)};white-space:nowrap">${s}</span>`;

// One cell high: one line of [html, width in vmin] items, as many as fit, in order.
function fitLine(c, items, gap = 1.6) {
  if (items[0]?.[2] && items[1] && items[0][1] + gap + items[1][1] > c.w / c.u) items = items.slice(1); // the icon gives way to the first text
  let used = -gap;
  const out = [];
  for (const [html, wv] of items) { if (used + gap + wv > c.w / c.u) break; used += gap + wv; out.push(html); }
  return `<div class="mk-row" style="flex:1;gap:${gap}vmin;white-space:nowrap">${out.join('')}</div>`;
}
const txt = (s, size = 2.2, more = '') => [`<span style="${fs(size)}${more}">${s}</span>`, textW(s.replace(/<[^>]+>/g, ''), size)];
const icItem = (kind, px, u) => [wxIcon(kind, px * u), px, true];
const tempItem = (t, size = 3.2) => [`<b class="w-big" style="${fs(size)}">${T(t)}</b>`, textW(T(t), size)];
// An hour or a day on one line: its name, a small icon and a figure.
const inlineItem = (name, kind, fig, u) => [`<span class="mk-row" style="gap:.6vmin"><span class="w-tertiary" style="${fs(2)}">${name}</span>${wxIcon(kind, 2.8 * u)}<span style="${fs(2.2)};font-weight:500">${fig}</span></span>`,
  textW(name, 2) + 2.8 + textW(fig.replace(/<[^>]+>/g, ''), 2.2) + 1.2];

// Wet: at least 0.1 mm/h, or a 50% chance in the hourly data.
const wetQ = (v) => num(v) && v >= 0.1;
const wetH = (x) => wetQ(x.mm) || (num(x.prob) && x.prob >= 50);

export function rainSummary(m) {
  const q = m.min15, start = Math.floor(m.place.nowMin / 15) * 15;
  const inMin = (i) => Math.max(5, Math.round((start + i * 15 - m.place.nowMin) / 5) * 5);
  if (q && q.some(wetQ)) {
    const top = q.reduce((b, v, i) => (num(v) && v > q[b] ? i : b), q.findIndex(wetQ));
    const line2 = `Heaviest around ${hm(start + top * 15)} · ${q[top].toFixed(1)} mm/h`;
    if (wetQ(q[0])) {
      const dry = q.findIndex((v) => !wetQ(v));
      return { line1: dry < 0 ? 'Rain for the next 3 hours' : `Rain stops in ${inMin(dry)} min`, line2 };
    }
    return { line1: `Rain in ${inMin(q.findIndex(wetQ))} min`, line2 };
  }
  const i = m.hours.slice(0, 13).findIndex(wetH);
  return { line1: i < 0 ? 'No rain in the next 12 hours' : i ? `Rain likely at ${m.hours[i].label}:00` : 'Rain likely now', line2: '' };
}

// The rain sentence in fewer words when the full one does not fit `avail` vmin at `size`.
function shortRain(line1, avail, size) {
  if (textW(line1, size) <= avail) return line1;
  return line1.replace('Rain stops in', 'Stops in').replace('Rain for the next 3 hours', 'Rain for 3 h')
    .replace('Rain likely at', 'Rain at').replace('Rain likely now', 'Rain now').replace('No rain in the next 12 hours', 'No rain');
}

const SKIES = {
  clearDay: ['#2f74c9', '#4f97dd', '#86bdea'], clearNight: ['#0c1633', '#1b2a52', '#2e3f6e'],
  cloud: ['#56677d', '#7f93a8', '#9fb0c2'], rain: ['#34445a', '#4f6379', '#6b7f95'],
  snow: ['#6f84a0', '#93a6bd', '#b4c3d4'], storm: ['#22263a', '#383d55', '#535972'], fog: ['#6f747c', '#8b9097', '#a7abb1'],
};
export function skyOf(kind, isDay) {
  const sky = { cloud: 'cloud', rain: 'rain', drizzle: 'rain', snow: 'snow', sleet: 'snow', storm: 'storm', fog: 'fog', night: 'clearNight', 'partly-night': 'clearNight' }[kind]
    || (isDay ? 'clearDay' : 'clearNight');
  const [a, b, c] = SKIES[sky];
  return `linear-gradient(170deg,${a} 0%,${b} 55%,${c} 100%)`;
}

// One hour as a column: the hour, its icon, its temperature, optionally the rain chance.
const hourCol = (x, i, u, o = {}) => col(`<span class="w-tertiary" style="${fs(2)}">${i === 0 && o.now ? 'Now' : x.label}</span>${wxIcon(x.kind, (o.ic || 4.4) * u)}<b style="font-weight:500">${T(x.t)}</b>${o.prob && num(x.prob) && x.prob >= 30 ? `<span style="${fs(2)};color:${BLUE};font-weight:600">${x.prob}%</span>` : ''}`, 0.6);
const hl = (d) => `${T(d.hi)} <span class="w-tertiary">${T(d.lo)}</span>`;
const dayHL = (d) => `<span style="${fs(2)};white-space:nowrap;font-weight:600">${hl(d)}</span>`;

// A blue dot for rain in a heatmap cell, larger as it rains harder; a light rim keeps it clear on cold (blue) cells.
const rainDot = (x, y, w, h, q) => `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${(Math.min(w, h) * (0.14 + 0.2 * q)).toFixed(2)}" fill="${BLUE}" stroke="rgba(255,255,255,.85)" stroke-width="1.2"/>`;
// Rain over a heatmap cell (one or two hours): null when dry, else its strength q in 0.2..1 (2.5 mm/h or more is 1;
// a likely shower with almost no mm is light).
function rainOf(row, k, span) {
  const hs = (row ?? []).slice(k, k + span).filter(Boolean), mm = Math.max(0, ...hs.map((x) => (num(x.mm) ? x.mm : 0)));
  if (!hs.some((x) => wetQ(x.mm) || (num(x.prob) && x.prob >= 50))) return null;
  return { q: clamp(mm / 2.5, 0.2, 1) };
}

export const STYLES = {
  // The temperature large, the sky, feels like and today's high and low; the next hours when tall.
  now(m, box, view) {
    const c = setup(box, 'now', view), { gw, gh, w, h, u } = c, n = m.now;
    if (gh === 1) return { html: fitLine(c, [icItem(n.kind, 3.4, u), tempItem(n.t), txt(esc(n.text), 2.2, ';font-weight:600'), txt(hiLo(m), 2, ';color:var(--label-2)')]), charts: c.charts };
    if (gh <= 2 && gw >= 5) { // strip: icon, temperature, words; the next hours when wide
      const big = clamp(h / u * 0.62, 4, 9), sub = `Feels ${T(n.feels)} · ${hiLo(m)}`;
      const used = big * 1.1 + textW(T(n.t), big) + Math.max(textW(n.text, 2.2), textW(sub, 2)) + 4.8;
      const k = Math.min(m.hours.length, 5, Math.floor((w / u - used) / 7.4));
      return { html: `<div class="mk-row" style="flex:1;gap:2.4vmin">${wxIcon(n.kind, big * u * 1.1)}<b class="w-big" style="${fs(big)}">${T(n.t)}</b>
        <div style="display:flex;flex-direction:column;gap:.4vmin;min-width:0"><span style="font-weight:600;white-space:nowrap">${esc(n.text)}</span><span class="w-muted" style="${fs(2)};white-space:nowrap">${sub}</span></div>
        <span class="mk-fill"></span>${ahead(m).slice(0, Math.max(0, k)).map((x, i) => hourCol(x, i, u, { ic: 4, now: true })).join('')}</div>`, charts: c.charts };
    }
    const big = clamp(Math.min(h / u * (gh >= 4 ? 0.3 : 0.42), w / u * 0.3, (w / u - 1.6) / (textW(T(n.t), 1) + 0.95)), 2, 15);
    const hours = gh >= 4 ? Math.min(6, m.hours.length, Math.floor(w / (7 * u))) : 0;
    const sub = `${gw >= 4 ? `Feels ${T(n.feels)} · ` : ''}${hiLo(m)}`;
    return { html: `${gh <= 2 ? '' : head(c, view, gw >= 4 ? note('Now') : '', gw >= 4 ? textW('Now', 2) : 0)}
      <div class="mk-row" style="gap:1.6vmin;margin-top:auto"><b class="w-big" style="${fs(big)}">${T(n.t)}</b><span class="mk-fill"></span>${wxIcon(n.kind, big * u * 0.95)}</div>
      <div class="mk-ell" style="font-weight:600;margin-top:.6vmin">${esc(n.text)}</div>
      <div class="w-muted" style="${fs(2)};white-space:nowrap;margin-bottom:${hours ? 0 : 'auto'}">${sub}</div>
      ${hours ? `<div class="mk-row" style="margin-top:auto;justify-content:space-between;border-top:1px solid rgba(255,255,255,.1);padding-top:1.2vmin">${ahead(m).slice(0, hours).map((x, i) => hourCol(x, i, u, { now: true })).join('')}</div>` : ''}`, charts: c.charts };
  },

  // The temperature over the next 12 or 24 hours as a curve, icons under it, the chance of rain as blue bars.
  hourly(m, box, view) {
    const c = setup(box, 'hourly', view), { gw, gh, w, h, u } = c;
    if (gh === 1) return { html: fitLine(c, ahead(m).map((x, i) => inlineItem(i ? x.label : 'Now', x.kind, T(x.t), u))), charts: c.charts };
    if (gh <= 2 && gw <= 4) { // small: the next hours as columns
      const k = Math.max(2, Math.floor(w / (7 * u)));
      return { html: `<div class="mk-row" style="flex:1;justify-content:space-between">${ahead(m).slice(0, k).map((x, i) => hourCol(x, i, u, { prob: true, now: true })).join('')}</div>`, charts: c.charts };
    }
    const list = ahead(m).slice(0, gw >= 6 ? 24 : 12).filter((x) => num(x.t)), n = list.length;
    const curve = n < 2 ? '' : c.chart((cw, ch, id) => {
      const fsz = 2 * u, labH = fsz * 1.4, icS = ch > 20 * u ? 3.6 * u : 0, rainH = ch > 16 * u ? ch * 0.16 : 0, top = fsz * 1.6;
      const y0 = top, y1 = ch - labH - icS - rainH - (icS ? u : 0);
      const lo = Math.min(...list.map((x) => x.t)) - 1, hi = Math.max(...list.map((x) => x.t)) + 1;
      const X = (i) => 3 * u + i * (cw - 6 * u) / (n - 1), Y = (t) => y0 + (1 - (t - lo) / (hi - lo)) * (y1 - y0);
      const pts = list.map((x, i) => [X(i), Y(x.t)]), d = smooth(pts);
      const step = Math.max(1, Math.ceil(7.5 * u / ((cw - 6 * u) / (n - 1)))); // labels at least 7.5vmin apart
      let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SUN}" stop-opacity=".35"/><stop offset="1" stop-color="${SUN}" stop-opacity="0"/></linearGradient>
        <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="0">${list.map((x, i) => `<stop offset="${i / (n - 1)}" stop-color="${tempCol(x.t)}"/>`).join('')}</linearGradient></defs>
        <path d="${d}L${pts[n - 1][0]},${y1}L${pts[0][0]},${y1}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="url(#${id}l)" stroke-width="2.6" stroke-linecap="round"/>`;
      const bw = Math.max(2, (cw - 6 * u) / n * 0.55);
      if (rainH) list.forEach((x, i) => { if (!num(x.prob)) return; const bh = rainH * x.prob / 100;
        s += `<rect x="${X(i) - bw / 2}" y="${ch - labH - bh}" width="${bw}" height="${bh}" rx="${Math.min(3, bw / 2)}" fill="${BLUE}" opacity="${0.25 + 0.6 * x.prob / 100}"/>`; });
      list.forEach((x, i) => {
        if (i % step) return;
        s += `<circle cx="${X(i)}" cy="${Y(x.t)}" r="3" fill="#fff"/><text x="${X(i)}" y="${Y(x.t) - fsz * 0.7}" fill="#fff" font-size="${fsz}" font-weight="600" text-anchor="middle">${T(x.t)}</text>`;
        if (icS) s += wxIconAt(x.kind, X(i) - icS / 2, y1 + u, icS);
        s += `<text x="${X(i)}" y="${ch - fsz * 0.3}" fill="${L3}" font-size="${fsz}" font-weight="600" text-anchor="middle">${i ? x.label : 'Now'}</text>`;
        if (rainH && !icS && num(x.prob) && x.prob >= 30) s += `<text x="${X(i)}" y="${ch - labH - rainH * x.prob / 100 - 4}" fill="${BLUE}" font-size="${fsz}" font-weight="600" text-anchor="middle">${x.prob}%</text>`;
      });
      return s;
    });
    const span = gw >= 6 ? 'Next 24 hours' : 'Next 12 hours';
    if (gh <= 2) return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2vmin"><div style="display:flex;flex-direction:column;justify-content:center;flex:none">${textW(view.label || 'Weather', 2.3) <= 12 ? `<span class="w-title">${esc(view.label || 'Weather')}</span>` : ''}<b class="w-big" style="${fs(5)}">${T(m.now.t)}</b><span class="w-muted" style="${fs(2)};white-space:nowrap">${esc(m.now.text)}</span></div>${curve}</div>`, charts: c.charts };
    return { html: `${head(c, view, note(span), textW(span, 2))}${curve}`, charts: c.charts };
  },

  // One row per day, its low and high as a bar on the week's scale, the chance of rain when 30% or more.
  week(m, box, view) {
    const c = setup(box, 'week', view), { gw, gh, w, h, u } = c, days = m.days;
    const known = days.filter((d) => num(d.lo) && num(d.hi));
    const lo = Math.min(...known.map((d) => d.lo)), span = Math.max(...known.map((d) => d.hi)) - lo || 1;
    const pc = (t) => clamp((t - lo) / span * 100, 0, 100);
    const bar = (d, first) => `<div style="position:relative;height:.8vmin;border-radius:99px;background:rgba(255,255,255,.12);flex:1;min-width:4vmin">${num(d.lo) && num(d.hi)
      ? `<i style="position:absolute;top:0;bottom:0;left:${pc(d.lo)}%;width:${pc(d.hi) - pc(d.lo)}%;border-radius:99px;background:linear-gradient(90deg,${tempCol(d.lo)},${tempCol(d.hi)})"></i>` : ''}${first && num(m.now.t) && known.length
      ? `<i style="position:absolute;top:50%;left:${pc(m.now.t)}%;width:1.2vmin;height:1.2vmin;margin:-.6vmin;border-radius:50%;background:#fff;box-shadow:0 0 0 .3vmin rgba(0,0,0,.5)"></i>` : ''}</div>`;
    if (!days.length) return { html: `${head(c, view)}<div class="w-muted">—</div>`, charts: c.charts };
    if (gh === 1) {
      const full = days.map((d) => inlineItem(d.name, d.kind, hl(d), u));
      return { html: fitLine(c, full[0][1] <= w / u ? full : days.map((d) => inlineItem(d.name, d.kind, T(d.hi), u))), charts: c.charts };
    }
    if (gh <= 2) { // strip: one column per day
      const k = Math.min(days.length, Math.max(2, Math.floor(w / (8.5 * u))));
      return { html: `<div class="mk-row" style="flex:1;justify-content:space-between;gap:1vmin">${days.slice(0, k).map((d) => col(`<span class="w-muted" style="${fs(2)};font-weight:600">${d.name}</span>${wxIcon(d.kind, (gh === 2 ? 4.6 : 3) * u)}${dayHL(d)}`)).join('')}</div>`, charts: c.charts };
    }
    const k = Math.min(days.length, Math.max(1, Math.floor((h - 4 * u) / (5.6 * u)))), narrow = gw <= 3, tiny = gw <= 2;
    const nameW = Math.max(...days.slice(0, k).map((d) => textW(d.name, 2.2)));
    const rows = days.slice(0, k).map((d, i) => `<div class="mk-row" style="flex:1;gap:${narrow ? 1 : 1.6}vmin;border-top:${i ? 1 : 0}px solid rgba(255,255,255,.08)">
      <span style="width:${nameW.toFixed(2)}vmin;font-weight:600;flex:none">${d.name}</span>${wxIcon(d.kind, 4 * u)}
      ${narrow ? '' : `<span style="width:4.6vmin;flex:none;${fs(2)};font-weight:600;color:${BLUE}">${num(d.prob) && d.prob >= 30 ? d.prob + '%' : ''}</span>`}
      ${tiny ? '' : `<span class="w-tertiary" style="width:4.4vmin;text-align:right;flex:none">${T(d.lo)}</span>`}${narrow ? '<span class="mk-fill"></span>' : bar(d, i === 0)}<span style="width:4.4vmin;text-align:right;flex:none;font-weight:500">${T(d.hi)}</span></div>`).join('');
    return { html: `${head(c, view, note(`${k} days`), textW(`${k} days`, 2))}<div style="flex:1;display:flex;flex-direction:column;min-height:0">${rows}</div>`, charts: c.charts };
  },

  // When it starts and how hard, the next 3 hours in 15-minute steps (else 12 hours), then the chance per hour.
  rain(m, box, view) {
    const c = setup(box, 'rain', view), { gw, gh, w, u } = c, { line1, line2 } = rainSummary(m);
    const quarters = !!m.min15, vals = (quarters ? m.min15 : m.hours.slice(0, 12).map((x) => x.mm)).map((v) => (num(v) ? v : null));
    const marks = quarters ? ['Now', '+1 h', '+2 h', '+3 h'] : ['Now', '+4 h', '+8 h', '+12 h'];
    const max = Math.max(...vals.filter(num), 2), ic = line1.startsWith('Rain') ? 'rain' : m.now.kind;
    const bars = (o = {}) => (!vals.some(num) ? '' : c.chart((cw, ch) => {
      const fsz = 2 * u, labH = o.labels ? fsz * 1.5 : 0, n = vals.length, bw = (cw - (n - 1) * 3) / n;
      let s = `<path d="M0,${ch - labH}H${cw}" stroke="rgba(255,255,255,.2)"/>`;
      vals.forEach((v, i) => { if (v === null) return; const bh = Math.max(2, (ch - labH - 2) * v / max);
        s += `<rect x="${i * (bw + 3)}" y="${ch - labH - bh}" width="${bw}" height="${bh}" rx="${Math.min(4, bw / 3)}" fill="${BLUE}" opacity="${v ? 0.45 + 0.55 * v / max : 0.2}"/>`; });
      // All four marks when each pair is 1vmin apart, else the first and the last only.
      const mw = marks.map((t) => textW(t, 2)), all = Math.max(mw[0] + mw[1] / 2, (mw[1] + mw[2]) / 2, mw[2] / 2 + mw[3]) + 1 <= cw / u / 3;
      if (labH) marks.forEach((t, i) => { if (!all && i % 3) return; s += `<text x="${i === 3 ? cw : i * cw / 3}" y="${ch - fsz * 0.2}" fill="${L3}" font-size="${fsz}" font-weight="600" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}">${t}</text>`; });
      return s;
    }, o.style || ''));
    const l2 = line2 ? [txt(line2, 2, ';color:var(--label-2)')] : [];
    if (gh === 1) return { html: fitLine(c, [icItem(ic, 3, u), txt(shortRain(line1, w / u - 4.6, 2.2), 2.2, ';font-weight:600'), ...l2]), charts: c.charts };
    if (gh <= 2) {
      if (gw <= 4) return { html: `<div class="mk-row" style="gap:1vmin">${wxIcon(ic, 3.6 * u)}<b style="font-weight:600;white-space:nowrap;${fs(clamp((w / u - 4.6) / (textW(shortRain(line1, w / u - 4.6, 2), 1)), 2, 2.4))}">${shortRain(line1, w / u - 4.6, 2)}</b></div>${bars({ style: 'margin-top:1vmin' })}`, charts: c.charts };
      const big = clamp((w / u * 0.4) / textW(line1, 1), 2, 3);
      return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;gap:.6vmin;flex:none;max-width:40%">${wxIcon(ic, 4.6 * u)}<b style="${fs(big)};font-weight:600">${line1}</b>${line2 ? `<span class="w-muted" style="${fs(2)}">${line2}</span>` : ''}</div>${bars({ labels: true })}</div>`, charts: c.charts };
    }
    const hourly = gh >= 4 && gw >= 4 ? Math.min(12, m.hours.length, Math.floor(w / (8.4 * u))) : 0;
    const said = shortRain(line1, w / u, 2), big = clamp((w / u) / textW(said, 1), 2, gw >= 6 ? 4.4 : 3.2);
    return { html: `${head(c, view, wxIcon(ic, 3.4 * u), 3.4)}<b style="${fs(big)};font-weight:600;white-space:nowrap">${said}</b><span class="w-muted" style="${fs(2)};margin:.4vmin 0 1.2vmin">${line2}</span>
      ${bars({ labels: true })}
      ${hourly ? `<div class="mk-row" style="justify-content:space-between;margin-top:1.4vmin;border-top:1px solid rgba(255,255,255,.1);padding-top:1vmin">${m.hours.slice(0, hourly).map((x) => col(`<span style="${fs(2)};font-weight:600;color:${num(x.prob) && x.prob >= 30 ? BLUE : 'var(--label-3)'}">${num(x.prob) ? x.prob + '%' : '—'}</span><span class="w-tertiary" style="${fs(2)}">${x.label}</span>`, 0.4)).join('')}</div>` : ''}`, charts: c.charts };
  },

  // The sun on its arc between sunrise and sunset, the length of the day; at night a moon from sunset to sunrise.
  sun(m, box, view) {
    const c = setup(box, 'sun', view), { gw, gh, u } = c, s = m.sun, now = m.place.nowMin;
    const has = num(s.riseMin) && num(s.setMin) && s.setMin > s.riseMin;
    const night = has && (now < s.riseMin || now >= s.setMin);
    const f = !has ? 0 : night ? ((now - s.setMin + 1440) % 1440) / (s.riseMin + 1440 - s.setMin) : (now - s.riseMin) / (s.setMin - s.riseMin);
    const [left, right] = night ? [s.set, s.rise] : [s.rise, s.set];
    const len = num(s.daylightMin) ? `${dur(s.daylightMin)} of daylight` : !has ? 'No sunrise today' : '';
    const delta = !num(s.deltaMin) ? '' : s.deltaMin === 0 ? 'Same as yesterday' : `${Math.abs(s.deltaMin)} min ${s.deltaMin > 0 ? 'more' : 'less'} than yesterday`;
    const until = !has ? '' : night ? `Sunrise in ${dur((s.riseMin - now + 1440) % 1440)}` : `Sunset in ${dur(s.setMin - now)}`;
    const arc = (o = {}) => (!has ? '' : c.chart((cw, ch, id) => {
      const pad = 3 * u, base = ch - (o.labels ? 3.4 * u : u), W = cw - pad * 2, A = Math.max(1, Math.min(base - 2 * u, W * 0.42));
      const P = (t) => [pad + t * W, base - Math.sin(Math.PI * t) * A], pts = Array.from({ length: 41 }, (_, i) => P(i / 40));
      const [sx, sy] = P(f), done = pts.filter((_, i) => i / 40 <= f).concat([P(f)]);
      const dot = night ? MOON : SUN;
      return `<defs><radialGradient id="${id}"><stop offset="0" stop-color="${dot}" stop-opacity=".55"/><stop offset="1" stop-color="${dot}" stop-opacity="0"/></radialGradient>
        <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SUN}" stop-opacity=".22"/><stop offset="1" stop-color="${SUN}" stop-opacity="0"/></linearGradient></defs>
        <path d="M0,${base}H${cw}" stroke="rgba(255,255,255,.25)"/>
        <path d="${smooth(pts)}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="2" stroke-dasharray="3 6"/>
        ${night ? '' : `<path d="${smooth(done)}L${sx},${base}L${pad},${base}Z" fill="url(#${id}a)"/><path d="${smooth(done)}" fill="none" stroke="${SUN}" stroke-width="3" stroke-linecap="round"/>`}
        <circle cx="${sx}" cy="${sy}" r="${Math.max(10, A * 0.2)}" fill="url(#${id})"/><circle cx="${sx}" cy="${sy}" r="${Math.max(5, A * 0.07)}" fill="${dot}"/>
        ${o.labels ? `<text x="${pad}" y="${ch - 0.4 * u}" fill="${L2}" font-size="${2 * u}" font-weight="600" text-anchor="middle">${left}</text><text x="${cw - pad}" y="${ch - 0.4 * u}" fill="${L2}" font-size="${2 * u}" font-weight="600" text-anchor="middle">${right}</text>` : ''}`;
    }, o.style || ''));
    const times = (sz) => `<div style="display:flex;gap:3vmin">${[['Sunrise', s.rise], ['Sunset', s.set]].map(([k, v]) => `<div style="display:flex;flex-direction:column;min-width:0"><span class="w-muted" style="${fs(2)};font-weight:600;white-space:nowrap">${k}</span><b class="w-big" style="${fs(sz)}">${v || '—'}</b></div>`).join('')}</div>`;
    const small = (t, more = '') => (t ? `<span class="w-muted" style="${fs(2)};white-space:nowrap${more}">${t}</span>` : '');
    const riseI = txt(`<span class="w-muted">Sunrise</span> ${s.rise || '—'}`, 2.2, ';font-weight:600'), setI = txt(`<span class="w-muted">Sunset</span> ${s.set || '—'}`, 2.2, ';font-weight:600');
    if (gh === 1) return { html: fitLine(c, [icItem(night ? 'night' : 'sun', 3, u), ...(night ? [riseI, setI] : [setI, riseI]), ...(len ? [txt(len, 2, ';color:var(--label-2)')] : [])]), charts: c.charts };
    if (gh <= 2 && gw >= 5) return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin">${arc({ style: 'flex:none;width:38%' })}<div style="display:flex;flex-direction:column;justify-content:center;gap:1vmin">${times(4)}${small(len)}</div></div>`, charts: c.charts };
    if (gh <= 2) return { html: `${times(gw <= 2 ? 3 : 3.4)}${textW(len, 2) <= c.w / u ? small(len, ';margin-top:auto') : ''}`, charts: c.charts };
    const wide = gw >= 4;
    return { html: `${head(c, view, wide ? note(len) : '', wide ? textW(len, 2) : 0)}${has ? arc({ labels: true, style: 'margin-top:1vmin' }) : `<div style="flex:1">${times(4)}</div>`}
      ${wide ? `<div class="mk-row" style="margin-top:1vmin">${small(until)}<span class="mk-fill"></span>${gw >= 6 ? note(delta) : ''}</div>` : small(has ? until : len, ';margin-top:1vmin')}`, charts: c.charts };
  },

  // The small numbers as tiles, as many as fit: feels like, wind, humidity, UV, air, pressure, visibility, sunset.
  details(m, box, view) {
    const c = setup(box, 'details', view), { gh, w, h, u } = c, n = m.now;
    const compass = (px) => `<svg width="${px}" height="${px}" viewBox="0 0 40 40" style="flex:none"><circle cx="20" cy="20" r="17" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="2"/>${num(n.dir) ? `<path d="M20 6l5 16h-10z" fill="#fff" transform="rotate(${n.dir + 180} 20 20)"/>` : ''}</svg>`;
    const meter = (frac, grad) => `<div style="position:relative;height:.7vmin;border-radius:99px;background:${grad};margin-top:auto"><i style="position:absolute;top:50%;left:${clamp(frac, 0, 1) * 100}%;width:1.2vmin;height:1.2vmin;margin:-.6vmin;border-radius:50%;background:#fff;box-shadow:0 0 0 .3vmin rgba(0,0,0,.5)"></i></div>`;
    const compassTxt = compassOf(n.dir);
    const feelsTxt = !num(n.feels) || !num(n.t) ? '' : n.feels < n.t - 1 ? 'Wind chill' : n.feels > n.t + 1 ? 'Feels warmer' : 'Like the real one';
    const uvTxt = !num(n.uv) ? '' : n.uv < 3 ? 'Low' : n.uv < 6 ? 'Moderate' : n.uv < 8 ? 'High' : n.uv < 11 ? 'Very high' : 'Extreme';
    const p3 = m.hours[3]?.pres, trend = !num(n.pres) || !num(p3) ? '' : Math.abs(p3 - n.pres) <= 1 ? 'Steady' : p3 > n.pres ? 'Rising' : 'Falling';
    const visTxt = !num(n.vis) ? '' : n.vis >= 10 ? 'Clear' : n.vis >= 4 ? 'Hazy' : n.vis >= 1 ? 'Mist' : 'Fog';
    const a = m.air, aqi = a && num(a.aqi) ? a.aqi : null;
    const aqiTxt = aqi === null ? '' : airBand(aqi)[3];
    const list1 = (tiles) => tiles.map(([k, v]) => txt(`<span class="w-muted">${k}</span> ${String(v).replace(/<small[^>]*>/, ' <small style="font-size:2vmin;color:var(--label-2)">')}`, 2.2, ';font-weight:500'));
    const TILES = [
      ['Feels like', T(n.feels), feelsTxt],
      ['Wind', N(n.wind, 'km/h'), [num(n.gust) ? `Gusts ${Math.round(n.gust)}` : '', compassTxt].filter(Boolean).join(' · '), compass],
      ['Humidity', N(n.hum, '%'), num(n.dew) ? `Dew point ${T(n.dew)}` : ''],
      ['UV index', num(n.uv) ? Math.round(n.uv) : '—', uvTxt, null, num(n.uv) ? meter(n.uv / 11, 'linear-gradient(90deg,#30d158,#ffd60a,#ff9f0a,#ff453a,#bf5af2)') : ''],
      ...(a ? [['Air quality', aqi === null ? '—' : Math.round(aqi), aqiTxt, null, aqi === null ? '' : meter(aqi / 100, 'linear-gradient(90deg,#30d158,#a3e35a,#ffd60a,#ff9f0a,#ff453a)')]] : []),
      ['Pressure', N(n.pres, 'hPa'), trend],
      ['Visibility', N(n.vis, 'km'), visTxt],
      ['Sunset', m.sun.set || '—', m.sun.rise ? `Sunrise ${m.sun.rise}` : ''],
    ];
    if (gh === 1) return { html: fitLine(c, list1(TILES)), charts: c.charts };
    const strip = gh <= 2, cols = Math.max(1, Math.floor(w / (19 * u)));
    // Full tiles only: a tile needs 12.5vmin, plus the 1vmin gap; the title row takes 4.2vmin.
    const rows = strip ? 1 : clamp(Math.floor((h / u - 4.2 + 1) / 13.5), 1, Math.ceil(TILES.length / cols)), list = TILES.slice(0, cols * rows);
    const tile = ([k, v, sub, extra, foot]) => `<div style="background:var(--fill);border-radius:2vmin;padding:1.2vmin 1.4vmin;display:flex;flex-direction:column;min-width:0;min-height:0;gap:.3vmin">
      <div class="mk-row" style="gap:1vmin"><span class="w-muted" style="${fs(2)};font-weight:600;white-space:nowrap">${k}</span><span class="mk-fill"></span>${extra ? extra(2.8 * u) : ''}</div><b class="w-big" style="${fs(strip ? 3.4 : 4)};white-space:nowrap">${v}</b>
      ${foot || `<span class="w-tertiary mk-ell" style="${fs(2)};margin-top:auto">${sub}</span>`}</div>`;
    return { html: `${strip ? '' : head(c, view)}<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));gap:1vmin;min-height:0">${list.map(tile).join('')}</div>`, charts: c.charts };
  },

  // The cell becomes the sky: a gradient for the weather and the time of day, a big icon and the temperature.
  hero(m, box, view) {
    const c = setup(box, 'hero', view), { gw, gh, w, h, u } = c, n = m.now, name = view.label || 'Weather';
    const label = (size) => (textW(name, size) <= w / u * (gh <= 2 ? 0.4 : 1) ? esc(name) : ''); // only when it fits on one line
    const sky = `<div style="position:absolute;inset:calc(var(--pane-pad) * -1);background:${skyOf(n.kind, n.isDay)};opacity:.92;z-index:0"></div>`;
    if (gh === 1) return { html: `${sky}<div style="position:relative;flex:1;display:flex">${fitLine(c, [icItem(n.kind, 3.4, u), tempItem(n.t), txt(esc(n.text), 2.2, ';font-weight:600'), txt(shortRain(rainSummary(m).line1, w / u * 0.4, 2.2), 2.2, ';color:rgba(255,255,255,.9)')])}</div>`, charts: c.charts };
    if (gh <= 2 && gw < 5) { // icon and temperature, the words under them when they fit
      const big = clamp((w / u - 1.6) / (1.3 + textW(T(n.t), 1)), 2, 7);
      return { html: `${sky}<div style="position:relative;flex:1;display:flex;flex-direction:column;justify-content:center;gap:.4vmin"><div class="mk-row" style="gap:1.6vmin">${wxIcon(n.kind, big * u * 1.3)}<b class="w-big" style="${fs(big)}">${T(n.t)}</b></div>
        <span class="mk-ell" style="${fs(2)};color:rgba(255,255,255,.85)">${esc(n.text)}</span></div>`, charts: c.charts };
    }
    if (gh <= 2) {
      const big = clamp(h / u * 0.55, 4, 8), rain = shortRain(rainSummary(m).line1, w / u * 0.3, 2.2);
      return { html: `${sky}<div class="mk-row" style="flex:1;gap:2vmin;position:relative">${wxIcon(n.kind, big * u * 1.3)}<b class="w-big" style="${fs(big)}">${T(n.t)}</b><div style="display:flex;flex-direction:column;min-width:0">${gw >= 5 && label(2.2) ? `<span style="font-weight:600;white-space:nowrap">${label(2.2)}</span>` : ''}<span class="mk-ell" style="${fs(2)};color:rgba(255,255,255,.85)">${esc(n.text)}${gw >= 5 ? ` · ${hiLo(m)}` : ''}</span></div>
        ${gw >= 8 ? `<span class="mk-fill"></span><span style="${fs(2.2)};font-weight:600;color:rgba(255,255,255,.9);white-space:nowrap">${rain}</span>` : ''}</div>`, charts: c.charts };
    }
    const big = clamp(Math.min(h / u * 0.34, w / u * 0.32), 6, 16);
    const date = today(m).date, day = date ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(date + 'T00:00Z').getUTCDay()] + ', ' : '';
    return { html: `${sky}<div style="position:relative;display:flex;flex-direction:column;flex:1;min-height:0">
      ${label(2.6) ? `<span style="font-weight:600;white-space:nowrap;${fs(2.6)}">${label(2.6)}</span>` : ''}<span class="mk-ell" style="${fs(2)};color:rgba(255,255,255,.8)">${day}${hm(m.place.nowMin)}</span>
      <div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${wxIcon(n.kind, Math.min(h * 0.4, w * 0.5))}</div>
      <div class="mk-row" style="align-items:flex-end"><b class="w-big" style="${fs(big)}">${T(n.t)}</b><span class="mk-fill"></span><div style="display:flex;flex-direction:column;align-items:flex-end;gap:.3vmin;padding-bottom:.6vmin;min-width:0"><span class="mk-ell" style="font-weight:600">${esc(n.text)}</span><span style="${fs(2)};color:rgba(255,255,255,.85);white-space:nowrap">${hiLo(m)}</span></div></div></div>`, charts: c.charts };
  },

  // Now and the next 3 days, the widget as it was, tidied.
  compact(m, box, view) {
    const c = setup(box, 'compact', view), { gw, gh, w, h, u } = c, n = m.now, days = m.days.slice(1, 4);
    if (gh === 1) return { html: fitLine(c, [icItem(n.kind, 3.4, u), tempItem(n.t), txt(esc(n.text), 2.2, ';font-weight:600'), ...days.map((d) => inlineItem(d.name, d.kind, hl(d), u))]), charts: c.charts };
    if (gh <= 2) {
      const k = Math.min(days.length, gw >= 8 ? 3 : gw >= 5 ? 2 : 0);
      return { html: `<div class="mk-row" style="flex:1;gap:2vmin">${wxIcon(n.kind, 5.4 * u)}<div style="display:flex;flex-direction:column;min-width:0"><b class="w-big" style="${fs(5)}">${T(n.t)}</b><span class="w-muted mk-ell" style="${fs(2)}">${esc(n.text)}</span></div>
        ${k ? '<span class="mk-fill"></span>' : ''}${days.slice(0, k).map((d) => `<div style="display:flex;flex-direction:column;align-items:center;gap:.4vmin;padding-left:2vmin;border-left:1px solid rgba(255,255,255,.1)"><span class="w-muted" style="${fs(2)};font-weight:600">${d.name}</span>${wxIcon(d.kind, 3.6 * u)}${dayHL(d)}</div>`).join('')}</div>`, charts: c.charts };
    }
    const big = clamp(Math.min(h / u * 0.2, w / u * 0.24), 5, 10), oneSub = gw >= 6 || textW(`${n.text} · ${hiLo(m)}`, 2) <= w / u;
    // Day rows (5.2vmin each) in what the title (4.2), the temperature, the words and the 1vmin margin leave.
    const k = clamp(Math.floor((h / u - 4.2 - big - (gw >= 6 ? 0 : oneSub ? 2.6 : 5.2) - 1) / 5.2), 0, days.length);
    return { html: `${head(c, view)}<div class="mk-row" style="gap:1.6vmin"><b class="w-big" style="${fs(big)}">${T(n.t)}</b>${wxIcon(n.kind, big * u)}<span class="mk-fill"></span>${gw >= 6 ? `<div style="display:flex;flex-direction:column;align-items:flex-end;min-width:0"><span class="mk-ell" style="font-weight:600">${esc(n.text)}</span><span class="w-muted" style="${fs(2)};white-space:nowrap">${hiLo(m)}</span></div>` : ''}</div>
      ${gw >= 6 ? '' : oneSub ? `<span class="w-muted" style="${fs(2)};white-space:nowrap">${esc(n.text)} · ${hiLo(m)}</span>`
    : `<span class="w-muted mk-ell" style="${fs(2)}">${esc(n.text)}</span><span class="w-muted" style="${fs(2)};white-space:nowrap">${hiLo(m)}</span>`}
      <div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;margin-top:1vmin">${days.slice(0, k).map((d) => `<div class="mk-row" style="padding:.7vmin 0;border-top:1px solid rgba(255,255,255,.08)"><span style="width:${Math.max(0, ...days.map((x) => textW(x.name, 2.2))).toFixed(2)}vmin;font-weight:600;flex:none">${d.name}</span>${wxIcon(d.kind, 3.6 * u)}<span class="mk-fill"></span>${gw <= 2 ? '' : `<span class="w-tertiary">${T(d.lo)}</span>`}<b style="font-weight:600;width:4.4vmin;text-align:right">${T(d.hi)}</b></div>`).join('')}</div>`, charts: c.charts };
  },

  // The week as a chart: the highs and the lows as two curves with the band between them, the rain chance as
  // bars, the days and icons along the bottom. As many days as their labels have room for, 4 at most when narrow.
  band(m, box, view) {
    const c = setup(box, 'band', view), { gw, gh, w, u } = c;
    const known = m.days.filter((d) => num(d.lo) && num(d.hi));
    if (gh === 1 || known.length < 2) {
      const full = known.map((d) => inlineItem(d.name, d.kind, hl(d), u)); // only the highs when the first day does not fit
      return { html: `${gh >= 3 ? head(c, view) : ''}${fitLine(c, !full.length ? [txt('—')] : full[0][1] <= w / u ? full : known.map((d) => inlineItem(d.name, d.kind, T(d.hi), u)))}`, charts: c.charts };
    }
    const lws = known.map((d) => Math.max(textW(d.name, 2), textW(T(d.hi), 2), textW(T(d.lo), 2))); // each day's widest label, vmin
    const pads = (k) => [Math.max(3, lws[0] / 2 + 0.5), Math.max(3, lws[k - 1] / 2 + 0.5)];
    // As many days as fit with each pair of neighbouring labels at least 1vmin apart.
    const fits = (k) => { const [pl, pr] = pads(k), sp = (w / u - pl - pr) / (k - 1); return lws.slice(0, k - 1).every((a, i) => sp >= (a + lws[i + 1]) / 2 + 1); };
    let k = Math.min(gw <= 3 ? 4 : 7, known.length);
    while (k > 2 && !fits(k)) k--;
    const list = known.slice(0, k), [padL, padR] = pads(k);
    const chart = c.chart((cw, ch, id) => {
      const fsz = 2 * u, icS = ch > 18 * u ? 3.6 * u : 0, gap = icS ? 0.6 * u : 0, labH = fsz * 1.5, rainH = ch > 14 * u ? ch * 0.14 : 0;
      const top = fsz * 1.8, bot = ch - labH - icS - gap - rainH - fsz * 1.6;
      const lo = Math.min(...list.map((d) => d.lo)), hi = Math.max(...list.map((d) => d.hi));
      const X = (i) => padL * u + i * (cw - (padL + padR) * u) / (k - 1), Y = (t) => top + (1 - (t - lo) / (hi - lo || 1)) * (bot - top);
      const H = list.map((d, i) => [X(i), Y(d.hi)]), L = list.map((d, i) => [X(i), Y(d.lo)]);
      let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SUN}" stop-opacity=".45"/><stop offset="1" stop-color="${BLUE}" stop-opacity=".35"/></linearGradient></defs>
        <path d="${smooth(H)}L${smooth([...L].reverse()).slice(1)}Z" fill="url(#${id})"/>
        <path d="${smooth(H)}" fill="none" stroke="${SUN}" stroke-width="2.6"/><path d="${smooth(L)}" fill="none" stroke="${BLUE}" stroke-width="2.6"/>`;
      const bw = Math.min(5 * u, (cw - (padL + padR) * u) / k * 0.4);
      list.forEach((d, i) => {
        s += `<circle cx="${X(i)}" cy="${Y(d.hi)}" r="3.2" fill="${SUN}"/><circle cx="${X(i)}" cy="${Y(d.lo)}" r="3.2" fill="${BLUE}"/>
          <text x="${X(i)}" y="${Y(d.hi) - fsz * 0.6}" fill="#fff" font-size="${fsz}" font-weight="600" text-anchor="middle">${T(d.hi)}</text>
          <text x="${X(i)}" y="${Y(d.lo) + fsz * 1.3}" fill="${L2}" font-size="${fsz}" font-weight="600" text-anchor="middle">${T(d.lo)}</text>`;
        if (rainH && num(d.prob)) { const bh = Math.max(2, rainH * d.prob / 100);
          s += `<rect x="${X(i) - bw / 2}" y="${ch - labH - icS - gap - bh}" width="${bw}" height="${bh}" rx="3" fill="${BLUE}" opacity="${0.25 + 0.6 * d.prob / 100}"/>`; }
        if (icS) s += wxIconAt(d.kind, X(i) - icS / 2, ch - labH - icS, icS);
        s += `<text x="${X(i)}" y="${ch - fsz * 0.3}" fill="${L2}" font-size="${fsz}" font-weight="600" text-anchor="middle">${d.name}</text>`;
      });
      return s;
    });
    return { html: `${gh >= 3 ? head(c, view, note(`${k} days`), textW(`${k} days`, 2)) : ''}${chart}`, charts: c.charts };
  },

  // One square per hour for up to 7 days, coloured over the week's range; hours along the top, days down the
  // side, a white line for now, a legend when tall. Narrow cells use 2-hour squares.
  heatmap(m, box, view) {
    const c = setup(box, 'heatmap', view), { gh, w, h, u } = c, vals = m.grid.flat().filter(num);
    if (!vals.length) return { html: `${gh >= 3 ? head(c, view) : ''}${fitLine(c, [txt('—')])}`, charts: c.charts };
    const lo = Math.min(...vals), hi = Math.max(...vals), titled = gh >= 3, legend = gh >= 4, top = gh >= 2 ? 3 : 0;
    const rows = gh === 1 ? 1 : clamp(Math.floor((h / u - (titled ? 4.2 : 0) - (legend ? 3 : 0) - top) / 3.2), 1, m.grid.length);
    const step = w < 40 * u ? 2 : 1, n = 24 / step;
    const name = (r) => { const d = m.days[r]?.date; return d ? DAY3[new Date(d + 'T00:00Z').getUTCDay()] : ''; };
    const wetAt = (r, i) => rainOf(m.rainGrid?.[r], i * step, step);
    const anyWet = m.grid.slice(0, rows).some((_, r) => Array.from({ length: n }, (_, i) => wetAt(r, i)).some(Boolean));
    const chart = c.chart((cw, ch) => {
      const fsz = 2 * u, labW = 5 * u, topH = top * u, cellW = (cw - labW) / n, cellH = (ch - topH) / rows;
      let s = '';
      if (topH) [0, 6, 12, 18].forEach((hh) => { s += `<text x="${labW + hh / step * cellW}" y="${fsz * 1.1}" fill="${L3}" font-size="${fsz}" font-weight="600">${String(hh).padStart(2, '0')}</text>`; });
      m.grid.slice(0, rows).forEach((row, r) => {
        s += `<text x="0" y="${topH + r * cellH + cellH / 2 + fsz * 0.35}" fill="rgba(235,235,245,.85)" font-size="${fsz}" font-weight="600">${name(r)}</text>`;
        for (let i = 0; i < n; i++) { const t = row[i * step];
          const x0 = labW + i * cellW + 0.8, y0 = topH + r * cellH + 0.8, cw2 = Math.max(0, cellW - 1.6), ch2 = Math.max(0, cellH - 1.6);
          s += `<rect x="${x0}" y="${y0}" width="${cw2}" height="${ch2}" rx="${Math.min(3, cellW / 4)}" fill="${num(t) ? heatCol(t, lo, hi) : 'rgba(255,255,255,.08)'}"/>`;
          const wet = wetAt(r, i);
          if (wet) s += rainDot(x0, y0, cw2, ch2, wet.q); }
      });
      const nx = labW + m.place.nowMin / 60 / step * cellW;
      return s + `<path d="M${nx},${Math.max(1, topH - 2)}V${topH + cellH}" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`;
    });
    const long = `${rows} days, hour by hour`, said = rows === 1 ? 'Today, hour by hour' : long;
    const tag = fitText([said, rows === 1 ? 'Today' : `${rows} days`], w / u, 2);
    const key = `<div class="mk-row" style="gap:1vmin;margin-top:.6vmin"><span class="w-tertiary" style="${fs(2)}">${T(lo)}</span><i style="flex:1;max-width:24vmin;height:.8vmin;border-radius:99px;background:linear-gradient(90deg,${heatCol(lo, lo, hi)},${heatCol((lo + hi) / 2, lo, hi)},${heatCol(hi, lo, hi)})"></i><span class="w-tertiary" style="${fs(2)}">${T(hi)}</span>${anyWet ? `<span class="w-muted" style="${fs(2)};margin-left:2vmin;white-space:nowrap"><i style="display:inline-block;width:1.1vmin;height:1.1vmin;border-radius:50%;background:${BLUE};margin-right:.6vmin"></i>Rain</span>` : ''}</div>`;
    return { html: `${titled ? head(c, view, note(tag), textW(tag, 2)) : ''}${chart}${legend ? key : ''}`, charts: c.charts };
  },

  // The next 24 hours around a dial, each hour coloured by temperature, night shaded, rain on an inner blue arc;
  // now at the top, the temperature in the middle. In a strip, a short summary beside the dial.
  clock(m, box, view) {
    const c = setup(box, 'clock', view), { gw, gh, w, h, u } = c, n = m.now, hs = m.hours.slice(0, 24), s = m.sun;
    const wet = hs.map(wetH), i0 = wet.indexOf(true), dry = wet.indexOf(false);
    const rain = !hs.length ? '' : wet[0] ? (dry < 0 ? 'Rain for 24 hours' : `Rain until ${hs[dry].label}:00`) : i0 < 0 ? 'Dry for 24 hours' : `Rain from ${hs[i0].label}:00`;
    const ts = hs.filter((x) => num(x.t)), low = ts.length ? ts.reduce((a, b) => (b.t < a.t ? b : a)) : null;
    const lowTxt = low ? `Low ${T(low.t)} at ${low.label}:00` : '';
    if (gh === 1) return { html: fitLine(c, [icItem(n.kind, 3.4, u), tempItem(n.t), ...(rain ? [txt(rain, 2.2, ';font-weight:600')] : []), ...(lowTxt ? [txt(lowTxt, 2, ';color:var(--label-2)')] : [])]), charts: c.charts };
    const strip = gh <= 2 && gw >= 4, titled = !strip && gh >= 3, legend = !strip && gh >= 4;
    const S = Math.max(0, strip ? h : Math.min(w, h - (titled ? 4.2 * u : 0) - (legend ? 3.4 * u : 0)));
    const labels = S >= 22 * u, V = labels ? 100 : 80; // hour labels at r=44 need 2vmin text to fit the 6-unit margin
    const tsAll = hs.map((x) => x.t).filter(num), tlo = Math.min(...tsAll), thi = Math.max(...tsAll);
    const night = (x) => num(s.riseMin) && num(s.setMin) && (x.hour * 60 + 30 < s.riseMin || x.hour * 60 + 30 >= s.setMin);
    const seg = (i, r0, r1) => { const a0 = (i / 24) * 2 * Math.PI - Math.PI / 2 + 0.02, a1 = ((i + 1) / 24) * 2 * Math.PI - Math.PI / 2 - 0.02, P = (r, a) => `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`;
      return `M${P(r1, a0)}A${r1},${r1} 0 0 1 ${P(r1, a1)}L${P(r0, a1)}A${r0},${r0} 0 0 0 ${P(r0, a0)}Z`; };
    let svg = hs.map((x, i) => `<path d="${seg(i, 28, 36)}" fill="${num(x.t) ? heatCol(x.t, tlo, thi) : 'rgba(255,255,255,.12)'}" opacity="${night(x) ? '.45' : '1'}"/>`).join('');
    svg += hs.map((x, i) => (wet[i] ? `<path d="${seg(i, 23, 26)}" fill="${BLUE}"/>` : '')).join('');
    if (labels) [0, 6, 12, 18].forEach((k) => { if (k >= hs.length) return; const a = k / 24 * 2 * Math.PI - Math.PI / 2;
      svg += `<text x="${(50 + 44 * Math.cos(a)).toFixed(2)}" y="${(50 + 44 * Math.sin(a)).toFixed(2)}" fill="rgba(235,235,245,.55)" font-size="${(2 * u * V / S).toFixed(2)}" font-weight="600" text-anchor="middle" dominant-baseline="central">${k ? hs[k].label : 'Now'}</text>`; });
    svg += '<circle cx="50" cy="12" r="2" fill="#fff"/>';
    const inner = 56 * S / V / u, big = clamp(Math.min(inner * 0.34, inner * 0.8 / textW(T(n.t), 1)), 2, 12); // inner circle, vmin
    const words = inner >= 12 && textW(n.text, 2) <= inner * 0.85;
    const dial = !hs.length ? `<b class="w-big" style="${fs(5)}">${T(n.t)}</b>` : `<div style="position:relative;width:${S}px;height:${S}px;flex:none"><svg width="${S}" height="${S}" viewBox="${(50 - V / 2)} ${(50 - V / 2)} ${V} ${V}" style="display:block">${svg}</svg>
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><b class="w-big" style="${fs(big)}">${T(n.t)}</b>${words ? `<span class="w-muted" style="${fs(2)};font-weight:600;white-space:nowrap">${esc(n.text)}</span>` : ''}</div></div>`;
    if (strip) {
      const avail = (w - S) / u - 2.4, name = view.label || 'Weather';
      const l1 = fitText([rain, rain.replace(/:00$/, '')], avail, 2.2), l2 = fitText([lowTxt, low ? `Low ${T(low.t)}` : ''], avail, 2);
      return { html: `<div class="mk-row" style="flex:1;gap:2.4vmin">${dial}<div style="display:flex;flex-direction:column;gap:.6vmin;min-width:0">${textW(name, 2.3) <= avail ? `<span class="w-title">${esc(name)}</span>` : ''}${textW(l1, 2.2) <= avail ? `<span style="font-weight:600;white-space:nowrap">${l1}</span>` : ''}${textW(l2, 2) <= avail ? `<span class="w-muted" style="${fs(2)};white-space:nowrap">${l2}</span>` : ''}</div></div>`, charts: c.charts };
    }
    const keyFull = textW('Rain', 2) + 1.7 + 2 + textW('Shaded: night', 2) <= w / u;
    const key = `<div class="mk-row" style="justify-content:center;gap:2vmin;${fs(2)};white-space:nowrap"><span class="w-muted"><i style="display:inline-block;width:1.1vmin;height:1.1vmin;border-radius:50%;background:${BLUE};margin-right:.6vmin"></i>Rain</span>${keyFull ? '<span class="w-tertiary">Shaded: night</span>' : ''}</div>`;
    const tag = fitText(['Next 24 hours', '24 h'], w / u, 2);
    return { html: `${titled ? head(c, view, note(tag), textW(tag, 2)) : ''}<div style="flex:1;display:flex;align-items:center;justify-content:center;min-height:0">${dial}</div>${legend && hs.length ? key : ''}`, charts: c.charts };
  },

  // The wind now and its gusts in figures, then the speed over 12 or 24 hours as an area, the gusts dashed and
  // arrows for where it blows from. A small cell shows the figures only.
  wind(m, box, view) {
    const c = setup(box, 'wind', view), { gw, gh, u } = c, n = m.now, list = m.hours.slice(0, gw >= 6 ? 24 : 12), k = list.length;
    const sub = [compassOf(n.dir), num(n.gust) ? `gusts ${Math.round(n.gust)}` : ''].filter(Boolean).join(' · ') || '—';
    const fig = (big) => `<div style="display:flex;flex-direction:column;gap:.3vmin;flex:none"><b class="w-big" style="${fs(big)};white-space:nowrap">${N(n.wind, 'km/h')}</b><span class="w-muted" style="${fs(2)};white-space:nowrap">${sub}</span></div>`;
    if (gh === 1) return { html: fitLine(c, [txt('Wind', 2.2, ';color:var(--label-2);font-weight:600'), [`<b class="w-big" style="${fs(3.2)}">${N(n.wind, 'km/h')}</b>`, textW(num(n.wind) ? String(Math.round(n.wind)) : '—', 3.2) + (num(n.wind) ? textW('km/h', 2) + 0.4 : 0)], txt(sub, 2, ';color:var(--label-2)')]), charts: c.charts };
    const title = '<span class="w-title">Wind</span>';
    if (gh <= 2 && gw <= 3) return { html: `${title}${fig(4)}`, charts: c.charts };
    const chart = list.filter((x) => num(x.wind)).length < 2 ? '' : c.chart((cw, ch, id) => {
      const fsz = 2 * u, arrowH = ch > 14 * u ? 4 * u : 0, labH = fsz * 1.5, top = arrowH + fsz * 0.4, bot = ch - labH;
      const max = Math.max(1, ...list.flatMap((x) => [x.wind, x.gust]).filter(num)) * 1.1;
      const X = (i) => 3 * u + i * (cw - 6 * u) / (k - 1), Y = (v) => bot - v / max * (bot - top);
      const S = list.flatMap((x, i) => (num(x.wind) ? [[X(i), Y(x.wind)]] : [])), G = list.flatMap((x, i) => (num(x.gust) ? [[X(i), Y(x.gust)]] : []));
      let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${WIND}" stop-opacity=".5"/><stop offset="1" stop-color="${WIND}" stop-opacity="0"/></linearGradient></defs>
        ${G.length >= 2 ? `<path d="${smooth(G)}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.8" stroke-dasharray="4 5"/>` : ''}
        <path d="${smooth(S)}L${S[S.length - 1][0]},${bot}L${S[0][0]},${bot}Z" fill="url(#${id})"/><path d="${smooth(S)}" fill="none" stroke="${WIND}" stroke-width="2.6"/>`;
      const step = Math.max(1, Math.ceil(7 * u / (X(1) - X(0))));
      if (arrowH) list.forEach((x, i) => { if (i % step || !num(x.dir)) return;
        s += `<g transform="translate(${X(i)} ${arrowH / 2}) rotate(${x.dir + 180})"><path d="M0,${-arrowH * 0.4}L${arrowH * 0.26},${arrowH * 0.3}L0,${arrowH * 0.14}L${-arrowH * 0.26},${arrowH * 0.3}Z" fill="#fff" opacity=".85"/></g>`; });
      return s + hourTicks(m, k, X, ch, u);
    });
    if (gh <= 2) return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;gap:.4vmin">${title}${fig(4.4)}</div>${chart}</div>`, charts: c.charts };
    const tag = gw >= 4 ? 'Wind, gusts dashed' : 'Wind';
    return { html: `${head(c, view, note(tag), textW(tag, 2))}${fig(gw >= 6 ? 6 : 4.6)}<div style="flex:1;display:flex;flex-direction:column;margin-top:1vmin;min-height:0">${chart}</div>`, charts: c.charts };
  },

  // The next 12 or 24 hours as a solid line against the same clock hours yesterday, dashed, the gap filled.
  // The sentence compares now with the same hour yesterday; within 1° it is the same.
  yesterday(m, box, view) {
    const c = setup(box, 'yesterday', view), { gw, gh, w, u } = c, n = m.now, k = Math.min(gw >= 6 ? 24 : 12, m.hours.length);
    const y0 = m.yesterday[0], diff = num(n.t) && num(y0) ? Math.round(n.t - y0) : null;
    const word = diff === null ? '' : diff < 0 ? 'colder' : 'warmer';
    const says = diff === null ? ['—'] : Math.abs(diff) <= 1 ? ['Same as yesterday', 'As yesterday'] : [`${Math.abs(diff)}° ${word} than yesterday`, `${Math.abs(diff)}° ${word}`];
    if (gh === 1) { // the sentence wins over the temperature when both do not fit
      const beside = fitText(says, w / u - textW(T(n.t), 3.2) - 1.6, 2.2), both = textW(beside, 2.2) + textW(T(n.t), 3.2) + 1.6 <= w / u;
      return { html: fitLine(c, both ? [tempItem(n.t), txt(beside, 2.2, ';font-weight:600')] : [txt(fitText(says, w / u, 2.2), 2.2, ';font-weight:600')]), charts: c.charts };
    }
    if (gh <= 2 && gw <= 3) return { html: `<b class="w-big" style="${fs(5)}">${T(n.t)}</b><span style="font-weight:600;margin-top:.6vmin;white-space:nowrap">${fitText(says, w / u, 2.2)}</span>`, charts: c.charts };
    const pairs = [];
    for (let i = 0; i < k; i++) if (num(m.hours[i].t) && num(m.yesterday[i])) pairs.push([i, m.hours[i].t, m.yesterday[i]]);
    const chart = pairs.length < 2 ? '' : c.chart((cw, ch, id) => {
      const fsz = 2 * u, labH = fsz * 1.5, ends = gw >= 4 && ch > 12 * u, top = fsz * (ends ? 1.8 : 0.6), bot = ch - labH - fsz * (ends ? 1.6 : 0.6);
      const lo = Math.min(...pairs.flatMap(([, a, b]) => [a, b])) - 1, hi = Math.max(...pairs.flatMap(([, a, b]) => [a, b])) + 1;
      const X = (i) => 3 * u + i * (cw - 6 * u) / (k - 1), Y = (t) => top + (1 - (t - lo) / (hi - lo)) * (bot - top);
      const A = pairs.map(([i, t]) => [X(i), Y(t)]), B = pairs.map(([i, , t]) => [X(i), Y(t)]);
      let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BLUE}" stop-opacity=".3"/><stop offset="1" stop-color="${BLUE}" stop-opacity=".05"/></linearGradient></defs>
        <path d="${smooth(B)}L${smooth([...A].reverse()).slice(1)}Z" fill="url(#${id})"/>
        <path d="${smooth(B)}" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="2" stroke-dasharray="4 5"/><path d="${smooth(A)}" fill="none" stroke="#fff" stroke-width="2.6"/>
        <circle cx="${A[0][0]}" cy="${A[0][1]}" r="4" fill="#fff"/>`;
      if (ends) { // the line that ends higher gets the label above both curves, the other one the label below both
        const x1 = A[A.length - 1][0], ys = (lw) => [...A, ...B].filter(([x]) => x >= x1 - lw * u - fsz).map(([, y]) => y);
        const todayUp = A[A.length - 1][1] <= B[B.length - 1][1], [up, down] = todayUp ? ['Today', 'Yesterday'] : ['Yesterday', 'Today'];
        const yUp = Math.min(...ys(textW(up, 2))) - fsz * 0.6, yDown = Math.max(...ys(textW(down, 2))) + fsz * 1.3;
        const lab = (t, y) => `<text x="${x1}" y="${y}" fill="${t === 'Today' ? '#fff' : 'rgba(235,235,245,.6)'}" font-size="${fsz}" font-weight="600" text-anchor="end">${t}</text>`;
        s += lab(up, yUp) + lab(down, yDown);
      }
      return s + hourTicks(m, k, X, ch, u);
    });
    if (gh <= 2) return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;gap:.4vmin;flex:none"><b class="w-big" style="${fs(4.6)}">${T(n.t)}</b><span class="w-muted" style="${fs(2)};font-weight:600;white-space:nowrap">${fitText(says, w / u * 0.45, 2)}</span></div>${chart}</div>`, charts: c.charts };
    const say = fitText(says, w / u, 2), size = clamp(w / u / textW(say, 1), 2, gw >= 6 ? 3.6 : 2.6);
    const tag = gw >= 4 ? 'dashed: yesterday' : '';
    return { html: `${head(c, view, tag ? note(tag) : '', tag ? textW(tag, 2) : 0)}<span style="${fs(size)};font-weight:600;margin-bottom:1vmin;white-space:nowrap">${say}</span>${chart}`, charts: c.charts };
  },

  // The European AQI now and in words, then its next 12 or 24 hours over the coloured bands; the pollutants when
  // roomy. A small cell shows the figures and the worst hour.
  air(m, box, view) {
    const c = setup(box, 'air', view), { gw, gh, w, u } = c, a = m.air;
    if (!a) return { html: gh === 1 ? fitLine(c, [txt(fitText(['Air quality unavailable', 'No air data'], w / u, 2.2), 2.2, ';color:var(--label-2)')])
      : `${gh >= 3 ? head(c, view) : ''}<div class="w-muted" style="margin:auto 0">Air quality unavailable</div>`, charts: c.charts };
    const aqi = num(a.aqi) ? Math.round(a.aqi) : null, band = aqi === null ? null : airBand(aqi), word = band ? band[3] : '';
    const list = (a.hours || []).slice(0, gw >= 6 ? 24 : 12), k = list.length, known = list.filter(num);
    const top = known.length ? list.indexOf(Math.max(...known)) : -1;
    const worsts = top < 0 ? [''] : [`Worst at ${hourAt(m, top)}:00 · ${Math.round(list[top])}`, `Worst ${hourAt(m, top)}:00`];
    const fig = aqi === null ? '—' : String(aqi);
    const big = (f) => `<div class="mk-row" style="gap:1.4vmin;align-items:baseline;white-space:nowrap"><b class="w-big" style="${fs(f)}">${fig}</b>${word ? `<span style="font-weight:600;color:${band[2]}">${word}</span>` : ''}</div>`;
    const bigFit = (f) => clamp((w / u - (word ? textW(word, 2.2) + 1.4 : 0)) / textW(fig, 1), 2, f);
    if (gh === 1) return { html: fitLine(c, [txt('AQI', 2, ';color:var(--label-2);font-weight:600'), [`<b class="w-big" style="${fs(3.2)}">${fig}</b>`, textW(fig, 3.2)], ...(word ? [txt(word, 2.2, `;font-weight:600;color:${band[2]}`)] : []), ...(worsts[0] ? [txt(worsts[0], 2, ';color:var(--label-2)')] : [])]), charts: c.charts };
    const title = '<span class="w-title">Air quality</span>';
    if (gh <= 2 && gw <= 3) { const ws = fitText(worsts, w / u, 2);
      return { html: `${title}${big(bigFit(5))}${ws && textW(ws, 2) <= w / u ? `<span class="w-tertiary" style="${fs(2)};white-space:nowrap">${ws}</span>` : ''}`, charts: c.charts }; }
    const chart = known.length < 2 ? '' : c.chart((cw, ch) => {
      const fsz = 2 * u, labH = fsz * 1.5, y0 = 2, bot = ch - labH, max = Math.max(80, Math.max(...known) * 1.1);
      const X = (i) => 3 * u + i * (cw - 6 * u) / (k - 1), Y = (v) => bot - v / max * (bot - y0);
      let s = AIR_BANDS.filter(([lo]) => lo < max).map(([lo, hi, col]) => `<rect x="0" y="${Y(Math.min(hi, max))}" width="${cw}" height="${Y(lo) - Y(Math.min(hi, max))}" fill="${col}" opacity=".1"/>`).join('');
      const P = list.flatMap((v, i) => (num(v) ? [[X(i), Y(v)]] : []));
      s += `<path d="${smooth(P)}" fill="none" stroke="#fff" stroke-width="2.6"/>` + list.map((v, i) => (i % 3 || !num(v) ? '' : `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="${airBand(v)[2]}"/>`)).join('');
      return s + hourTicks(m, k, X, ch, u);
    });
    if (gh <= 2) return { html: `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;gap:.4vmin;flex:none">${title}${big(4.6)}</div>${chart}</div>`, charts: c.charts };
    const pol = [['PM2.5', a.pm2_5], ['PM10', a.pm10], ['NO₂', a.no2], ['O₃', a.o3]].map(([key, v]) => [key, num(v) ? Math.round(v) : '—']);
    const unit = pol.reduce((sum, [key, v]) => sum + textW(`${key} ${v} µg/m³`, 2) + 3.4, -1) <= w / u; // every chip's unit, or none
    const chips = gw >= 6 && gh >= 4 ? `<div class="mk-row" style="gap:1vmin;margin-top:1vmin;white-space:nowrap">${pol.map(([key, v]) => `<span style="background:var(--fill);border-radius:1.4vmin;padding:.5vmin 1.2vmin;${fs(2)}"><span class="w-muted" style="font-weight:600">${key}</span> <b style="font-weight:600">${v}</b>${unit ? ' <span class="w-tertiary">µg/m³</span>' : ''}</span>`).join('')}</div>` : '';
    return { html: `${head(c, view, note('Air quality'), textW('Air quality', 2))}${big(bigFit(gw >= 6 ? 6 : 4.6))}${chips}<div style="flex:1;display:flex;flex-direction:column;margin-top:1vmin;min-height:0">${chart}</div>`, charts: c.charts };
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

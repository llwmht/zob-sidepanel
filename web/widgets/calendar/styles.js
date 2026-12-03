// The Calendar styles, after the approved mockup (week-layout.html). Each takes the merged model (model.js merge),
// the body box {w, h, u} (px, u = 1vmin) and the view {now}, and returns {html}. Sizes are in vmin; the heights
// below are what the CSS (.cal-* in widgets.css) gives, so a day shows the events that fit and then "+N more".
import { esc, cells, textW } from '../draw.js';
import { DAY, startOfDay, addDays, mondayOf, dayEvents, lanes, fmtTime, untilLabel } from './model.js';

const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FS_E = 2.4; // event titles
const BLK_H = 2.4; // a grid block's min-height (.cal-blk)
const DAY_H = 3.6, MORE_H = 3, FOOT_H = 3.2, LEGEND_H = 3.2, AD_ROWS = 2, HEAD_H = 3.8, ROW_H = 4.4, ALLDAY_H = 4.5, GAP = 0.8;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pc = (v) => +v.toFixed(2);
const fs = (v) => `font-size:${pc(v)}vmin`;
const short = (ms) => { const d = new Date(ms); return `${DAY3[d.getDay()]} ${d.getDate()}`; };
const long = (ms) => { const d = new Date(ms); return `${DAYS[d.getDay()]} ${d.getDate()}`; };
const hours = (ms) => { const d = new Date(ms); return d.getHours() + d.getMinutes() / 60; };
// The calendar colour on the left and at 18 % behind (8-digit hex: the K1's Chrome 101 has no color-mix()).
const tint = (e) => `border-color:${e.color || '#ffffff'};background:${e.color || '#ffffff'}2e`;
const state = (e, now) => (e.end <= now ? ' cal-past' : !e.allDay && e.start <= now ? ' cal-on' : '');
const lines = (s, size, wv) => (textW(s, size) > wv ? 2 : 1);
// "+N more", or "+N" alone when that would not fit on one line of wv vmin.
const more = (n, wv) => `<div class="cal-more w-muted">+${n}${wv && textW(`+${n} more`, 2) > wv ? '' : ' more'}</div>`;
// A word wider than the line would be cut at the edge with no ellipsis: such a title goes on one line instead. Only
// breaking spaces part words: a no-break space joins them as the browser does.
const wordCut = (s, size, wv) => String(s).split(/[ \t\r\n]+/).some((w) => textW(w, size) > wv);
const days = (n) => (n > 1 ? `${n} days` : 'All day');

// An event's time on day `d`: its start, "until 01:00" when it began the day before, "All day".
function timeOn(e, d) {
  if (e.allDay || (e.start < d && e.end > addDays(d, 1))) return 'All day';
  return e.start < d ? `until ${fmtTime(e.end)}` : fmtTime(e.start);
}

// A stacked chip: the time (and place) on top, the title under it on up to 2 lines, or on one (`one`) with an
// ellipsis. wv: the chip's width.
const oneOf = (e, wv, one) => one || wordCut(e.title, FS_E, wv - 1.7);
const chipH = (e, wv, one) => 4.1 + (oneOf(e, wv, one) ? 1 : lines(e.title, FS_E, wv - 1.7)) * FS_E * 1.2;
function chip(e, d, now, one) {
  const meta = timeOn(e, d) + (e.location ? ' · ' + e.location : '');
  return `<div class="cal-ev${state(e, now)}" style="${tint(e)}"><span class="cal-t">${esc(meta)}</span><span class="cal-n${one ? ' cal-one' : ''}">${esc(e.title)}</span></div>`;
}

// As many chips as fit in hv vmin, then "+N more". Titles go on one line when a two-line chip and the "+N more"
// line would not fit. The first chip shows whenever it fits alone, so every day counts room the same way; when the
// "+N more" line then has no room, `rest` is the count for the caller to show elsewhere (the day's header).
function stack(evs, d, now, wv, hv) {
  const one = hv < 4.1 + 2 * FS_E * 1.2 + MORE_H;
  let used = 0, out = '', i = 0;
  for (; i < evs.length; i++) {
    const h = chipH(evs[i], wv, one);
    if (used + h + (i < evs.length - 1 ? MORE_H : 0) > hv && !(i === 0 && h <= hv)) break;
    used += h;
    out += chip(evs[i], d, now, oneOf(evs[i], wv, one));
  }
  const rest = evs.length - i;
  return rest && used + MORE_H <= hv ? { html: out + more(rest, wv), rest: 0 } : { html: out, rest };
}
// A day's header and its chips; a "+N" that found no room under the chips goes in the header.
function dayStack(d, evs, now, wv, hv, cls) {
  const s = stack(evs, d, now, wv, hv);
  return `<div class="cal-day${cls}">${short(d)}${s.rest ? ` <span class="w-muted">+${s.rest}</span>` : ''}</div>${s.html}`;
}

// Notes (a feed failing, events that may be missing) and the data's age, on one line under the style.
function foot(m) {
  const parts = m.notes.slice();
  if (m.ageMin) parts.push(`Updated ${m.ageMin < 120 ? m.ageMin + ' min' : Math.floor(m.ageMin / 60) + ' h'} ago`);
  return parts.length ? `<div class="cal-notes w-muted">${esc(parts.join(' · '))}</div>` : '';
}

// Every style: the first load and an error with nothing to show in the middle; inner(c) draws the rest.
// c: grid cells gw/gh, and W/H the room in vmin above the legend and the notes. cals ([{name, color}], Today and
// Agenda only): a one-line legend from 8x4 when there are 2 calendars or more.
function frame(m, box, inner, cals) {
  const f = foot(m), g = cells(box);
  if (!m.events.length && (m.loading || m.error)) return { html: `<div class="cal-msg w-muted">${esc(m.loading ? 'Loading calendars…' : m.error)}</div>${f}` };
  const lg = cals && cals.length > 1 && g.gw >= 8 && g.gh >= 4
    ? `<div class="cal-legend w-muted">${cals.map((k) => `<span><span class="cal-dot" style="background:${k.color || '#ffffff'}"></span>${esc(k.name)}</span>`).join('')}</div>` : '';
  const c = { ...g, W: box.w / box.u, H: Math.max(0, box.h / box.u - (f ? FOOT_H : 0) - (lg ? LEGEND_H : 0)) };
  return { html: `<div class="cal-main">${inner(c)}</div>${lg}${f}` };
}

// The week from Monday; from today, 4 days, below 6 cells wide.
const shownDays = (now, gw) => (gw >= 6 ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(now), i)) : Array.from({ length: 4 }, (_, i) => addDays(startOfDay(now), i)));

// Today: the current or next event large with its countdown, today's others under it; beside it (6 cells wide and
// more) the next 6 days.
function today(m, box, view) {
  return frame(m, box, (c) => {
    const now = view.now, d0 = startOfDay(now), split = c.gw >= 6;
    const lw = split ? (c.W - 2.4) * 0.4 : c.W;
    const evs = dayEvents(m.events, d0), big = evs.find((e) => !e.allDay && e.end > now);
    const bigFs = clamp(c.H / 9, 3.4, 6);
    let left = '', used = DAY_H;
    if (big) {
      const line = `${timeOn(big, d0)} ${big.title}`, sub = [untilLabel(big.start, big.end, now), big.location].filter(Boolean).join(' · ');
      left += `<div class="cal-bigw${state(big, now)}" style="border-color:${big.color || '#ffffff'}"><div class="cal-big" style="${fs(bigFs)}">${esc(line)}</div>${sub ? `<div class="cal-sub">${esc(sub)}</div>` : ''}</div>`;
      used += lines(line, bigFs, lw - 1.8) * bigFs * 1.15 + (sub ? 3.4 : 0) + 1.2;
    } else {
      left += `<div class="cal-big w-muted" style="${fs(bigFs)};margin-bottom:1.2vmin">${evs.length ? 'Nothing else today' : 'Nothing today'}</div>`;
      used += bigFs * 1.15 + 1.2;
    }
    // Finished events give way first when today's list is too long.
    let rest = evs.filter((e) => e !== big);
    const hv = c.H - used, total = (l) => l.reduce((s, e) => s + chipH(e, lw), 0);
    while (rest.length && rest[0].end <= now && total(rest) > hv) rest = rest.slice(1);
    const st = stack(rest, d0, now, lw, hv);
    // A "+N" with no room under the list goes in the header, as in dayStack.
    left = `<div class="cal-left"><div class="w-title cal-head">Today · ${short(now)}${st.rest ? ` <span class="w-muted">+${st.rest}</span>` : ''}</div>${left}${st.html}</div>`;
    if (!split) return left;
    const cw = ((c.W - 2.4) * 0.6 - 2 * GAP) / 3, ch = (c.H - GAP) / 2 - DAY_H;
    let six = '';
    for (let i = 1; i <= 6; i++) {
      const d = addDays(d0, i);
      six += `<div class="cal-cell">${dayStack(d, dayEvents(m.events, d), now, cw, ch, '')}</div>`;
    }
    return `<div class="cal-split">${left}<div class="cal-six">${six}</div></div>`;
  }, view.cals);
}

// Columns: Monday to Sunday, one column a day with its events stacked, today's highlighted.
function columns(m, box, view) {
  return frame(m, box, (c) => {
    const now = view.now, d0 = startOfDay(now), ds = shownDays(now, c.gw), cw = (c.W - (ds.length - 1) * GAP) / ds.length - 0.8;
    const cols = ds.map((d) => `<div class="cal-cell${d === d0 ? ' cal-hl' : ''}">${dayStack(d, dayEvents(m.events, d), now, cw, c.H - DAY_H - 0.8, d === d0 ? ' cal-today' : '')}</div>`);
    return `<div class="cal-week" style="grid-template-columns:repeat(${ds.length},minmax(0,1fr))">${cols.join('')}</div>`;
  });
}

// Lays out items {h, html, head?, ev?} top to bottom in ncol columns of H vmin; a day header never ends a column,
// and what does not fit ends with "+N more".
function pack(items, ncol, H) {
  const cols = [[]];
  let used = 0, i = 0;
  for (; i < items.length; i++) {
    const it = items[i], need = it.h + (it.head && items[i + 1] ? items[i + 1].h : 0);
    if (used + need > H) {
      if (cols.length === ncol || need > H) break;
      cols.push([]);
      used = 0;
    }
    cols[cols.length - 1].push(it);
    used += it.h;
  }
  let rest = items.slice(i).filter((x) => x.ev).length;
  const last = cols[cols.length - 1];
  if (rest) {
    while (last.length && (used + MORE_H > H || last[last.length - 1].head)) {
      const x = last.pop();
      used -= x.h;
      if (x.ev) rest++;
    }
    last.push({ html: more(rest) });
  }
  return `<div class="cal-agenda" style="grid-template-columns:repeat(${ncol},minmax(0,1fr))">${cols.map((l) => `<div>${l.map((x) => x.html).join('')}</div>`).join('')}</div>`;
}

// Agenda: the next 7 days as a list, empty days skipped, an event over several days once; two columns from 8 wide.
function agenda(m, box, view) {
  return frame(m, box, (c) => {
    const now = view.now, d0 = startOfDay(now), seen = new Set(), items = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(d0, i), evs = dayEvents(m.events, d).filter((e) => !seen.has(e));
      if (!evs.length) continue;
      items.push({ h: HEAD_H, head: true, html: `<div class="cal-dh${i ? '' : ' cal-today'}">${long(d)}${i ? '' : ' · Today'}</div>` });
      for (const e of evs) {
        if (e.allDay) seen.add(e); // an event over several days once; a timed one past midnight on both days
        // A timed event over a day: "18:00 →" on its first day, then timeOn's "All day" and "until 18:00".
        const when = e.allDay ? days(Math.round((e.end - e.start) / DAY)) : e.start < d ? timeOn(e, d)
          : e.end >= addDays(e.start, 1) ? `${fmtTime(e.start)} →` : `${fmtTime(e.start)}–${fmtTime(e.end)}`;
        items.push({ h: ROW_H, ev: true, html: `<div class="cal-ev cal-row${state(e, now)}" style="${tint(e)}"><b>${when}</b> ${esc(e.title)}${e.location ? ` <span class="w-muted">${esc(e.location)}</span>` : ''}</div>` });
      }
    }
    if (!items.length) return '<div class="cal-msg w-muted">Nothing in the next 7 days</div>';
    return pack(items, c.gw >= 8 ? 2 : 1, c.H);
  }, view.cals);
}

// Grid: the week as a time grid, all-day events in a row on top, the hours fitted to the events (at least 08-20),
// a red line for now, overlapping events side by side. Below 8 wide the hours lose their minutes.
function grid(m, box, view) {
  return frame(m, box, (c) => {
    const now = view.now, d0 = startOfDay(now), ds = shownDays(now, c.gw), n = ds.length, wide = c.gw >= 8;
    // Timed events cut to each day; hours as numbers, 24 for the next midnight.
    const segs = ds.map((d) => dayEvents(m.events, d).filter((e) => !e.allDay).map((e) => ({
      e, own: e.start >= d, s: e.start <= d ? 0 : hours(e.start), t: e.end >= addDays(d, 1) ? 24 : hours(e.end),
    })));
    // A part that runs from or to midnight (the event goes on the day before or after) does not stretch the hours:
    // only its own start or end counts, and the rest is clipped at the edge.
    let lo = 8, hi = 20;
    for (const l of segs) for (const x of l) {
      if (x.own) lo = Math.min(lo, Math.floor(x.s));
      if (x.t < 24) hi = Math.max(hi, Math.ceil(x.t));
      else if (x.own) hi = Math.max(hi, Math.floor(x.s) + 1);
    }
    // All-day events in the first row where their days are free; past AD_ROWS rows, the last one says "+N more".
    const idx = (ms) => Math.round((startOfDay(ms) - ds[0]) / DAY), rows = [];
    const placed = m.events.filter((e) => e.allDay && e.end > ds[0] && e.start < addDays(ds[n - 1], 1)).map((e) => {
      const a = Math.max(0, idx(e.start)), b = Math.max(a + 1, Math.min(n, idx(e.end)));
      let r = rows.findIndex((row) => row.every(([x, z]) => b <= x || a >= z));
      if (r < 0) { r = rows.length; rows.push([]); }
      rows[r].push([a, b]);
      return { e, a, b, r };
    });
    const cut = rows.length > AD_ROWS ? placed.filter((p) => p.r >= AD_ROWS - 1).length : 0;
    const adRows = Math.min(rows.length, AD_ROWS);
    const rowH = (c.H - DAY_H - adRows * ALLDAY_H - 2.4) / (hi - lo), step = rowH >= 3 ? 1 : rowH >= 1.5 ? 2 : 4;
    const y = (h) => pc((clamp(h, lo, hi) - lo) / (hi - lo) * 100);
    const tpl = `grid-template-columns:${wide ? 6.4 : 3.4}vmin repeat(${n},minmax(0,1fr))`;
    const head = '<div></div>' + ds.map((d) => `<div class="cal-day${d === d0 ? ' cal-today' : ''}">${short(d)}</div>`).join('');
    const ad = placed.filter((p) => !cut || p.r < AD_ROWS - 1).map(({ e, a, b, r }) => `<div class="cal-ev${state(e, now)}" style="grid-row:${r + 1};grid-column:${a + 2}/${b + 2};${tint(e)}"><span class="cal-n cal-one">${esc(e.title)}</span></div>`).join('')
      + (cut ? `<div class="cal-more w-muted" style="grid-row:${AD_ROWS};grid-column:2/-1">+${cut} more</div>` : '');
    let labels = '';
    for (let h = Math.ceil(lo / step) * step; h <= hi; h += step) labels += `<span style="top:${y(h)}%">${String(h % 24).padStart(2, '0')}${wide ? ':00' : ''}</span>`;
    // A block's text width is its day column's over its lanes, less the border and padding (1.5vmin). Lanes go by the
    // drawn extent: a short block keeps its BLK_H min-height, so it reaches past its end.
    const colW = (c.W - (wide ? 6.4 : 3.4) - n * 0.6) / n, minH = Math.max(0.25, BLK_H / rowH);
    const cols = ds.map((d, i) => {
      let s = '';
      for (const { e, col, cols: k } of lanes(segs[i].map((x) => ({ ...x, start: clamp(x.s, lo, hi), end: Math.max(clamp(x.t, lo, hi), clamp(x.s, lo, hi) + minH) })))) {
        // Lines of 2.3vmin in the block (min-height 2.4, padding 0.4): the time only above a title line, the title
        // clamped to the lines left, one line with an ellipsis when that is all there is.
        const room = Math.max(BLK_H, (y(e.t) - y(e.s)) / 100 * (hi - lo) * rowH) - 0.4, time = wide && room >= 4.6;
        const nl = wordCut(e.e.title, 2, colW / k - 1.5) ? 1 : Math.max(1, Math.floor((room - (time ? 2.3 : 0)) / 2.3));
        s += `<div class="cal-blk${state(e.e, now)}" style="top:${y(e.s)}%;height:${pc(y(e.t) - y(e.s))}%;left:${pc(col / k * 100)}%;width:${pc(100 / k)}%;${tint(e.e)}">${time ? `<span class="cal-t">${timeOn(e.e, d)}</span>` : ''}<span class="cal-bt${nl === 1 ? ' cal-one' : ''}"${nl > 1 ? ` style="-webkit-line-clamp:${nl}"` : ''}>${esc(e.e.title)}</span></div>`;
      }
      if (d === d0 && hours(now) >= lo && hours(now) <= hi) s += `<div class="cal-now" style="top:${y(hours(now))}%"></div>`;
      return `<div class="cal-col${d === d0 ? ' cal-today' : ''}" style="background-size:100% ${pc(100 / (hi - lo))}%">${s}</div>`;
    });
    return `<div class="cal-grid" style="${tpl}">${head}</div>${adRows ? `<div class="cal-grid cal-allday" style="${tpl}">${ad}</div>` : ''}<div class="cal-grid cal-gbody" style="${tpl}"><div class="cal-hours">${labels}</div>${cols.join('')}</div>`;
  });
}

export const STYLE_NAMES = ['today', 'columns', 'agenda', 'grid'];
export const STYLES = { today, columns, agenda, grid };

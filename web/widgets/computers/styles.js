// The Computers styles, ported from protos/liquid-glass/computers.html. Each one takes the app's `pc.list` (an older
// app sends only {id, name, online, selected}; cpu, ram, playing, seenAt and error are optional), the body box
// {w, h, u} (px, u = 1vmin) and the view {now, idPrefix}, and returns {html, charts} as the other styled widgets.
// Every PC drawn carries data-pc="<id>"; the ones that do not fit are counted in a "+N". Text is sized with textW.
import { textW, esc } from '../draw.js';

const MIN = 60000;
const GREEN = '#30d158', ORANGE = '#ff9f0a', OFF = 'rgba(235,235,245,.32)', TRACK = 'rgba(255,255,255,.14)', SEL = 'rgba(255,255,255,.1)';
const L1 = 'var(--label)', L2 = 'var(--label-2)', L3 = 'var(--label-3)';
const vm = (v) => `${v.toFixed(2)}vmin`, fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const out = (html) => ({ html, charts: [] });
const nowOf = (view) => (view && +view.now) || Date.now();
const sel = (list) => list.find((p) => p.selected) || list[0];
const tap = (pc) => `data-pc="${esc(pc.id)}"`;

// "n min ago", "n h ago", "n d ago", rounded down, at least 1 min.
const ago = (m) => (m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`);
export function words(pc, now) {
  if (pc.error) return String(pc.error);
  if (!pc.online) return Number.isFinite(pc.seenAt) ? `Offline · ${ago(Math.max(1, Math.floor((now - pc.seenAt) / MIN)))}` : 'Offline';
  return pc.selected ? 'Connected' : 'Online';
}
export const shortWords = (pc, now) => (!pc.error && !pc.online ? 'Offline' : words(pc, now));
const tint = (pc) => (pc.error ? ORANGE : pc.online ? GREEN : OFF);
const wordCol = (pc) => (pc.error ? ORANGE : L2);
// Focus and Strip: the state in green while the PC answers.
const liveCol = (pc) => (pc.online && !pc.error ? GREEN : wordCol(pc));
const nameCol = (pc) => (pc.online ? '' : `;color:${L2}`);

// The load parts an online PC sent, as [label, %]; none offline (a stale load never shows) or from an older app.
const loadParts = (pc) => (pc.online ? [['CPU', pc.cpu], ['RAM', pc.ram]].filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.round(v)]) : []);
const loadText = (pc) => loadParts(pc).map(([k, v]) => `${k} ${v}%`).join(' · ');
const loads = (pc) => `<span style="${fs(2)};color:${L2};white-space:nowrap">${loadParts(pc).map(([k, v]) => `${k} <b style="color:${L1};font-weight:600">${v}%</b>`).join(' · ')}</span>`;
// A thin meter with its label and value.
const bar = (k, v) => `<div class="mk-row" style="gap:1vmin"><span style="${fs(2)};color:${L3};width:4.8vmin;flex:none">${k}</span><div style="flex:1;height:.8vmin;border-radius:.4vmin;background:${TRACK};min-width:4vmin"><div style="width:${Math.max(0, Math.min(100, v))}%;height:100%;border-radius:.4vmin;background:rgba(255,255,255,.85)"></div></div><span style="${fs(2)};font-weight:600;width:5.4vmin;text-align:right;flex:none">${v}%</span></div>`;
const NOTE = (s) => `<svg viewBox="0 0 24 24" style="width:${vm(s)};height:${vm(s)};flex:none"><path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" fill="currentColor"/><circle cx="17" cy="16" r="3" fill="currentColor"/></svg>`;
// The music an online PC plays: the note, the title, " · " and the artist when there is one.
const playing = (pc, size = 2) => {
  const p = pc.online && pc.playing;
  if (!p || !p.title) return '';
  return `<div class="mk-row" style="gap:.8vmin;${fs(size)};color:${L2}">${NOTE(size)}<span class="mk-ell"><span style="color:${L1};font-weight:500">${esc(p.title)}</span>${p.artist ? ` · ${esc(p.artist)}` : ''}</span></div>`;
};
const more = (n, size = 2) => (n > 0 ? `<span style="${fs(size)};color:${L3};font-weight:600;white-space:nowrap;flex:none">+${n}</span>` : '');
const dot = (pc, s = 1.4) => `<i style="flex:none;display:inline-block;width:${vm(s)};height:${vm(s)};border-radius:50%;background:${tint(pc)}"></i>`;
// A monitor; its screen lit green when the PC answers, orange on an error, dark when offline; a tick when selected.
function monitor(pc, s) {
  const c = tint(pc), lit = pc.online || pc.error;
  return `<svg viewBox="0 0 24 20" style="width:${vm(s)};height:${vm(s * 20 / 24)};flex:none;overflow:visible"><rect x="1" y="1" width="22" height="14" rx="2.2" fill="${lit ? c + '2e' : 'rgba(255,255,255,.05)'}" stroke="${lit ? c : 'rgba(235,235,245,.42)'}" stroke-width="1.3"/><path d="M8 19h8M12 15.6v3.4" stroke="rgba(235,235,245,.6)" stroke-width="1.3" stroke-linecap="round"/>${pc.selected ? '<path d="M8.4 8.2l2.4 2.4 4.8-4.8" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' : ''}</svg>`;
}

// One-line rows: takes [key, width, shortWidth?] in order while they fit in W; a key kept short is 'short'.
function keep(W, items) {
  const k = {};
  let left = W;
  for (const [key, w, sw] of items) { if (w <= left) { k[key] = true; left -= w; } else if (sw && sw <= left) { k[key] = 'short'; left -= sw; } }
  return k;
}
// The name, the state (short when the long one does not fit), the tail (a count or "+N", tailW wide) and the load on
// one line of W vmin after `lead` vmin, in that order; what does not fit is dropped. `colour`: the state's, if not the usual.
export function oneLine(pc, W, lead, tail, tailW, view, nameSize = 2.4, colour = wordCol(pc)) {
  const now = nowOf(view), nameW = Math.min(textW(pc.name, nameSize), W * 0.5), long = words(pc, now), short = shortWords(pc, now), lt = loadText(pc);
  // 3: the name's gap and the filler's.
  const k = keep(W - lead - nameW - 3, [['words', textW(long, 2.1) + 1.6, textW(short, 2.1) + 1.6], ...(tail ? [['tail', tailW + 1.6]] : []), ...(lt ? [['loads', textW(lt, 2) + 1.6]] : [])]);
  return `<span class="mk-ell" style="${fs(nameSize)};font-weight:600;flex:0 1 auto;min-width:${vm(Math.min(nameW, 7))}${nameCol(pc)}">${esc(pc.name)}</span>${k.words ? `<span style="${fs(2.1)};color:${colour};white-space:nowrap;flex:none">${esc(k.words === 'short' ? short : long)}</span>` : ''}<span class="mk-fill"></span>${k.loads ? loads(pc) : ''}${k.tail ? tail : ''}`;
}

// The largest grid of n boxes in W × H with a gap, boxes at least minW × minH; null when they do not all fit.
export function gridFor(n, W, H, gap, minW, minH) {
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), w = (W - (cols - 1) * gap) / cols, h = (H - (rows - 1) * gap) / rows;
    if (w >= minW && h >= minH && (!best || Math.min(w, h * 1.6) > Math.min(best.w, best.h * 1.6))) best = { cols, rows, w, h };
  }
  return best;
}
const onCount = (list) => list.filter((p) => p.online).length;
const grid = (g, inner) => `<div style="flex:1;display:grid;grid-template-columns:repeat(${g.cols},minmax(0,1fr));grid-template-rows:repeat(${g.rows},minmax(0,1fr));gap:1.4vmin;min-height:0">${inner}</div>`;

// Chips (dot + name) packed into `lines` lines of W vmin, 1vmin apart; the ones that do not fit become "+N".
function chips(list, W, lines, size) {
  const html = [];
  let line = 0, x = 0;
  for (let i = 0; i < list.length; i++) {
    const pc = list[i], left = list.length - i - 1;
    const w = Math.min(textW(pc.name, size) + size * 0.55 + 3.2, W), plus = left ? textW(`+${left}`, size) + 1 : 0;
    if (x > 0 && x + w > W) { line++; x = 0; }
    // The last line keeps room for the "+N" of the ones after it.
    if (line >= lines || (line === lines - 1 && x + w + plus > W)) { html.push(more(list.length - i, size)); break; }
    html.push(`<span class="mk-row" ${tap(pc)} style="gap:.8vmin;padding:.5vmin 1.2vmin;border-radius:99px;max-width:100%;${fs(size)};font-weight:${pc.selected ? 600 : 500}${pc.selected ? ';background:rgba(255,255,255,.16)' : ''}${nameCol(pc)}">${dot(pc, size * 0.55)}<span class="mk-ell">${esc(pc.name)}</span></span>`);
    x += w + 1;
  }
  return html.join('');
}

export const STYLES = {
  // Today's list: a row per PC, dot, name and state; the selected one on a lighter band; its CPU at the right when
  // wide; "+N more" when cut. One cell high: the selected row alone with "+N".
  list(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), total = list.length;
    const rowH = Math.max(5.4, Math.min(8.4, H / total)), fitN = Math.max(1, Math.floor((H + 0.4) / rowH));
    const n = fitN >= total ? total : Math.max(1, fitN - 1), two = rowH >= 7 && H >= 7, rest = total - n;
    if (n === 1 && !two) {
      // The "+N" is kept apart so the state cannot push it out: every PC stays drawn or counted.
      const pc = sel(list), tailW = rest ? textW(`+${rest}`, 2) + 1.4 : 0;
      return out(`<div class="mk-row" ${tap(pc)} style="flex:1;padding:0 1.4vmin;border-radius:1.6vmin;background:${SEL}">${dot(pc)}${oneLine(pc, W - 5.6 - tailW, 0, '', 0, view)}${more(rest)}</div>`);
    }
    const shown = n === 1 ? [sel(list)] : list.slice(0, n);
    const rows = shown.map((pc) => `<div class="mk-row" ${tap(pc)} style="height:${vm(Math.min(rowH, H))};padding:0 1.4vmin;border-radius:1.6vmin;flex:none${pc.selected ? `;background:${SEL}` : ''}">${dot(pc)}<div style="flex:1;min-width:0;display:flex;${two ? 'flex-direction:column' : 'flex-direction:row;align-items:baseline;gap:1.2vmin'}"><span class="mk-ell" style="${fs(2.4)};font-weight:600${nameCol(pc)}">${esc(pc.name)}</span><span class="mk-ell" style="${fs(2)};color:${wordCol(pc)}">${esc(words(pc, now))}</span></div>${W > 44 && loadParts(pc)[0]?.[0] === 'CPU' ? `<span style="${fs(2)};color:${L2};white-space:nowrap">CPU <b style="color:${L1};font-weight:600">${loadParts(pc)[0][1]}%</b></span>` : ''}${n === 1 ? more(rest) : ''}</div>`).join('');
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0">${rows}${rest > 0 && n > 1 ? `<div style="${fs(2)};color:${L3};font-weight:600;padding:0 1.4vmin">+${rest} more</div>` : ''}</div>`);
  },

  // A card per PC: dot and name, state, CPU and RAM meters when tall, the music when taller; the selected one outlined.
  cards(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), g = gridFor(list.length, W, H, 1.4, 15, 6.4);
    if (!g) return STYLES.list(list, box, view);
    const h = g.h, rich = h >= 15 && g.w >= 22;
    const card = (pc) => `<div ${tap(pc)} style="min-width:0;min-height:0;border-radius:2.2vmin;padding:${vm(Math.min(1.8, h * 0.14))} 1.8vmin;background:rgba(255,255,255,${pc.selected ? '.12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)' : '.05)'};display:flex;flex-direction:column;justify-content:center;gap:${h >= 15 ? 0.9 : 0.3}vmin;overflow:hidden"><div class="mk-row" style="gap:1vmin">${dot(pc)}<span class="mk-ell" style="${fs(2.4)};font-weight:600${nameCol(pc)}">${esc(pc.name)}</span></div>${h >= 9 ? `<span class="mk-ell" style="${fs(2)};color:${wordCol(pc)}">${esc(words(pc, now))}</span>` : ''}${rich ? loadParts(pc).map(([k, v]) => bar(k, v)).join('') : ''}${h >= 20 ? playing(pc) : ''}</div>`;
    return out(grid(g, list.map(card).join('')));
  },

  // A monitor per PC, lit when online, a tick on the selected one; the name under it (the state too when tall), or
  // beside it when the tile is flat. Tiles that cannot hold a whole name: Dots says the same in less room.
  tiles(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), g = gridFor(list.length, W, H, 1.4, 9, 4.6);
    if (!g) return STYLES.dots(list, box, view);
    const side = g.h < 10, s = side ? Math.min(g.h * 1.1, 6) : Math.min(g.w * 0.5, (g.h - (g.h >= 16 ? 8 : 4.6)) * 1.2, 16);
    if (g.w < Math.max(...list.map((p) => textW(p.name, 2.2))) + (side ? s + 3.6 : 0)) return STYLES.dots(list, box, view);
    const tile = (pc) => `<div ${tap(pc)} style="min-width:0;min-height:0;border-radius:2vmin${pc.selected ? `;background:${SEL}` : ''};display:flex;${side ? 'flex-direction:row;gap:1.2vmin;padding:0 1.2vmin' : 'flex-direction:column;gap:.8vmin'};align-items:center;justify-content:center;overflow:hidden">${monitor(pc, s)}<div style="min-width:0;max-width:100%;display:flex;flex-direction:column${side ? '' : ';align-items:center;text-align:center'}"><span class="mk-ell" style="${fs(2.2)};font-weight:600;max-width:100%${nameCol(pc)}">${esc(pc.name)}</span>${!side && g.h >= 16 ? `<span class="mk-ell" style="${fs(2)};color:${wordCol(pc)};max-width:100%">${esc(words(pc, now))}</span>` : ''}</div></div>`;
    return out(grid(g, list.map(tile).join('')));
  },

  // How many answer, large and thin, "computers online" under it; the PCs as chips under or beside it.
  status(list, box) {
    const W = box.w / box.u, H = box.h / box.u, n = list.length, on = onCount(list);
    const side = W / H > 2.2, s = Math.max(2, Math.min(side ? H * 0.78 : H * 0.42, W / (side ? 6 : 3.2), 14)), label = !side || H >= 9;
    const caption = `${on === 1 ? 'computer' : 'computers'} online`;
    const count = `<div style="flex:none;display:flex;flex-direction:column${side ? '' : ';align-items:center'}"><b style="${fs(s)};font-weight:300;letter-spacing:-.03em;line-height:1;white-space:nowrap">${on}<small style="font-size:max(2vmin,.45em);color:${L2};font-weight:400"> / ${n}</small></b>${label ? `<span style="${fs(2.2)};color:${L2};font-weight:600;margin-top:.3vmin;white-space:nowrap">${caption}</span>` : ''}</div>`;
    const countW = Math.max(textW(String(on), s) + textW(` / ${n}`, Math.max(2, s * 0.45)), label ? textW(caption, 2.2) : 0);
    const lines = Math.max(1, side ? Math.floor(H / 4.2) : Math.floor((H - s - 4) / 4.2)), cw = side ? W - countW - 3 : W;
    return out(`<div style="flex:1;display:flex;${side ? 'flex-direction:row;gap:3vmin' : 'flex-direction:column;gap:1.4vmin'};align-items:center;justify-content:center;min-height:0">${count}<div style="display:flex;flex-wrap:wrap;gap:.6vmin 1vmin;min-width:0;max-width:${vm(cw)}${side ? '' : ';justify-content:center'}">${chips(list, cw, lines, 2.2)}</div></div>`);
  },

  // A segmented switch of the PCs; when they do not all fit by name, only the selected one is named and the others
  // that still do not fit are a "+N". The selected PC's state, load meters and music under it as room allows.
  switcher(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), p = sel(list), others = list.filter((x) => x !== p);
    // A named segment: dot, name, its padding; a bare one: dot and padding; .4vmin apart, .8vmin of frame.
    const named = (pc) => textW(pc.name, 2.1) + 4.3, bare = 3.9, room = W - 0.8;
    const many = list.reduce((a, pc) => a + Math.min(named(pc), 13) + 0.4, 0) > room;
    let k = others.length;
    if (many) {
      const left = room - Math.min(named(p), 12) - 0.4;
      k = Math.floor(left / bare);
      if (k < others.length) k = Math.max(0, Math.floor((left - textW(`+${others.length}`, 2) - 1.4) / bare));
    }
    const shown = new Set([p, ...others.slice(0, k)]), rest = list.length - shown.size, segH = Math.min(5.4, H);
    const seg = (pc) => {
      const bareSeg = many && pc !== p, on = pc === p;
      return `<div class="mk-row" ${tap(pc)} style="flex:${bareSeg ? 'none' : 1};align-self:stretch;justify-content:center;gap:.8vmin;min-width:0;padding:0 ${bareSeg ? 1.2 : 1}vmin;border-radius:99px${on ? ';background:rgba(255,255,255,.9);color:#000;text-shadow:none' : ''}">${dot(pc, 1.1)}${bareSeg ? '' : `<span class="mk-ell" style="${fs(2.1)};font-weight:600${on ? '' : nameCol(pc)}">${esc(pc.name)}</span>`}</div>`;
    };
    const bar1 = `<div class="mk-row" style="gap:.4vmin;padding:.4vmin;border-radius:99px;background:rgba(255,255,255,.08);height:${vm(segH)};flex:none;min-width:0">${list.filter((pc) => shown.has(pc)).map(seg).join('')}${rest ? `<span style="padding:0 .8vmin;display:flex">${more(rest)}</span>` : ''}</div>`;
    const left = H - segH - 1.4, state = words(p, now), lt = loadText(p);
    if (left < 3.4) return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0">${bar1}</div>`);
    const inline = left < 8 && lt && textW(state, 2.2) + textW(lt, 2) + 4 <= W;
    return out(`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:1.4vmin;min-height:0">${bar1}<div style="display:flex;flex-direction:column;gap:.9vmin;min-height:0;overflow:hidden"><div class="mk-row" style="gap:1.4vmin"><span class="mk-ell" style="${fs(2.2)};color:${p.online ? L1 : wordCol(p)};font-weight:600">${esc(state)}</span><span class="mk-fill"></span>${inline ? loads(p) : ''}</div>${left >= 8 ? loadParts(p).map(([k2, v]) => bar(k2, v)).join('') : ''}${left >= 14 ? playing(p) : ''}</div></div>`);
  },

  // The selected PC large: monitor, name, state in green, CPU and RAM meters (or the one-line load), music; the others
  // as chips at the bottom (a "+N" when there is no room for them). One cell high: one line with "+N".
  focus(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), p = sel(list), others = list.filter((x) => x !== p);
    if (H < 9) {
      // The "+N" is kept apart so the state cannot push it out, as in List.
      const ic = Math.min(H * 1.1, 5), tailW = others.length ? textW(`+${others.length}`, 2) + 1.4 : 0;
      return out(`<div class="mk-row" ${tap(p)} style="flex:1;gap:1.4vmin;min-width:0">${monitor(p, ic)}${oneLine(p, W - tailW, ic + 1.4, '', 0, view, 2.6, liveCol(p))}${more(others.length)}</div>`);
    }
    const chipLine = others.length && H >= 14 ? 4.4 : 0, side = W / H > 1.3, mh = H - chipLine - 1.4;
    const s = side ? Math.min(mh * 1.05, W * 0.3, 22) : Math.min(W * 0.7, (mh - 12) * 1.2, 22);
    // What is left beside (or under) the monitor for the words and meters.
    const iw = side ? W - (s >= 5 ? s + 2.6 : 0) : W, lt = loadText(p);
    const load = side && mh >= 13 && iw >= 20 ? `<div style="display:flex;flex-direction:column;gap:.7vmin;width:100%">${loadParts(p).map(([k, v]) => bar(k, v)).join('')}</div>` : mh >= 10 && lt && textW(lt, 2) + 1 <= iw ? loads(p) : '';
    const info = `<div style="display:flex;flex-direction:column;gap:.8vmin;min-width:0;${side ? 'flex:1' : 'width:100%;align-items:center;text-align:center'}"><span class="mk-ell" style="${fs(Math.min(3.6, W / 9))};font-weight:600;max-width:100%${nameCol(p)}">${esc(p.name)}</span><span class="mk-ell" style="${fs(2.2)};color:${liveCol(p)};font-weight:600;max-width:100%">${esc(words(p, now))}</span>${load}${mh >= 20 && side ? playing(p) : ''}</div>`;
    const bottom = chipLine ? `<div style="display:flex;flex-wrap:wrap;gap:.6vmin 1vmin;flex:none;min-width:0${side ? '' : ';justify-content:center'}">${chips(others, W, 1, 2.1)}</div>` : '';
    return out(`<div style="flex:1;display:flex;flex-direction:column;gap:1.4vmin;min-height:0"><div ${tap(p)} style="flex:1;display:flex;${side ? 'flex-direction:row;gap:2.6vmin' : 'flex-direction:column;gap:1.2vmin'};align-items:center;justify-content:center;min-height:0">${s >= 5 ? monitor(p, s) : ''}${info}${chipLine ? '' : more(others.length)}</div>${bottom}</div>`);
  },

  // Every PC as a dot and its name, wrapping; the selected one on a pill; "+N" when full.
  dots(list, box) {
    const W = box.w / box.u, H = box.h / box.u;
    // Chips grow with the cell, up to 3.4vmin, so a big cell is not a few small words.
    const size = Math.max(2.2, Math.min(3.4, H / 7)), lines = Math.max(1, Math.floor((H + 0.6) / (size * 2)));
    return out(`<div style="flex:1;display:flex;flex-wrap:wrap;align-content:center;gap:${vm(size * 0.4)} 1vmin;min-height:0;min-width:0">${chips(list, W, lines, size)}</div>`);
  },

  // One line: a small monitor, the selected PC, its state and load, "2 of 3 online" (a "+N" when the count does not
  // fit after the name and the short state, kept apart so every PC stays counted), the music when very wide.
  strip(list, box, view) {
    const W = box.w / box.u, H = box.h / box.u, now = nowOf(view), p = sel(list), n = list.length;
    const ic = Math.min(H * 1.1, 4.4), cnt = `${onCount(list)} of ${n} online`, lead = ic + 1.6;
    const fits = W - lead - Math.min(textW(p.name, 2.4), W * 0.5) - 3 - textW(shortWords(p, now), 2.1) - 1.6 >= textW(cnt, 2) + 1.6;
    const tail = fits ? `<span style="${fs(2)};color:${L3};font-weight:600;white-space:nowrap;flex:none">${cnt}</span>` : more(n - 1);
    const tailW = fits ? textW(cnt, 2) + 1.6 : n > 1 ? textW(`+${n - 1}`, 2) + 1.6 : 0;
    const music = W > 80 ? playing(p, 2.1) : '', musicW = music ? Math.min(26, W * 0.3) : 0;
    return out(`<div class="mk-row" ${tap(p)} style="flex:1;gap:1.6vmin;min-width:0">${monitor(p, ic)}${oneLine(p, W - tailW - musicW, lead, '', 0, view, 2.4, liveCol(p))}${music ? `<span style="max-width:30%;min-width:0;flex:none">${music}</span>` : ''}${tail}</div>`);
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

// The Shortcuts styles, ported from protos/liquid-glass/macros.html. Each one takes the state {macros, mic} from
// pc.state, the body box {w, h, u} (px, u = 1vmin) and the view {idPrefix, note, pcName}, and returns {html, charts}
// as the other styled widgets (no charts here). Every tappable key carries data-mac="<id>"; hold keys (isHold) also
// carry data-hold and a .mac-ring child that draws the hold progress from the CSS variable --p (0..1) the widget sets
// on the key. The "Done" / error line is the widget's, not the styles'.
import { esc, cells, textW } from '../draw.js';
import { icon, ICON_NAMES } from '../../shared/icons.js';

// The agent's macro icon names that differ from the icon set's; any other name must be in the set.
const ALIASES = { app: 'pages', web: 'link', keys: 'keyboard', music: 'headphones' };
const GENERIC = 'keyboard';

/** The icon-set name for a macro's icon; unknown names get a keyboard. */
export function macroIcon(name) {
  const n = Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] : name;
  return ICON_NAMES.includes(n) ? n : GENERIC;
}

const kind = (group, colour, words) => ({ group, colour, words });
const POWER = kind('Power', '#ff453a', 'Hold to run');
export const KINDS = {
  program: kind('Apps', '#64d2ff', 'Program'), url: kind('Apps', '#bf5af2', 'Web page'), keys: kind('Apps', '#5e5ce6', 'Keys'),
  micToggle: kind('Audio', '#30d158', 'Mic on'), audioOutput: kind('Audio', '#30d158', 'Audio output'),
  audioSwitch: kind('Audio', '#30d158', 'Switch output'),
  screensOff: kind('System', '#ff9f0a', 'Screens'), lock: kind('System', '#ff9f0a', 'Lock'),
  sleep: POWER, restart: POWER, shutdown: POWER,
};
const UNKNOWN = kind('Apps', '#8e8e93', '');

/** A macro's group, colour and words; the mic macro is red "Muted" when the mic is muted. */
export function kindOf(m, muted = false) {
  const k = m && Object.prototype.hasOwnProperty.call(KINDS, m.kind) ? KINDS[m.kind] : UNKNOWN;
  return m && m.kind === 'micToggle' && muted ? kind(k.group, '#ff453a', 'Muted') : { ...k };
}

/** Whether a macro needs the 1 s hold: its confirm flag or a power kind (a confirm is never weakened). */
export const isHold = (m) => !!(m && (m.confirm || m.kind === 'sleep' || m.kind === 'restart' || m.kind === 'shutdown'));

/**
 * The largest tile grid for n items in W x H vmin (gap between tiles); when tiles would be smaller than `min`, fewer
 * items and a "+N" slot. ratio weighs the tile height (a tile counts as min(width, height * ratio)).
 */
export function fitGrid(n, W, H, gap, min, ratio = 1) {
  if (!(n >= 1)) return { cols: 1, rows: 1, tileW: W, tileH: H, shown: 0, more: 0 };
  for (let k = n; k >= 1; k--) {
    const slots = k < n ? k + 1 : k;
    let best = null;
    for (let c = 1; c <= slots; c++) {
      const r = Math.ceil(slots / c), tw = (W - gap * (c - 1)) / c, th = (H - gap * (r - 1)) / r, s = Math.min(tw, th * ratio);
      if (!best || s > best.s) best = { s, cols: c, rows: r, tileW: tw, tileH: th, shown: k, more: n - k };
    }
    if (best.s >= min || k === 1) {
      const { s, ...b } = best;
      return b;
    }
  }
}

const fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const vm = (v) => `${v.toFixed(2)}vmin`;
const hex = (c, a) => c + Math.round(a * 255).toString(16).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const L2 = 'var(--label-2)', L3 = 'var(--label-3)', RED_LEGEND = '#ff6961';
const TILE = 'position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.8vmin;border-radius:2vmin;background:var(--fill);min-width:0;min-height:0;overflow:hidden';

function setup(state, box, view) {
  const list = (state && Array.isArray(state.macros) ? state.macros : []).filter(Boolean);
  return { ...cells(box), W: box.w / box.u, H: box.h / box.u, list, muted: !!(state && state.mic && state.mic.muted), view: view || {} };
}
const out = (html) => ({ html, charts: [] });
const glyph = (c, m) => icon(m.kind === 'micToggle' && c.muted ? 'mic-off' : macroIcon(m.icon));
const colOf = (c, m) => kindOf(m, c.muted).colour;
const nameOf = (m) => esc(m.name == null ? '' : m.name);
// A tappable key: focusable for Enter/Space, data-hold on hold macros.
const keyAttrs = (m) => `data-mac="${esc(m.id)}"${isHold(m) ? ' data-hold' : ''} role="button" tabindex="0" aria-label="${nameOf(m)}${isHold(m) ? ' (hold to run)' : ''}"`;
// The hold progress around a hold key, from --p on the key (.mac-ring in widgets.css); `track` marks it at rest.
const ring = (m, colour, track = 'rgba(255,255,255,.22)') => (isHold(m) ? `<i class="mac-ring" style="color:${colour};--track:${track}"></i>` : '');
const name = (m, size, more = '') => `<span class="mk-ell" style="${fs(size)};font-weight:600;max-width:92%;text-align:center${more}">${nameOf(m)}</span>`;
const moreTile = (n, s, more = '') => `<div style="${TILE};${fs(s * 0.22)};color:${L2};font-weight:600${more}">+${n}</div>`;
// The text cut with an ellipsis to fit `room` vmin at `size`, or '' when not even one letter fits.
const cut = (s, room, size) => {
  if (textW(s, size) <= room) return s;
  while (s.length > 1 && textW(s + '…', size) > room) s = s.slice(0, -1);
  return textW(s + '…', size) <= room ? s + '…' : '';
};

// How many rows chips of widths ws take in a line W wide (gap between them); Infinity when one is wider than W.
function rowsOf(ws, W, gap) {
  let r = 0, x = 0;
  for (const w of ws) {
    if (w > W) return Infinity;
    if (r && x + gap + w <= W) x += gap + w;
    else { r++; x = w; }
  }
  return r;
}
// How many chips fit in `rows` rows, a "+N" chip (plusW(N) wide) after them when not all do; -1 when not even that.
function flow(ws, W, rows, gap, plusW) {
  for (let k = ws.length; k >= 0; k--) if (rowsOf(k < ws.length ? [...ws.slice(0, k), plusW(ws.length - k)] : ws, W, gap) <= rows) return k;
  return -1;
}
const raw = (m) => (m.name == null ? '' : String(m.name));
const plusW = (n) => 2.6 + textW(`+${n}`, 2.2); // a "+N" chip: 1.3vmin padding each side
const plusChip = (n, h, radius = '1.4vmin') => `<div class="mk-row" style="flex:none;height:${vm(h)};padding:0 1.3vmin;border-radius:${radius};background:rgba(255,255,255,.05);${fs(2.2)};font-weight:600;color:${L2}">+${n}</div>`;
const GROUPS = { Apps: KINDS.program.colour, Audio: KINDS.micToggle.colour, System: KINDS.lock.colour, Power: KINDS.sleep.colour };

const TITLE_H = 4.6; // the title row and its margin, in vmin
// "Shortcuts" on the left, the PC name on the right when it fits.
function title(c) {
  const pc = cut(String(c.view.pcName || ''), c.W - textW('Shortcuts', 2.2) - 2.2 - 4.2, 2.2); // the icon and 3 gaps
  return `<div class="mk-row" style="flex:none;${fs(2.2)};font-weight:600;color:${L2};margin-bottom:1.2vmin;white-space:nowrap">${icon('keyboard')}<span>Shortcuts</span><span class="mk-fill"></span>${pc ? `<span style="color:${L3};font-weight:500">${esc(pc)}</span>` : ''}</div>`;
}

export const STYLES = {
  // Today's look: a glass key per macro, icon over name, sideways when much wider than tall; the muted mic red.
  grid(state, box, view) {
    const c = setup(state, box, view), head = c.gh >= 3 && c.gw >= 3;
    const b = fitGrid(c.list.length, c.W, c.H - (head ? TITLE_H : 0), 1.4, c.gh === 1 ? 4 : 7, 1.15);
    const s = Math.min(b.tileW, b.tileH), side = b.tileW > b.tileH * 2.2;
    const keys = c.list.slice(0, b.shown).map((m) => {
      const off = m.kind === 'micToggle' && c.muted;
      return `<div ${keyAttrs(m)} style="${TILE}${side ? ';flex-direction:row;gap:1.2vmin;justify-content:flex-start;padding:0 1.6vmin' : ''}${off ? `;background:${hex('#ff453a', 0.22)}` : ''}">`
        + `<span style="${fs(Math.min(s * 0.34, 6))};display:flex">${glyph(c, m)}</span>${s >= 7 || side ? name(m, Math.min(s * 0.14, 2.6), side ? ';text-align:left' : '') : ''}${ring(m, '#fff')}</div>`;
    }).join('') + (b.more ? moreTile(b.more, s) : '');
    return out(`${head ? title(c) : ''}<div style="flex:1;display:grid;grid-template-columns:repeat(${b.cols},minmax(0,1fr));grid-auto-rows:1fr;gap:1.4vmin;min-height:0">${keys}</div>`);
  },

  // Stream-deck tiles: square, tinted by kind, a big icon and the name small inside, centred as a block.
  deck(state, box, view) {
    const c = setup(state, box, view), b = fitGrid(c.list.length, c.W, c.H, 1.2, c.gh === 1 ? 4 : 7);
    const s = Math.min(b.tileW, b.tileH), sq = `;width:${vm(s)};height:${vm(s)};border-radius:${vm(s * 0.18)}`;
    const keys = c.list.slice(0, b.shown).map((m) => {
      const col = colOf(c, m);
      return `<div ${keyAttrs(m)} style="${TILE}${sq};background:linear-gradient(155deg,${hex(col, 0.55)},${hex(col, 0.18)});box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 .6vmin 1.6vmin rgba(0,0,0,.35)">`
        + `<span style="${fs(s * 0.38)};display:flex">${glyph(c, m)}</span>${s >= 10 ? name(m, Math.min(s * 0.13, 2.4)) : ''}${ring(m, '#fff')}</div>`;
    }).join('') + (b.more ? moreTile(b.more, s, sq) : '');
    return out(`<div style="flex:1;display:grid;grid-template-columns:repeat(${b.cols},${vm(s)});grid-auto-rows:${vm(s)};gap:1.2vmin;place-content:center;min-height:0">${keys}</div>`);
  },

  // Keyboard keycaps in relief: the name top-left, the icon bottom-right; hold keys and the muted mic red-legended.
  keycaps(state, box, view) {
    const c = setup(state, box, view), b = fitGrid(c.list.length, c.W, c.H - 0.8, 1.2, c.gh === 1 ? 4 : 7, 1.2);
    const s = Math.min(b.tileW, b.tileH), th = b.tileH;
    const p = clamp(Math.min(s * 0.14, (th - 2) / 3.5), 0.2, 1); // the paddings shrink so a 2vmin icon fits a low key
    const legend = th - 3.5 * p - 2.4 >= 2 && b.tileW >= 8; // room for the name over the icon
    const ic = clamp(Math.min(s * 0.3, th - 3.5 * p - (legend ? 2.4 : 0)), 2, 4.4);
    const keys = c.list.slice(0, b.shown).map((m) => {
      const red = isHold(m) || (m.kind === 'micToggle' && c.muted);
      return `<div ${keyAttrs(m)} style="position:relative;border-radius:1.4vmin;background:linear-gradient(#3a3a3e,#232326);box-shadow:0 .7vmin 0 #111114,0 1vmin 1.6vmin rgba(0,0,0,.5);padding:${vm(p / 2)} ${vm(p / 2)} ${vm(p)};min-width:0;min-height:0;display:flex">`
        + `<div style="flex:1;border-radius:1vmin;background:linear-gradient(160deg,#4a4a4f,#2f2f33);display:flex;flex-direction:column;justify-content:space-between;padding:${vm(p)} ${vm(p * 1.2)};min-width:0;min-height:0;overflow:hidden">`
        + `${legend ? name(m, Math.min(s * 0.16, 2.4), `;text-align:left;max-width:100%;color:${red ? RED_LEGEND : '#f2f2f7'}`) : '<span></span>'}`
        + `<span style="align-self:flex-end;${fs(ic)};display:flex;color:${red ? RED_LEGEND : 'rgba(235,235,245,.75)'}">${glyph(c, m)}</span></div>${ring(m, RED_LEGEND)}</div>`;
    }).join('') + (b.more ? moreTile(b.more, s) : '');
    return out(`<div style="flex:1;display:grid;grid-template-columns:repeat(${b.cols},minmax(0,1fr));grid-auto-rows:1fr;gap:1.2vmin;padding-bottom:.8vmin;min-height:0">${keys}</div>`);
  },

  // A row per macro: the icon in a tinted square, the name, its words in small grey, a "›" or "Hold"; 2 or 3 columns
  // when wide; "+N more" when cut.
  list(state, box, view) {
    const c = setup(state, box, view), one = c.gh === 1, rowH = one ? Math.min(c.H, 6.4) : 6.4;
    const cols = clamp(Math.floor(c.W / 30), 1, 3), per = one ? 1 : Math.max(1, Math.floor((c.H + 1) / (rowH + 0.8)));
    const fit = cols * per, n = c.list.length;
    // One slot only: the first macro, and "+N" beside its key (not in it); the hold ring's outline then marks a hold
    // macro instead of "Hold", to leave the name room.
    const shown = n > fit ? c.list.slice(0, Math.max(1, fit - 1)) : c.list, extra = n - shown.length, inline = extra > 0 && fit === 1;
    const words = !one && c.W / cols > 24, colW = (c.W - 3 * (cols - 1)) / cols;
    const moreW = inline ? 1.4 + textW(`+${extra}`, 2.2) : 0;
    const row = (m) => {
      const k = kindOf(m, c.muted), hold = isHold(m), tail = inline ? '' : hold ? 'Hold' : '›';
      const room = colW - 4.4 - 1.4 - (tail ? 1.4 + textW(tail, hold ? 2 : 2.4) : 0) - moreW;
      const nm = cut(m.name == null ? '' : String(m.name), room, 2.3);
      return `<div ${keyAttrs(m)} class="mk-row" style="position:relative;flex:1;height:${vm(rowH)};gap:1.4vmin;border-bottom:1px solid rgba(255,255,255,.07)">`
        + `<span style="flex:none;width:4.4vmin;height:4.4vmin;border-radius:1.2vmin;background:${hex(k.colour, 0.25)};color:${k.colour};display:grid;place-items:center;${fs(2.6)}">${glyph(c, m)}</span>`
        + `<div style="min-width:0;flex:1;line-height:1.15"><div class="mk-ell" style="${fs(2.3)};font-weight:600">${esc(nm)}</div>${words && k.words ? `<div class="mk-ell" style="${fs(2)};color:${L3}">${k.words}</div>` : ''}</div>`
        + `${tail === 'Hold' ? `<span style="${fs(2)};font-weight:600;color:${L3}">Hold</span>` : tail ? `<span style="${fs(2.4)};color:${L3}">›</span>` : ''}`
        + `${ring(m, '#fff', inline ? 'rgba(255,255,255,.22)' : 'transparent')}</div>`;
    };
    const rows = inline ? `<div class="mk-row" style="height:${vm(rowH)};gap:1.4vmin">${row(shown[0])}<span style="flex:none;${fs(2.2)};font-weight:600;color:${L3}">+${extra}</span></div>` : shown.map(row).join('');
    const moreRow = extra && !inline ? `<div class="mk-row" style="height:${vm(rowH)};${fs(2.2)};font-weight:600;color:${L3}">+${extra} more</div>` : '';
    return out(`<div style="flex:1;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-flow:column;grid-template-rows:repeat(${per},auto);column-gap:3vmin;align-content:${one ? 'center' : 'start'};min-height:0">${rows}${moreRow}</div>`);
  },

  // Chips (icon + name) under Apps / Audio / System / Power in their colour, groups side by side when wide; the chips
  // go icon-only, then "+N" per group; with no room for the group names, one row of chips and one "+N".
  sections(state, box, view) {
    const c = setup(state, box, view), CH = 4.2, GAP = 0.8, ICON_W = 4.6, HEAD = 3, SIDE_GAP = 2.4, STACK_GAP = 1.4;
    const groups = Object.keys(GROUPS).map((g) => [g, c.list.filter((m) => kindOf(m).group === g)]).filter(([, l]) => l.length);
    // Each chip's text and width in a column colW wide: the name cut to fit (null when not one letter fits), or none.
    const chipsOf = (l, colW, names) => l.map((m) => {
      const t = names ? cut(raw(m), colW - 6, 2.2) : '';
      return names && !t ? null : { m, t, w: t ? 6 + textW(t, 2.2) : ICON_W };
    });
    // A layout with the group names, or null when it does not fit (more: "+N" allowed, at least one key per group).
    const plan = (side, names, more) => {
      const g = groups.length, colW = side ? (c.W - SIDE_GAP * (g - 1)) / g : c.W;
      const cs = groups.map(([, l]) => chipsOf(l, colW, names));
      if (cs.some((l) => l.includes(null))) return null;
      const need = cs.map((l) => rowsOf(l.map((x) => x.w), colW, GAP)), rows = need.map(() => 1);
      if (side) rows.fill(Math.floor((c.H - HEAD + GAP) / (CH + GAP)));
      else {
        let spare = Math.floor((c.H - g * (HEAD + CH) - (g - 1) * STACK_GAP) / (CH + GAP));
        if (spare < 0) return null;
        while (spare > 0 && rows.some((r, i) => r < need[i])) for (let i = 0; i < g && spare > 0; i++) if (rows[i] < need[i]) { rows[i]++; spare--; }
      }
      const ks = cs.map((l, i) => flow(l.map((x) => x.w), colW, rows[i], GAP, plusW));
      return ks.every((k, i) => (more ? k >= 1 : k === cs[i].length)) ? { side, cs, ks } : null;
    };
    const chip = ({ m, t }) => `<div ${keyAttrs(m)} class="mk-row" style="position:relative;flex:none;height:${vm(CH)};${t ? 'padding:0 1.3vmin;gap:.8vmin' : `width:${vm(ICON_W)};justify-content:center`};border-radius:1.4vmin;background:rgba(255,255,255,.08);${fs(2.2)};font-weight:600;white-space:nowrap">`
      + `<span style="color:${colOf(c, m)};display:flex;${fs(2.6)}">${glyph(c, m)}</span>${t ? `<span>${esc(t)}</span>` : ''}${ring(m, '#fff')}</div>`;
    const chips = (l, k) => l.slice(0, k).map(chip).join('') + (k < l.length ? plusChip(l.length - k, CH) : '');
    const wide = c.W / c.H > 1.6 && groups.length > 1;
    const p = plan(wide, true, false) || plan(wide, false, false) || plan(!wide, true, false) || plan(!wide, false, false) || plan(wide, false, true) || plan(!wide, false, true);
    if (p) {
      const sec = ([g], i) => `<div style="min-width:0;display:flex;flex-direction:column;gap:.6vmin"><div class="mk-ell" style="${fs(2)};line-height:2.4vmin;font-weight:600;color:${GROUPS[g]}">${g}</div>`
        + `<div style="display:flex;flex-wrap:wrap;gap:${vm(GAP)}">${chips(p.cs[i], p.ks[i])}</div></div>`;
      const lay = p.side ? `display:grid;grid-template-columns:repeat(${groups.length},minmax(0,1fr));column-gap:${vm(SIDE_GAP)}` : `display:flex;flex-direction:column;gap:${vm(STACK_GAP)}`;
      return out(`<div style="flex:1;${lay};min-height:0">${groups.map(sec).join('')}</div>`);
    }
    // No room for the group names: the chips in group order, wrapping, and one "+N".
    const all = groups.flatMap(([, l]) => l), rows = Math.max(1, Math.floor((c.H + GAP) / (CH + GAP)));
    let cs = chipsOf(all, c.W, true), k = cs.includes(null) ? -1 : flow(cs.map((x) => x.w), c.W, rows, GAP, plusW);
    if (k < all.length) { cs = chipsOf(all, c.W, false); k = Math.max(1, flow(cs.map((x) => x.w), c.W, rows, GAP, plusW)); }
    return out(`<div style="flex:1;display:flex;flex-wrap:wrap;gap:${vm(GAP)};align-content:${rows === 1 ? 'center' : 'flex-start'};min-height:0">${chips(cs, k)}</div>`);
  },

  // The mic large in a round key, green "Mic on" or red "Muted", the other macros as small keys beside (wide) or under
  // it; only the mic (and "+N") when the keys do not fit; Grid when there is no mic macro.
  mic(state, box, view) {
    const c = setup(state, box, view), at = c.list.findIndex((m) => m.kind === 'micToggle');
    if (at < 0) return STYLES.grid(state, box, view);
    const mic = c.list[at], rest = c.list.filter((_, i) => i !== at), k = kindOf(mic, c.muted);
    const big = (S) => {
      const D = S * 0.7;
      return `<div style="flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1vmin;width:${vm(S)}">`
        + `<div ${keyAttrs(mic)} style="position:relative;width:${vm(D)};height:${vm(D)};border-radius:50%;background:radial-gradient(circle at 50% 35%,${hex(k.colour, 0.55)},${hex(k.colour, 0.15)});box-shadow:0 0 0 .5vmin ${hex(k.colour, 0.5)};display:grid;place-items:center;${fs(D * 0.43)}">${glyph(c, mic)}${ring(mic, '#fff')}</div>`
        + `${S >= 14 ? `<span style="${fs(Math.min(S * 0.1, 3))};line-height:1.3;font-weight:600;color:${k.colour}">${k.words}</span>` : ''}</div>`;
    };
    // The block: the circle (0.7 S) and, from S = 14, a 1vmin gap and the label's line; never taller than S.
    const side = c.W / c.H > 1.25, S = side ? Math.min(c.H, c.W * 0.42) : Math.min(c.W, c.H * 0.55), MIN = c.gh === 1 ? 4 : 5.5;
    const bigH = S * 0.7 + (S >= 14 ? 1 + Math.max(2, Math.min(S * 0.1, 3)) * 1.3 : 0);
    const RW = side ? c.W - S - 2 : c.W, RH = side ? c.H : c.H - bigH - 2;
    const b = rest.length && RW > 0 && RH > 0 ? fitGrid(rest.length, RW, RH, 1, MIN) : null, s = b ? Math.min(b.tileW, b.tileH) : 0;
    if (s < MIN) {
      const more = rest.length ? `<span style="flex:none;${fs(2.2)};font-weight:600;color:${L3}">+${rest.length}</span>` : '';
      return out(`<div class="mk-row" style="flex:1;justify-content:center">${big(Math.min(c.H, c.W - (more ? 1.4 + textW(`+${rest.length}`, 2.2) : 0)))}${more}</div>`);
    }
    const keys = rest.slice(0, b.shown).map((m) => `<div ${keyAttrs(m)} style="${TILE};gap:.4vmin${m.kind === 'micToggle' && c.muted ? `;background:${hex('#ff453a', 0.22)}` : ''}">`
      + `<span style="${fs(Math.min(s * 0.36, 4))};display:flex">${glyph(c, m)}</span>${s >= 8 ? name(m, 2) : ''}${ring(m, '#fff')}</div>`).join('') + (b.more ? moreTile(b.more, s) : '');
    return out(`<div style="flex:1;display:flex;flex-direction:${side ? 'row' : 'column'};align-items:center;gap:2vmin;min-height:0">${big(S)}`
      + `<div style="flex:1;align-self:stretch;display:grid;grid-template-columns:repeat(${b.cols},minmax(0,1fr));grid-auto-rows:1fr;gap:1vmin;min-height:0;min-width:0">${keys}</div></div>`);
  },

  // Round keys tinted by kind in one row (two from 4 high), the names under them only when every one fits its slot,
  // "+N" when the keys would get too small.
  dock(state, box, view) {
    const c = setup(state, box, view), r = c.gh >= 4 ? 2 : 1, n = c.list.length, CG = 1.2, RG = 2;
    if (!n) return out(''); // the widget says "No macros on this computer"
    const rowH = (c.H - RG * (r - 1)) / r, MIN = Math.min(5.6, rowH);
    const slotW = (slots) => { const per = Math.ceil(slots / r); return (c.W - CG * (per - 1)) / per; };
    let k = n;
    while (k > 1 && slotW(k < n ? k + 1 : k) < MIN) k--; // all n keys need n slots, fewer need one more for "+N"
    const slots = k < n ? k + 1 : k, per = Math.ceil(slots / r), sw = slotW(slots), shown = c.list.slice(0, k);
    const label = rowH >= 12 && shown.every((m) => textW(raw(m), 2) <= sw);
    const D = Math.min(sw, rowH - (label ? 3.2 : 0), 20);
    const btn = (m) => {
      const col = colOf(c, m);
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:.6vmin;min-width:0"><div ${keyAttrs(m)} style="position:relative;width:${vm(D)};height:${vm(D)};border-radius:50%;background:radial-gradient(circle at 50% 30%,${hex(col, 0.5)},${hex(col, 0.16)});box-shadow:inset 0 1px 0 rgba(255,255,255,.3);display:grid;place-items:center;${fs(D * 0.42)}">${glyph(c, m)}${ring(m, '#fff')}</div>`
        + `${label ? `<span class="mk-ell" style="${fs(2)};line-height:2.6vmin;font-weight:500;max-width:${vm(sw)}">${nameOf(m)}</span>` : ''}</div>`;
    };
    const more = k < n ? `<div style="width:${vm(D)};height:${vm(D)};border-radius:50%;background:rgba(255,255,255,.08);display:grid;place-items:center;${fs(D * 0.3)};font-weight:600;color:${L2}">+${n - k}</div>` : '';
    return out(`<div style="flex:1;display:grid;grid-template-columns:repeat(${per},${vm(sw)});justify-items:center;justify-content:center;align-content:space-evenly;column-gap:${vm(CG)};row-gap:${vm(RG)};min-height:0">${shown.map(btn).join('')}${more}</div>`);
  },

  // Chips that wrap, tinted by kind: icon and name, a red dot on hold macros; "+N" when the cell is full.
  pills(state, box, view) {
    const c = setup(state, box, view), PH = 4.2, GAP = 1, n = c.list.length;
    if (!n) return out('');
    const rows = Math.max(1, Math.floor((c.H + GAP) / (PH + GAP)));
    // The pill's width with text t: 1 + 1.3 padding, the 2.4 icon, .7 gaps, the 1.2 dot.
    const width = (m, t) => 4.7 + (t ? 0.7 + textW(t, 2.2) : 0) + (isHold(m) ? 1.9 : 0);
    const fit = (m, room) => { const t = cut(raw(m), room - width(m, '') - 0.7, 2.2); return { m, t, w: width(m, t) }; };
    const ps = c.list.map((m) => fit(m, c.W));
    let k = flow(ps.map((p) => p.w), c.W, rows, GAP, plusW);
    if (k < 1) { k = 1; ps[0] = fit(ps[0].m, c.W - GAP - plusW(n - 1)); } // one slot: the first pill shortened beside "+N"
    const pill = ({ m, t }) => {
      const col = colOf(c, m);
      return `<div ${keyAttrs(m)} class="mk-row" style="position:relative;flex:none;height:${vm(PH)};gap:.7vmin;padding:0 1.3vmin 0 1vmin;border-radius:99px;background:${hex(col, 0.2)};box-shadow:inset 0 0 0 1px ${hex(col, 0.45)};${fs(2.2)};font-weight:600;white-space:nowrap">`
        + `<span style="display:flex;color:${col};${fs(2.4)}">${glyph(c, m)}</span>${t ? `<span>${esc(t)}</span>` : ''}`
        + `${isHold(m) ? `<i class="mk-dot" style="flex:none;width:1.2vmin;height:1.2vmin;border-radius:50%;background:${RED_LEGEND}"></i>` : ''}${ring(m, '#fff', 'transparent')}</div>`;
    };
    const more = k < n ? plusChip(n - k, PH, '99px') : '';
    return out(`<div style="flex:1;display:flex;flex-wrap:wrap;gap:${vm(GAP)};align-content:${rows === 1 ? 'center' : 'flex-start'};min-height:0">${ps.slice(0, k).map(pill).join('')}${more}</div>`);
  },
};

/** The style names, in the manifest's order. */
export const STYLE_NAMES = Object.keys(STYLES);

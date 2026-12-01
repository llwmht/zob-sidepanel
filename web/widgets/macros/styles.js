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
  screensOff: kind('System', '#ff9f0a', 'Screens'), lock: kind('System', '#ff9f0a', 'Lock'),
  sleep: POWER, restart: POWER, shutdown: POWER,
};
const UNKNOWN = kind('Apps', '#8e8e93', '');

/** A macro's group, colour and words; the mic macro is red "Muted" when the mic is muted. */
export function kindOf(m, muted = false) {
  const k = m && Object.hasOwn(KINDS, m.kind) ? KINDS[m.kind] : UNKNOWN;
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
      return `<div ${keyAttrs(m)} style="${TILE}${side ? ';flex-direction:row;gap:1.2vmin;justify-content:flex-start;padding:0 1.6vmin' : ''}${off ? ';background:rgba(255,69,58,.22)' : ''}">`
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
};

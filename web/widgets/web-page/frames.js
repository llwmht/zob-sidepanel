// The Web page frames, ported from protos/liquid-glass/web-page.html. Pure markup: each frame takes the options
// {host, title, locked, loaded, reload}, the body box {w, h, u} (px, u = 1vmin) and returns {html, glass}. The html holds one
// empty element marked data-slot, where the widget puts its single iframe or a message (messageHtml), plus the chrome
// (the Browser bar with its data-reload button, the Caption line). The widget redraws the frame and places its iframe
// holder over the slot (the iframe never moves in the DOM), so a resize never reloads the page.
// Bare covers the cell's padding (inset by minus --pane-pad), so the widget's body element must be position:relative.
import { esc } from '../draw.js';

const L2 = 'var(--label-2)';
const vm = (v) => `${v.toFixed(2)}vmin`, fs = (v) => `font-size:${Math.max(2, v).toFixed(2)}vmin`;
const ICON = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  blocked: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
};
const icon = (n, s, c = 'currentColor') => `<svg viewBox="0 0 24 24" style="width:${vm(s)};height:${vm(s)};flex:none" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;

// 50-150, a missing or invalid value 100.
export const zoomOf = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(150, Math.max(50, n)) : 100; };

// The iframe's inline style: laid out at 100/zoom of the slot then scaled to fit, colours inverted when dark, no touch when locked.
// It has no background of its own: the holder paints it (pageBackdrop), inset from the rounded edge.
export function pageStyle({ zoom, dark, locked } = {}) {
  const z = zoomOf(zoom) / 100, w = +(100 / z).toFixed(2);
  return `border:0;display:block;position:absolute;left:0;top:0;width:${w}%;height:${w}%;transform:scale(${z});transform-origin:0 0;${dark ? 'filter:invert(1) hue-rotate(180deg);' : ''}${locked ? 'pointer-events:none;' : ''}`;
}

// The colour under a page that sets no background: white, or black once the dark filter would have inverted it.
export const pageBackdrop = (dark) => (dark ? '#000' : '#fff');

// A message in the slot: the icon and the first line; the second line from 16vmin high; one row under 9vmin.
// In the column the first line wraps to as many lines as the height leaves (2 to 4: a 2-cell-wide slot needs 3), the
// second to at most 2; in the row, one line.
export function messageHtml(lines, box) {
  const H = box.h / box.u, one = H < 9, [first = '', second] = lines, both = second && H >= 16;
  // room under the icon and its gap (4.6), less the second line's 2 rows and gap (5.8), in 2.2vmin x 1.2 rows
  const rows = Math.max(2, Math.min(4, Math.floor((H - 4.6 - (both ? 5.8 : 0)) / 2.64)));
  const fit = (n) => (one ? 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
    : `line-height:1.2;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${n};overflow:hidden;overflow-wrap:anywhere`);
  return `<div style="position:absolute;inset:0;display:flex;flex-direction:${one ? 'row' : 'column'};align-items:center;justify-content:center;gap:1vmin;text-align:center;padding:0 1.6vmin;overflow:hidden">${icon('blocked', one ? 2.4 : 3.6, L2)}<span style="${fs(2.2)};font-weight:600;max-width:100%;${fit(rows)}">${esc(first)}</span>${both ? `<span style="${fs(2)};color:${L2};max-width:100%;${fit(2)}">${esc(second)}</span>` : ''}</div>`;
}

const slot = (radius, extra = '') => `<div data-slot style="position:absolute;inset:0;overflow:hidden;border-radius:${radius};background:rgba(255,255,255,.06)${extra}"></div>`;
const holder = (radius) => `<div style="position:relative;flex:1;min-height:0;min-width:0">${slot(radius)}</div>`;
const col = (gap, inner) => `<div style="flex:1;display:flex;flex-direction:column;gap:${gap}vmin;min-height:0">${inner}</div>`;
const ell = (size, more = '') => `${fs(size)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0${more}`;
const row = (h, gap, pad, inner) => `<div style="display:flex;align-items:center;height:${h}vmin;flex:none;gap:${gap}vmin;padding:${pad}">${inner}</div>`;

export const FRAMES = {
  // Today's page, edge to edge over the cell's padding, no glass.
  bare: () => ({ glass: false, html: `<div data-slot style="position:absolute;inset:calc(var(--pane-pad) * -1);overflow:hidden;border-radius:var(--pane-r);background:rgba(255,255,255,.06)"></div>` }),
  // The page in a rounded card on glass, the glass showing as a margin around it.
  card: (o, box) => ({ glass: true, html: holder(vm(Math.min(2.2, (box.h / box.u) * 0.2))) }),
  // A thin bar on top: the site, a lock when taps are off, when it was last loaded, and a reload button when o.reload.
  browser(o, box, view) {
    const W = box.w / box.u, H = box.h / box.u;
    if (H < 12) return FRAMES.card(o, box, view);
    const bar = row(4.4, 1, '0 .4vmin 0 .8vmin', `<span style="color:${L2};display:flex">${icon('globe', 2.2)}</span><span style="${ell(2.1, ';font-weight:600')}">${esc(o.host)}</span>${o.locked ? `<span style="color:${L2};display:flex">${icon('lock', 2)}</span>` : ''}<span style="flex:1"></span>${W > 30 && o.loaded ? `<span style="${fs(2)};white-space:nowrap;color:${L2}">Loaded ${esc(o.loaded)}</span>` : ''}${o.reload ? `<button data-reload aria-label="Reload" style="border:0;padding:0;margin:0;color:inherit;font:inherit;cursor:pointer;display:grid;place-items:center;flex:none;width:4vmin;height:4vmin;border-radius:50%;background:rgba(255,255,255,.1)">${icon('reload', 2.1)}</button>` : ''}`);
    return { glass: true, html: col(1, bar + holder('1.6vmin')) };
  },
  // The page in a card with a caption under it: the title you set (or the site), the site beside it.
  caption(o, box, view) {
    const W = box.w / box.u, H = box.h / box.u;
    if (H < 12) return FRAMES.card(o, box, view);
    const title = o.title || o.host;
    const cap = row(4, 1.2, '0 .6vmin', `<span style="${ell(2.4, ';font-weight:600')}">${esc(title)}</span>${o.title && W > 20 ? `<span style="${ell(2, `;color:var(--label-3)`)}">${esc(o.host)}</span>` : ''}<span style="flex:1"></span>${o.locked ? `<span style="color:${L2};display:flex">${icon('lock', 2)}</span>` : ''}`);
    return { glass: true, html: col(1.2, holder('1.8vmin') + cap) };
  },
};

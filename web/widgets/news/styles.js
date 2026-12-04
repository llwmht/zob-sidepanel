// The News styles, after the approved mockups (news-styles.html A-D, news-styles-3.html E-H). Each takes the merged
// model (model.js merge), the body box {w, h, u} (px, u = 1vmin) and the view {now, lastSeen, turn, title}, and
// returns {html}. Every article carries data-i, its index in m.items, so the widget opens it on a tap. Sizes are in
// vmin; the heights below are what the CSS (.nw-* in widgets.css) gives. Titles, sources and summaries are text.
import { esc, cells, textW } from '../draw.js';
import { isNew, age, colorOf } from './model.js';

const FS = 2.6; // a title in a list
const META_H = 2.6; // the source · age line (2vmin, line-height 1.3)
const ROW_PAD = 1.2, HEAD_H = 3.6, FOOT_H = 3.2, GAP = 1.6;
const ONE_LINE_H = 7.5; // below this, every style but the Ticker is one-line rows
const TAPE_SPEED = 12; // vmin per second, as the markets Ticker
const TAPE_MAX = 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pc = (v) => +v.toFixed(2);
// A word wider than the line would be cut at the edge: such a title goes on one line with an ellipsis instead.
const wordCut = (s, size, wv) => String(s).split(/[ \t\r\n]+/).some((w) => textW(w, size) > wv);

// A title on up to n lines, or one with an ellipsis; dot: the "not seen yet" dot before it.
function title(s, fs, wv, n = 2, dot = false) {
  const one = n < 2 || wordCut(s, fs, wv);
  return `<div class="nw-t${one ? ' nw-one' : ''}" style="font-size:${pc(fs)}vmin${!one && n !== 2 ? `;-webkit-line-clamp:${n}` : ''}">${dot ? '<span class="nw-new"></span>' : ''}${esc(s)}</div>`;
}
const when = (it, now) => (it.published != null ? age(it.published, now) : ''); // age(undefined) is "NaN min"
const meta = (it, now, extra) => `<div class="nw-src"><b>${esc(it.source)}</b>${[when(it, now), extra].filter(Boolean).map((s) => ' · ' + s).join('')}</div>`;
// The source's gradient always, the image over it when there is one (the widget removes an image that fails).
function pic(it, cls = '', size = '') {
  const h = colorOf(it.source);
  return `<div class="nw-img${cls}" style="background:linear-gradient(135deg,hsl(${h},60%,42%),hsl(${(h + 40) % 360},45%,14%))${size}">${it.image ? `<img src="${esc(it.image)}" alt="">` : ''}</div>`;
}

// Notes (a feed failing) and the data's age, on one line under the style.
function foot(m) {
  const parts = m.notes.slice();
  if (m.ageMin) parts.push(`Updated ${m.ageMin < 120 ? m.ageMin + ' min' : Math.floor(m.ageMin / 60) + ' h'} ago`);
  return parts.length ? `<div class="nw-notes w-muted">${esc(parts.join(' · '))}</div>` : '';
}

// The widget's title and how many articles are new, when there is either.
function head(m, view) {
  const n = m.items.filter((it) => isNew(it, view.lastSeen)).length;
  if (!view.title && !n) return '';
  return `<div class="w-title nw-head"><span class="nw-one">${esc(view.title || '')}</span>${n ? `<span class="nw-cnt">${n} new</span>` : ''}</div>`;
}

// One-line rows, for a cell one high: the source then the title.
function lines(m, c) {
  const k = clamp(Math.floor(c.H / (FS * 1.25)), 1, m.items.length);
  return m.items.slice(0, k).map((it, i) => `<div class="nw-line" data-i="${i}"><b>${esc(it.source)}</b>${esc(it.title)}</div>`).join('');
}

// Every style: the first load, an error or nothing recent in the middle; inner(c) draws the rest in c = {W, H}
// (vmin) and the grid cells gw/gh. o.head: the title line on top, from that body height (vmin); o.ticker: no
// one-line fallback; o.footTop: the notes above (Photo bleeds to the bottom edge).
function frame(m, box, view, inner, o = {}) {
  if (!m.items.length) return { html: `<div class="nw-msg w-muted">${esc(m.loading ? 'Loading news…' : m.error || 'No recent articles')}</div>${foot(m)}` };
  const W = box.w / box.u, H0 = box.h / box.u, f = H0 >= 12 ? foot(m) : '';
  const hd = o.head && H0 >= o.head ? head(m, view) : '';
  const c = { ...cells(box), W, H: Math.max(0, H0 - (f ? FOOT_H : 0) - (hd ? HEAD_H : 0)) };
  const body = !o.ticker && c.H < ONE_LINE_H ? lines(m, c) : inner(c);
  return { html: o.footTop ? `${f}<div class="nw-main">${body}</div>` : `${hd}<div class="nw-main">${body}</div>${f}` };
}

// List: rows of a thumbnail, the title (a dot when new) and the source with its age.
function list(m, box, view) {
  return frame(m, box, view, (c) => {
    const nl = c.H >= 20 ? 2 : 1, th = nl * FS * 1.2 + META_H, thumb = c.W >= 40 && c.H >= 11;
    const k = clamp(Math.floor(c.H / (th + ROW_PAD)), 1, m.items.length), tw = c.W - (thumb ? th * 1.45 + 1.6 : 0);
    return m.items.slice(0, k).map((it, i) => `<div class="nw-row" data-i="${i}">${thumb ? pic(it, ' nw-thumb', `;width:${pc(th * 1.45)}vmin;height:${pc(th)}vmin`) : ''}<div class="nw-txt">${title(it.title, FS, tw, nl, isNew(it, view.lastSeen))}${meta(it, view.now)}</div></div>`).join('');
  }, { head: 16 });
}

// Cards: a grid of pictures with the title and the source under each.
function cards(m, box, view) {
  return frame(m, box, view, (c) => {
    const txt = 2 * FS * 1.2 + META_H + 0.6;
    // One column: the cards stack, a wide picture can be short.
    const cols = Math.max(1, Math.floor((c.W + GAP) / (24 + GAP))), rows = Math.max(1, Math.floor((c.H + GAP) / (txt + (cols > 1 ? 12 : 8) + GAP)));
    const k = Math.min(m.items.length, rows * cols), cw = (c.W - (cols - 1) * GAP) / cols;
    const html = m.items.slice(0, k).map((it, i) => `<div class="nw-card" data-i="${i}">${pic(it, ' nw-fill')}${title(it.title, FS, cw)}${meta(it, view.now)}</div>`).join('');
    return `<div class="nw-cards" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${Math.ceil(k / cols)},minmax(0,1fr))">${html}</div>`;
  }, { head: 24 });
}

// The article at view.turn large, its title over its picture.
function big(m, view, cls, fs, wv, extra, attrs = '') {
  const n = m.items.length, t = (view.turn || 0) % n, it = m.items[t];
  return { t, html: `<div class="nw-big ${cls}"${attrs} data-i="${t}">${pic(it, ' nw-cover')}<div class="nw-ov">${meta(it, view.now, extra && extra(t, n))}${title(it.title, fs, wv, 3)}</div></div>` };
}

// Hero: the article at view.turn large with its picture (the widget turns it every 10 s); the next ones beside it
// from 6 cells wide.
function hero(m, box, view) {
  return frame(m, box, view, (c) => {
    const n = m.items.length, side = c.W >= 60 && n > 1, bw = side ? (c.W - 2) * 0.6 : c.W;
    const b = big(m, view, 'nw-hero', clamp(c.H / 9, 2.8, 4.6), bw - 3.2);
    if (!side) return b.html;
    const k = clamp(Math.floor(c.H / (2 * FS * 1.2 + META_H + ROW_PAD)), 1, n - 1), sw = c.W - bw - 2;
    let rows = '';
    for (let j = 1; j <= k; j++) {
      const i = (b.t + j) % n, it = m.items[i];
      rows += `<div class="nw-row" data-i="${i}"><div class="nw-txt">${title(it.title, FS, sw)}${meta(it, view.now)}</div></div>`;
    }
    return `<div class="nw-split">${b.html}<div class="nw-side">${rows}</div></div>`;
  });
}

// Ticker: one line that scrolls, source then title, as the markets Ticker. The loop lasts as long as its content
// needs at a fixed speed; a negative delay from the clock resumes it where it was, so a re-render does not restart it.
function ticker(m, box, view) {
  return frame(m, box, view, (c) => {
    const fs = clamp(c.H * 0.5, 2.4, 3.6), list = m.items.slice(0, TAPE_MAX);
    const span = list.reduce((a, it) => a + textW(it.source, fs) + textW(it.title, fs) + 3 * fs, 0);
    const dur = Math.max(4, Math.round(span / TAPE_SPEED)), delay = ((view.now || 0) / 1000) % dur;
    const items = list.map((it, i) => `<span class="nw-tk" data-i="${i}"><span class="nw-s">${esc(it.source)}</span>${esc(it.title)}</span>`).join('');
    return `<div class="nw-lane" style="font-size:${pc(fs)}vmin"><div style="animation-duration:${dur}s;animation-delay:-${pc(delay)}s">${items}${items}</div></div>`;
  }, { ticker: true });
}

// Mosaic: one large picture and up to four small ones, the titles over them, as a magazine cover.
function mosaic(m, box, view) {
  return frame(m, box, view, (c) => {
    const n = m.items.length, two = c.H >= 24 ? 2 : 1, sc = c.W >= 70 ? 2 : c.W >= 40 ? 1 : 0;
    const small = Math.min(n - 1, sc * two), rows = small % two ? 1 : two, cols = Math.ceil(small / rows), unit = (c.W - cols * 1.2) / (2 + cols);
    const b = big(m, { ...view, turn: 0 }, 'nw-tile', clamp(c.H / 9, 2.6, 4.4), unit * 2 - 3.2, null, ` style="grid-row:1/${rows + 1}"`);
    const sfs = clamp(c.H / rows / 7, 2.2, 3);
    let tiles = '';
    for (let i = 1; i <= small; i++) {
      const it = m.items[i];
      tiles += `<div class="nw-big nw-tile" data-i="${i}">${pic(it, ' nw-cover')}<div class="nw-ov">${title(it.title, sfs, unit - 3.2)}</div></div>`;
    }
    return `<div class="nw-mosaic" style="grid-template-columns:2fr${' 1fr'.repeat(cols)};grid-template-rows:repeat(${rows},minmax(0,1fr))">${b.html}${tiles}</div>`;
  });
}

// Headlines: no pictures, 4 to 6 titles large, from the newest down, each a little smaller and dimmer.
const SHADES = ['var(--label)', 'rgba(235, 235, 245, .88)', 'rgba(235, 235, 245, .78)', 'var(--label-2)'];
function headlines(m, box, view) {
  return frame(m, box, view, (c) => {
    let used = 0, out = '';
    for (let i = 0; i < Math.min(m.items.length, 6); i++) {
      const s = m.items[i].title, fs = Math.max(2.4, clamp(c.H / 8, 2.6, 5) * Math.pow(0.88, i));
      const nl = wordCut(s, fs, c.W) || textW(s, fs) <= c.W ? 1 : 2, h = nl * fs * 1.2 + 1.2;
      if (i && used + h > c.H) break;
      used += h;
      out += `<div class="nw-hl" data-i="${i}" style="color:${SHADES[Math.min(i, 3)]}">${title(s, fs, c.W)}</div>`;
    }
    return out;
  }, { head: 16 });
}

// Photo: the article at view.turn fills the cell, its title over it (the widget turns it every 10 s, a swipe too).
function photo(m, box, view) {
  return frame(m, box, view, (c) => big(m, view, 'nw-photo', clamp(c.H / 7, 2.6, 4.4), c.W - 3.2, (t, n) => `${t + 1}/${n}`).html, { footTop: true });
}

// By source: one column per feed (up to 4, the most recent first) with its latest titles.
function bysource(m, box, view) {
  return frame(m, box, view, (c) => {
    const groups = [], byFeed = new Map();
    m.items.forEach((it, i) => {
      let g = byFeed.get(it.feed);
      if (!g) { g = { source: it.source, list: [] }; byFeed.set(it.feed, g); groups.push(g); }
      g.list.push(i);
    });
    const cols = groups.slice(0, clamp(Math.floor((c.W + 2.4) / (22 + 2.4)), 1, 4));
    const cw = (c.W - (cols.length - 1) * 2.4) / cols.length, k = Math.max(1, Math.floor((c.H - 3.6) / (2 * FS * 1.2 + META_H + 0.8)));
    const html = cols.map((g) => `<div class="nw-col"><div class="nw-ch"><i class="nw-dot" style="background:hsl(${colorOf(g.source)},70%,60%)"></i>${esc(g.source)}</div>${g.list.slice(0, k).map((i) => `<div class="nw-item" data-i="${i}">${title(m.items[i].title, FS, cw)}<div class="nw-src">${when(m.items[i], view.now)}</div></div>`).join('')}</div>`).join('');
    return `<div class="nw-cols" style="grid-template-columns:repeat(${cols.length},minmax(0,1fr))">${html}</div>`;
  });
}

export const STYLE_NAMES = ['list', 'cards', 'hero', 'ticker', 'mosaic', 'headlines', 'photo', 'bysource'];
export const STYLES = { list, cards, hero, ticker, mosaic, headlines, photo, bysource };

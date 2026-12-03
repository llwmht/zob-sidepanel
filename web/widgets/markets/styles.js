// The 8 Markets styles, ported from protos/liquid-glass/markets.html. Each one takes the quotes, the body
// box {w, h, u} (px, u = 1vmin) and the view, and returns an HTML string plus chart callbacks: every
// <div class="mk-chart" data-c="i"> is filled by the widget with <svg viewBox="0 0 w h">${charts[i](w, h)}</svg>.
import { esc, withPrice, dayRange, linePath, fitGrid, tint, cells, periodLabel, symCol, shortSym, textW, windowOf, windowPct, gappedPath, gapBridges } from './draw.js';
import { formatPrice, formatChange } from './format.js';

const HUES = ['#64d2ff', '#ffd60a', '#bf5af2', '#ff9f0a', '#ff375f', '#e5e5ea'];
const COL = { up: '#30d158', down: '#ff453a', flat: '#aeaeb2' };
const CLS = { up: 'w-up', down: 'w-down', flat: '' };
// Compare leaves a blank past 3 intervals plus an hour: on the daily windows (30 d, 12 months) a weekend stays joined,
// even across a clock change (Fri 13:30 → Mon 14:30 UTC), and a longer holiday breaks the line.
const GAP = (win) => win.step * 3 + 36e5;
const CHIPS = [['1d', '1D'], ['5d', '1W'], ['1mo', '1M'], ['1y', '1Y']];
// A full-bleed curve keeps 1.5vmin above and below its extremes: on the pane's edge the stroke and the ends in the
// rounded corners were cut off.
const BLEED_Y = 1.5;

// Change text, percent alone, colour and class; '—' and neutral when the change or the percent is missing.
function chg(q) {
  const f = formatChange(q.change, q.changePercent), p = q.changePercent;
  const pct = f.text === '—' ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(2) + '%';
  return { text: f.text, dir: f.dir, pct, col: COL[f.dir], cls: CLS[f.dir] };
}
// A percent alone (Compare's window %): text, colour and class; '—' when missing.
function pctOnly(p) {
  if (typeof p !== 'number' || !isFinite(p)) return { pct: '—', dir: 'flat', col: COL.flat, cls: '' };
  const dir = p > 0 ? 'up' : p < 0 ? 'down' : 'flat';
  return { pct: (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(2) + '%', dir, col: COL[dir], cls: CLS[dir] };
}
const known = (q) => chg(q).pct !== '—';
const byChange = (a, b) => (known(b) ? b.changePercent : -1e9) - (known(a) ? a.changePercent : -1e9); // unknown last
const price = (q) => (typeof q.price === 'number' ? esc(formatPrice(q.price, q.currency)) : '—');
const base = (q) => (typeof q.previousClose === 'number' ? q.previousClose : undefined);
const sym = (q) => esc(shortSym(q.symbol));
const vals = (q) => withPrice(q.series, q.price);
// Widest price and % among the quotes, in vmin, so symbol columns get the rest instead of fixed widths.
const pxW = (list, fs = 2.4) => Math.max(0, ...list.map((q) => textW(typeof q.price === 'number' ? formatPrice(q.price, q.currency) : '—', fs)));
const TAPE_SPEED = 12; // Ticker's sideways tape, vmin per second
const ROLL_S = 4; // Ticker's upward roll, seconds per row
const pctW = (list, fs = 2) => Math.max(0, ...list.map((q) => textW(chg(q).pct, fs)));
const pillW = (list) => Math.max(8.6, pctW(list) + 2);
const fsOf = (sc) => `font-size:${sc.fs}vmin`;
// A cell one unit high: symbol, price and % on one line (the price is left out at 2 wide, where it does not fit).
const oneLine = (q, gw, cls = '') => {
  const x = chg(q);
  return `<div class="mk-row${cls}" style="flex:1"><span class="mk-sym mk-ell">${sym(q)}</span><span class="mk-fill"></span>${gw > 2 ? `<span class="mk-px">${price(q)}</span>` : ''}<span class="mk-v ${x.cls}">${x.pct}</span></div>`;
};

// Cell size in grid units plus a chart registry; chart callbacks get a gradient id 'mk' + style + i,
// after view.idPrefix so two widgets on the same page never share one.
function setup(box, name, view) {
  const charts = [];
  const chart = (fn, cls = '', style = '') => {
    const id = (view.idPrefix || '') + 'mk' + name + charts.length;
    charts.push((w, h) => fn(w, h, id));
    return `<div class="mk-chart ${cls}" style="${style}" data-c="${charts.length - 1}"></div>`;
  };
  return { ...box, ...cells(box), charts, chart };
}

export const STYLES = {
  // Rows fit the height; two columns from 8 wide; a short wide cell becomes side-by-side columns, no curves.
  list(quotes, box, view) {
    const c = setup(box, 'list', view), { gw, gh, w, h, u } = c;
    if (gh === 1 || (gh <= 2 && gw >= 5)) { // one cell high: one-line rows with no title, as a strip
      // As many columns as fit a whole row: symbol, price and pill (symbol and % at 2 wide), plus the column padding.
      // When the pills would cost a column, the % goes plain.
      const fit = (r) => Math.max(1, Math.min(Math.floor(gw / 3), Math.floor((w / u + 2.4) / (symCol(quotes, 0).w + r + 3.8))));
      const withPill = pxW(quotes) + pillW(quotes) + 3.2, plain = pxW(quotes) + pctW(quotes) + 3.2;
      const pill = gw > 2 && fit(withPill) >= fit(plain), rest = gw <= 2 ? pctW(quotes) + 1.6 : pill ? withPill : plain, cols = fit(rest);
      const per = Math.min(Math.ceil(quotes.length / cols), Math.max(1, Math.floor(h / (5.6 * u)))), rh = h / per;
      const ms = quotes.slice(0, cols * per), sc = symCol(ms, (w / u + 2.4) / cols - 3.8 - rest);
      const html = `<div class="mk-strip">${Array.from({ length: cols }, (_, k) => `<div>${ms.slice(k * per, k * per + per).map((q) => {
        const x = chg(q);
        if (gw <= 2) return `<div class="mk-li" style="grid-template-columns:1fr auto;height:${rh}px"><span class="mk-sym mk-ell" style="${fsOf(sc)}">${sym(q)}</span><span class="mk-v ${x.cls}">${x.pct}</span></div>`;
        return `<div class="mk-li" style="grid-template-columns:1fr auto auto;height:${rh}px"><span class="mk-sym mk-ell" style="${fsOf(sc)}">${sym(q)}</span><span class="mk-px">${price(q)}</span><span class="${pill ? 'mk-pill' : 'mk-v'} ${x.cls}">${x.pct}</span></div>`;
      }).join('')}</div>`).join('')}</div>`;
      return { html, charts: c.charts };
    }
    const two = gw >= 8, titleH = 4.2 * u, cols = two ? 2 : 1;
    let rowH = (gw <= 3 ? 6 : 6.6) * u;
    const per = Math.max(1, Math.floor((h - titleH) / rowH)), n = Math.min(quotes.length, per * cols);
    rowH = (h - titleH) / Math.min(per, Math.ceil(n / cols)); // spread the rows over the whole height
    const ms = quotes.slice(0, n), rowW = (w / u - (two ? 3 : 0)) / cols;
    let sc, tpl;
    if (gw <= 3) { // no curve: the symbol shares the row with the figures
      sc = symCol(ms, rowW - (gw <= 2 ? pctW(ms) : Math.max(pxW(ms), pctW(ms))) - 1.6);
      tpl = '1fr auto';
    } else { // the curve takes what the symbol column (at least 13vmin for names, from 6 wide) leaves
      sc = symCol(ms, Math.max(8, rowW - Math.max(pxW(ms), pillW(ms)) - 3.2 - 8));
      tpl = `${Math.max(sc.w, gw >= 6 ? 13 : 0)}vmin 1fr auto`;
    }
    const row = (q) => {
      const x = chg(q);
      const name = gw >= 6 && q.name ? `<div class="mk-nm mk-ell">${esc(q.name)}</div>` : '';
      const right = gw <= 3 ? `<div class="mk-px">${gw <= 2 ? '' : price(q)}<div class="${x.cls}" style="font-size:2vmin">${x.pct}</div></div>`
        : `<div class="mk-px">${price(q)}<br><span class="mk-pill ${x.cls}">${x.pct}</span></div>`;
      const spark = gw >= 4 ? `<div class="mk-spk">${c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, base: base(q), width: 2, dot: 2.6, id }).svg, '', 'height:100%')}</div>` : '';
      return `<div class="mk-li" style="grid-template-columns:${tpl};height:${rowH}px"><div style="min-width:0"><div class="mk-sym mk-ell" style="${fsOf(sc)}">${sym(q)}</div>${name}</div>${spark}${right}</div>`;
    };
    const rows = ms.map(row).join('');
    return { html: `<div class="w-title" style="margin-bottom:.6vmin">Markets</div>${two ? `<div class="mk-cols2">${rows}</div>` : rows}`, charts: c.charts };
  },

  // One symbol drawn big; period chips and symbol chips in a large cell. Strip: figures left, chart right.
  focus(quotes, box, view) {
    const c = setup(box, 'focus', view), { gw, gh } = c, fi = quotes[view.focus] ? view.focus : 0, q = quotes[fi], x = chg(q);
    const area = (o) => c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, area: 0.38, base: base(q), width: 2.6, dot: 4, pad: 6, id, ...o }).svg);
    const mini = (m, i) => { const y = chg(m); return `<div class="${i === fi ? 'on' : ''}" data-focus="${i}"><b class="mk-ell">${sym(m)}</b><i class="${y.cls}">${y.pct}</i></div>`; };
    const others = (k) => quotes.map((m, i) => [m, i]).filter(([, i]) => i !== fi).slice(0, k).map(([m, i]) => mini(m, i)).join('');
    let html;
    if (gh === 1) {
      html = oneLine(q, gw);
    } else if (gh <= 2 && gw >= 4) { // from 4 wide: under the big figures, a 2-high cell has no room left for the chart
      html = `<div class="mk-row" style="flex:1;align-items:stretch;gap:2.4vmin"><div style="display:flex;flex-direction:column;justify-content:center;flex:none">
        <span class="w-title">${sym(q)}</span><span class="w-big" style="font-size:5.4vmin">${price(q)}</span><span class="${x.cls}" style="font-weight:600">${x.text}</span></div>
        ${area({ dot: 3.5 })}${gw >= 8 ? `<div class="mk-minis" style="grid-template-columns:1fr;margin:0;flex:none;width:16vmin;align-content:center">${others(2)}</div>` : ''}</div>`;
    } else if (gw <= 3 && gh <= 2) { // small: figures over a full-bleed chart
      html = `<span class="w-title">${sym(q)}</span><span class="w-big" style="font-size:4.6vmin;position:relative;z-index:1">${price(q)}</span><span class="${x.cls}" style="font-weight:600;position:relative;z-index:1">${x.pct}</span>
        ${c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, area: 0.35, width: 2.2, pad: 0, padY: BLEED_Y * c.u, id }).svg, 'mk-bleed')}`;
    } else {
      const big = gw >= 6 && gh >= 4, on = view.chipPeriod || view.period, k = Math.min(5, Math.floor(gw / 1.8));
      const chips = big ? `<div class="mk-chips">${CHIPS.map(([r, l]) => `<span class="${r === on ? 'on' : ''}" data-range="${r}">${l}</span>`).join('')}</div>` : '';
      const suffix = gw >= 4 && x.text !== '—' ? periodLabel(on, 'suffix') : '';
      html = `<div class="mk-row"><span class="w-title mk-ell">${sym(q)}${gw >= 4 && q.name ? ' · ' + esc(q.name) : ''}</span><span class="mk-fill"></span>${chips}</div>
      <span class="w-big" style="font-size:${big ? 7 : gw <= 3 ? 5 : 6}vmin;margin-top:.6vmin">${price(q)}</span>
      <span class="${x.cls}" style="font-weight:600;margin:.4vmin 0 1vmin">${x.text}${suffix}</span>
      ${view.chipError ? '<span class="w-muted" style="margin-bottom:1vmin">Unavailable</span>' : ''}
      ${area()}
      ${big ? `<div class="mk-minis" style="grid-template-columns:repeat(${k},1fr)">${quotes.slice(0, k).map(mini).join('')}</div>` : ''}
      ${gw <= 3 && gh >= 4 ? `<div class="mk-minis" style="grid-template-columns:1fr">${others(2)}</div>` : ''}`;
    }
    return { html, charts: c.charts };
  },

  // One % per tile, tinted in 3 steps, sorted best to worst.
  tiles(quotes, box, view) {
    const c = setup(box, 'tiles', view), { gh, w, h, u } = c, titleH = gh >= 3 ? 4 * u : 0;
    // A tile is at least as wide as the longest symbol (with the % beside it when the tiles are one line high).
    const sw = symCol(quotes, 99, 2.1).w;
    let g = fitGrid(quotes.length, w, h - titleH, u, 1.33, Math.max(10, sw + 4.2), 7.5);
    if (g.th < 7.5 * u) g = fitGrid(quotes.length, w, h - titleH, u, 1.33, Math.max(10, sw + pctW(quotes, 2.1) + 4), 1);
    const ms = quotes.slice(0, g.n).sort(byChange), roomy = g.th > 11 * u && g.tw > 18 * u && sw + pxW(quotes, 2) + 4 <= g.tw / u;
    const size = Math.max(2, Math.min(g.th / u * 0.36, g.tw / u * 0.2, 6.4)), low = g.th < 7.5 * u; // too low for two lines
    const fill = (x, q) => (x.dir === 'up' ? `rgba(48,209,88,${tint(q.changePercent)})` : x.dir === 'down' ? `rgba(255,69,58,${tint(q.changePercent)})` : 'var(--fill)');
    const html = `${titleH ? `<div class="w-title" style="margin-bottom:1vmin">${periodLabel(view.period, 'tiles')}</div>` : ''}<div class="mk-tiles" style="grid-template-columns:repeat(${g.c},1fr);grid-template-rows:repeat(${g.r},1fr)">${ms.map((q) => {
      const x = chg(q);
      if (low) return `<div class="mk-tile" style="background:${fill(x, q)};justify-content:center;padding-top:0;padding-bottom:0"><div class="mk-row"><b class="mk-ell">${sym(q)}</b><span class="mk-fill"></span><b>${x.pct}</b></div></div>`;
      return `<div class="mk-tile" style="background:${fill(x, q)}"><div class="mk-row"><b class="mk-ell">${sym(q)}</b><span class="mk-fill"></span>${roomy ? `<span style="font-size:2vmin;opacity:.8">${price(q)}</span>` : ''}</div>
        <span class="w-big" style="margin-top:auto;font-size:${size}vmin;font-weight:500">${x.pct}</span></div>`;
    }).join('')}</div>`;
    return { html, charts: c.charts };
  },

  // One symbol at a time in large type (view.tick picks it), page dots and a full-bleed chart; it fades in
  // unless view.fade is false (same symbol as the last render).
  spotlight(quotes, box, view) {
    const c = setup(box, 'spotlight', view), { gw, gh, w, h, u } = c, k = (view.tick || 0) % quotes.length, q = quotes[k], x = chg(q);
    const spot = view.reduceMotion || view.fade === false ? '' : ' mk-spot';
    // A dot and its gap take 1.6vmin; when they do not all fit the width, there are no dots.
    const dots = quotes.length * 1.6 * u <= w ? `<div class="mk-dots">${quotes.map((_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>` : '';
    const size = Math.max(2, Math.min(h / u * 0.32, w / u * 0.16, 11));
    // A banner (4 times as wide as high) lets the curve rise to 2/3 of the height, behind the figures: it fades out
    // softly under them (a mask on the curve, so no edge shows) and keeps the full width.
    const banner = w >= 4 * h, curveH = banner ? 66 : gh >= 4 ? 50 : 42;
    const fade = 'radial-gradient(ellipse 32% 75% at 13% 12%,rgba(0,0,0,.18),rgba(0,0,0,.45) 55%,#000)';
    const shade = banner ? `;-webkit-mask-image:${fade};mask-image:${fade}` : '';
    let html;
    if (gh === 1) {
      html = oneLine(q, gw, spot);
    } else if (gh <= 2 && gw >= 5) {
      html = `<div class="mk-row${spot}" style="flex:1;gap:3vmin"><div style="flex:none"><div class="w-title"><span>${sym(q)}</span>${q.name ? ' · ' + esc(q.name) : ''}</div><div class="w-big" style="font-size:${size}vmin">${price(q)}</div>
        <div class="${x.cls}" style="font-weight:600">${x.text}</div></div>${c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, area: 0.3, base: base(q), width: 2.4, dot: 3.5, id }).svg, '', 'align-self:stretch')}</div>${dots}`;
    } else {
      html = `<div class="${spot.trim()}" style="display:flex;flex-direction:column;flex:1;position:relative;z-index:1"><div class="mk-row"><span class="w-title">${sym(q)}</span>${gw >= 4 && q.name ? `<span class="w-tertiary mk-ell">${esc(q.name)}</span>` : ''}</div>
      <div class="w-big" style="font-size:${size}vmin;margin-top:auto">${price(q)}</div><div class="${x.cls}" style="font-weight:600;font-size:${Math.max(2.2, size * 0.3)}vmin">${gw >= 4 ? x.text : x.pct}</div>
      <div style="height:${gh >= 4 ? 45 : 30}%"></div></div>${dots}
      ${c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, area: 0.35, base: base(q), width: 2.4, pad: 0, padY: BLEED_Y * u, id }).svg, 'mk-bleed' + spot, `height:${curveH}%${shade}`)}`;
    }
    return { html, charts: c.charts };
  },

  // Everyone's % over the same rolling window (the last 24 hours, 7 days…) on one clock, from each line's first
  // point in it; a blank where a market was closed. A strip or a small cell gets sorted bars of the same %.
  compare(quotes, box, view) {
    const c = setup(box, 'compare', view), { gw, gh, w, h, u } = c, win = windowOf(view.period), title = win.title;
    const t1 = view.now ?? Date.now(), t0 = t1 - win.ms;
    // The rows' own change covers Yahoo's range: the window's % replaces it ('—' with no point in the window).
    quotes = quotes.map((q) => {
      const pts = windowPct(q, t0, t1), p = pts.length ? pts[pts.length - 1][1] : null;
      return { ...q, pts, changePercent: p };
    });
    // In here a row's figures are the window's % alone (its change and previous close cover Yahoo's range).
    const chg = (q) => pctOnly(q.changePercent), known = (q) => typeof q.changePercent === 'number';
    const byChange = (a, b) => (known(b) ? b.changePercent : -1e9) - (known(a) ? a.changePercent : -1e9);
    const hue = (i) => HUES[i % HUES.length];
    const first = (n) => quotes.slice(0, n).sort(byChange); // the first n symbols, best to worst
    const top = (list) => Math.max(0, ...list.filter(known).map((q) => Math.abs(q.changePercent))) || 1;
    const bars = (list, max = top(list), colW = w / u) => { const sc = symCol(list, colW * 0.4, 2); return `<div class="mk-bars" style="grid-template-columns:${sc.w}vmin 1fr ${Math.max(7.6, pctW(list) + 0.4)}vmin">${list.map((q) => {
      const x = chg(q), f = known(q) ? Math.abs(q.changePercent) / max * 50 : 0;
      return `<span class="mk-sym mk-ell" style="${fsOf(sc)}">${sym(q)}</span><div class="mk-bar"><b style="background:${x.col};${q.changePercent > 0 ? `left:50%;width:${f}%` : `right:50%;width:${f}%`}"></b></div><span class="mk-v ${x.cls}">${x.pct}</span>`;
    }).join('')}</div>`; };
    if (gh <= 2 || gw <= 3) {
      const n = Math.max(1, Math.min(quotes.length, Math.floor((h - (gh >= 3 ? 4 * u : 0)) / (3.6 * u))));
      if (gh <= 2 && gw >= 6) { // two columns of bars
        const half = Math.ceil(Math.min(6, n * 2) / 2), ms = first(half * 2), m = top(ms); // one scale for both columns
        const colW = (w / u - 3) / 2;
        return { html: `<div class="mk-row" style="flex:1;gap:3vmin;align-items:stretch">${bars(ms.slice(0, half), m, colW)}${bars(ms.slice(half), m, colW)}</div>`, charts: c.charts };
      }
      return { html: `${gh >= 3 ? `<div class="w-title">${title}</div>` : ''}${bars(first(n))}`, charts: c.charts };
    }
    // As many lines as their end labels fit in height, and at most one per hue.
    quotes = quotes.slice(0, Math.min(HUES.length, Math.max(1, Math.floor((h - 4 * u) / (2.5 * u)))));
    const flat = quotes.flatMap((q) => q.pts.map((p) => p[1])), lo = Math.min(0, ...flat), hi = Math.max(0, ...flat);
    const fs = 2 * u; // labels keep the 2vmin text floor
    const html = `<div class="mk-row"><span class="w-title">${title}</span></div>
      ${c.chart((cw, ch) => {
        // The end labels: symbol and % side by side, as wide as the longest pair needs (20vmin at least, under half the chart).
        const need = Math.max(...quotes.map((q) => textW(shortSym(q.symbol), 2))) + Math.max(...quotes.map((q) => textW(chg(q).pct, 2))) + 2;
        const pad = 6, labW = gw >= 6 ? Math.min(Math.max(20, need) * u, cw * 0.45) : 0, W = cw - labW;
        const X = (t) => pad + (t - t0) / (t1 - t0) * (W - pad * 2), Y = (v) => pad + (1 - (v - lo) / (hi - lo || 1)) * (ch - pad * 2);
        const y0 = Y(0);
        let s = `<path d="M0,${y0}H${W}" stroke="rgba(255,255,255,.3)" stroke-dasharray="2 4"/>`;
        const ends = [];
        quotes.forEach((q, i) => {
          if (!q.pts.length) { ends.push([y0, q, i]); return; }
          const xy = q.pts.map(([t, v]) => [X(t), Y(v)]), [lx, ly] = xy[xy.length - 1], col = hue(i);
          const ts = q.pts.map((p) => p[0]), bridges = gapBridges(xy, ts, GAP(win));
          // Closed-market stretches: a faint dotted link between the two ends, so each line still reads as one.
          s += `<path d="${gappedPath(xy, ts, GAP(win))}" fill="none" stroke="${col}" stroke-width="${i ? 1.8 : 2.6}" stroke-linecap="round" stroke-linejoin="round"/>`
            + (bridges ? `<path d="${bridges}" fill="none" stroke="${col}" stroke-opacity=".45" stroke-width="1.4" stroke-dasharray="1.5 4" stroke-linecap="round"/>` : '')
            + `<circle cx="${lx}" cy="${ly}" r="6" fill="${col}" opacity=".25"/><circle cx="${lx}" cy="${ly}" r="3" fill="${col}"/>`;
          ends.push([ly, q, i]);
        });
        if (labW) {
          ends.sort((a, b) => a[0] - b[0]);
          // Each label under the one above it, then the stack lifted where it would run past the chart's bottom.
          const step = fs * 1.25, ys = [];
          ends.forEach(([y], k) => ys.push(Math.max(y, k ? ys[k - 1] + step : -99)));
          for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.max(fs * 0.7, Math.min(ys[k], ch - fs * 0.4 - (ys.length - 1 - k) * step));
          ends.forEach(([, q, i], k) => {
            const y = ys[k];
            s += `<text x="${W + 10}" y="${y + fs / 3}" fill="${hue(i)}" font-size="${fs}" font-weight="600">${sym(q)}</text><text x="${cw}" y="${y + fs / 3}" fill="#fff" font-size="${fs}" font-weight="600" text-anchor="end">${chg(q).pct}</text>`;
          });
        }
        return s;
      }, '', 'margin-top:1vmin')}
      ${gw < 6 ? `<div class="mk-legend">${quotes.map((q, i) => `<span><i style="background:${hue(i)}"></i>${sym(q)}</span>`).join('')}</div>` : ''}`;
    return { html, charts: c.charts };
  },

  // One small chart per symbol, fitted near 1.6:1.
  charts(quotes, box, view) {
    const c = setup(box, 'charts', view), { gh, w, h, u } = c, titleH = gh >= 3 ? 4 * u : 0, sw = symCol(quotes, 99, 2.1).w;
    const g = fitGrid(quotes.length, w, h - titleH, u, 1.6, Math.max(12, sw + 4.2), 8);
    const roomy = g.th > 12 * u, narrow = g.tw < 17 * u || g.tw / u < sw + pctW(quotes) + 4; // narrow: the % goes under the symbol
    const pct = (x) => `<span class="${x.cls}" style="font-weight:600;font-size:2vmin">${x.pct}</span>`;
    const html = `${titleH ? '<div class="w-title" style="margin-bottom:1vmin">Markets</div>' : ''}<div class="mk-tiles" style="grid-template-columns:repeat(${g.c},1fr);grid-template-rows:repeat(${g.r},1fr)">${quotes.slice(0, g.n).map((q) => {
      const x = chg(q);
      return `<div class="mk-sm"><div class="mk-row"><b class="mk-ell">${sym(q)}</b><span class="mk-fill"></span>${narrow ? '' : pct(x)}</div>${narrow ? pct(x) : ''}
        ${roomy && !narrow ? `<span style="font-size:2.6vmin;font-weight:600">${price(q)}</span>` : ''}
        ${c.chart((cw, ch, id) => linePath(vals(q), cw, ch, { color: x.col, area: 0.3, base: base(q), width: 2, dot: 2.6, pad: 3, id }).svg)}</div>`;
    }).join('')}</div>`;
    return { html, charts: c.charts };
  },

  // Where the price sits between the period's low and high; the tick marks the start.
  range(quotes, box, view) {
    const c = setup(box, 'range', view), { gw, gh, w, h, u } = c, strip = gh <= 2 && gw >= 5, cols = strip ? Math.floor(gw / 3) : gw >= 12 ? 2 : 1;
    const titleH = gh <= 2 ? 0 : 4.2 * u, labels = gw / cols >= 6 && !strip; // three prices need a column 6 cells wide
    // Stacked (symbol over the bar and %) when one line leaves the bar less than 6vmin.
    const rowW = cols > 1 ? (w / u + 2.4) / cols - 3.8 : w / u, stack = rowW - symCol(quotes, 0).w - pctW(quotes) - 3.2 < 6;
    const per = Math.min(Math.ceil(quotes.length / cols), Math.max(1, Math.floor((h - titleH) / ((labels || stack ? 7.4 : 5.4) * u)))), rh = (h - titleH) / per;
    const ms = quotes.slice(0, cols * per), sc = symCol(ms, stack ? rowW : rowW * 0.35, 2.1);
    const row = (q) => {
      const x = chg(q), r = dayRange(q), s = vals(q), ok = s.length > 0;
      const at = ok ? r.at : () => 50; // no data: a centred dot rather than NaN
      const o = at(r.open), now = at(s[s.length - 1]);
      return `<div class="mk-li" style="grid-template-columns:${stack ? '' : sc.w + 'vmin '}minmax(0,1fr) auto;height:${rh}px;align-content:center"><span class="mk-sym mk-ell" style="${fsOf(sc)}${stack ? ';grid-column:1/-1' : ''}">${sym(q)}</span>
        <div><div class="mk-rg"><i class="mk-trk"></i><b style="left:${Math.min(o, now)}%;width:${Math.abs(now - o)}%;background:${x.col}"></b><i class="mk-open" style="left:${o}%"></i><i class="mk-now" style="left:${now}%;background:${x.col}"></i></div>
        ${labels ? `<div class="mk-rg-l"><span>${ok ? esc(formatPrice(r.lo, q.currency)) : '—'}</span><span>${price(q)}</span><span>${ok ? esc(formatPrice(r.hi, q.currency)) : '—'}</span></div>` : ''}</div>
        <span class="mk-v ${x.cls}">${x.pct}</span></div>`;
    };
    const body = cols > 1 ? `<div class="mk-strip">${Array.from({ length: cols }, (_, k) => `<div>${ms.slice(k * per, k * per + per).map(row).join('')}</div>`).join('')}</div>` : ms.map(row).join('');
    return { html: `${titleH ? `<div class="w-title" style="margin-bottom:.6vmin">${periodLabel(view.period, 'range')}</div>` : ''}${body}`, charts: c.charts };
  },

  // A scrolling tape: 1-3 sideways lanes in a wide cell, an upward roll otherwise. Reduced motion: List.
  // A negative delay of view.elapsed resumes the loop where it was, so a re-render does not restart it.
  // The loop lasts as long as its content needs at a fixed speed, whatever the number of symbols; it is sized from
  // the symbols with room for any price and %, so a price update does not change it (and jump the tape).
  ticker(quotes, box, view) {
    if (view.reduceMotion) return STYLES.list(quotes, box, view);
    const c = setup(box, 'ticker', view), { gw, w, h, u } = c;
    const delay = (dur) => `animation-duration:${dur}s;animation-delay:-${(view.elapsed || 0) % dur}s`;
    const fill = (list) => Array(Math.ceil(6 / list.length)).fill(list).flat(); // a copy of at least 6 items covers the lane
    if (w / h >= 1.6) {
      const lanes = Math.max(1, Math.min(3, Math.floor(h / (7 * u)))), fs = Math.max(2, Math.min(h / lanes / u * 0.4, 3.4));
      const html = Array.from({ length: lanes }, (_, l) => {
        const ms = fill(quotes.slice(l * 2).concat(quotes.slice(0, l * 2)));
        const span = ms.reduce((a, q) => a + textW(shortSym(q.symbol), fs) + textW('$12,345.67', fs) + textW('▼ +12.34%', fs) + 4 * fs, 0);
        const dur = Math.max(4, Math.round(span / TAPE_SPEED * (1 + l * 0.27))); // lower lanes a little slower
        const items = ms.map((q) => {
          const x = chg(q), arrow = x.dir === 'up' ? '▲ ' : x.dir === 'down' ? '▼ ' : '';
          return `<span class="mk-tk"><b>${sym(q)}</b><span>${price(q)}</span><span class="${x.cls}">${arrow}${x.pct}</span></span>`;
        }).join('');
        return `<div class="mk-lane" style="font-size:${fs}vmin"><div style="${delay(dur)}">${items}${items}</div></div>`;
      }).join('');
      return { html, charts: c.charts };
    }
    // The price is left out when the symbol would not fit beside it and the %.
    const tw = gw <= 3 ? pctW(quotes) : pillW(quotes), withPx = symCol(quotes, 99, 2).w <= w / u - pxW(quotes, 2.1) - tw - 3.2;
    const sc = symCol(quotes, w / u - tw - 1.6 - (withPx ? pxW(quotes, 2.1) + 1.6 : 0));
    const list = fill(quotes);
    const rows = list.map((q) => {
      const x = chg(q);
      return `<div class="mk-li" style="grid-template-columns:1fr${withPx ? ' auto' : ''} auto;height:${6.4 * u}px"><span class="mk-sym mk-ell" style="${fsOf(sc)}">${sym(q)}</span>${withPx ? `<span class="mk-px" style="font-size:2.1vmin">${price(q)}</span>` : ''}<span class="${gw <= 3 ? '' : 'mk-pill '}${x.cls}" style="font-weight:600;font-size:2vmin">${x.pct}</span></div>`;
    }).join('');
    return { html: `<div class="w-title" style="margin-bottom:.6vmin">Markets</div><div class="mk-vt"><div style="${delay(list.length * ROLL_S)}">${rows}${rows}</div></div>`, charts: c.charts };
  },
};

export const STYLE_NAMES = Object.keys(STYLES);

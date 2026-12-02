import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, STYLE_NAMES } from '../../web/widgets/markets/styles.js';
import { boxFor, textW } from '../../web/widgets/markets/draw.js';

const NOW = Date.UTC(2026, 11, 2, 16, 0); // Wed 2 Dec 2026, 16:00 UTC
const mk = (symbol, name, price, pct, k) => {
  const previousClose = price / (1 + pct / 100);
  const series = Array.from({ length: 40 }, (_, i) => previousClose + Math.sin(i / 5 + k) * price * 0.01 + (price - previousClose) * i / 39);
  // Compare draws against time: the last 10 hours, every 15 minutes.
  const times = series.map((_, i) => (NOW - (39 - i) * 9e5) / 1000);
  return { symbol, name, price, previousClose, change: price - previousClose, changePercent: pct, currency: 'USD', series, times };
};
const QUOTES = [
  mk('AAPL', 'Apple', 358.54, 0.83, 1), mk('SPY', 'S&P 500 ETF', 728.32, 1.62, 2), mk('QQQ', 'Nasdaq 100', 650.99, 2.69, 3),
  mk('BTC-USD', 'Bitcoin', 59754, -0.33, 4), mk('MC.PA', 'LVMH', 395.9, -1.26, 5), mk('NVDA', 'Nvidia', 182.1, 3.12, 6),
];
const VIEW = { period: '1d', tick: 0, focus: 0, now: NOW };
const SIZES = [[2, 1], [3, 2], [4, 4], [3, 4], [6, 2], [9, 2], [8, 4], [12, 8]];

const clean = (out, where) => {
  for (const s of [out.html, ...out.charts.map((c) => c(200, 80))]) {
    assert.doesNotMatch(s, /NaN|undefined/, where);
  }
};

test('STYLE_NAMES lists the 8 styles', () => {
  assert.deepEqual(STYLE_NAMES, ['list', 'focus', 'tiles', 'spotlight', 'compare', 'charts', 'range', 'ticker']);
  assert.deepEqual(Object.keys(STYLES).sort(), [...STYLE_NAMES].sort());
});

test('allSizes: every style renders at every size with no NaN or undefined', () => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) clean(STYLES[s](QUOTES, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
});

test('escapes: symbols and names are escaped', () => {
  const q = [{ ...QUOTES[0], symbol: '<B&>', name: 'AT&T "x"' }];
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const out = STYLES[s](q, boxFor(gw, gh), VIEW);
    const all = out.html + out.charts.map((c) => c(200, 80)).join('');
    assert.ok(!all.includes('<B&>'), `${s} ${gw}x${gh}`);
    assert.ok(!all.includes('AT&T "x"'), `${s} ${gw}x${gh}`);
    assert.ok(all.includes('&lt;B&amp;&gt;'), `${s} ${gw}x${gh}`);
  }
  const c = [{ ...QUOTES[0], currency: '<i>' }];
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const out = STYLES[s](c, boxFor(gw, gh), VIEW);
    assert.ok(!(out.html + out.charts.map((f) => f(200, 80)).join('')).includes('<i>'), `currency ${s} ${gw}x${gh}`);
  }
});

test('manySmall: 20 quotes in a 2x1 cell show at least one symbol', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ ...QUOTES[i % 6], symbol: 'S' + i }));
  for (const s of STYLE_NAMES) {
    const out = STYLES[s](many, boxFor(2, 1), VIEW);
    assert.match(out.html, /S\d+/, s);
    clean(out, s);
  }
});

test('oneQuote, emptySeries: one quote with an empty series renders in every style', () => {
  const one = [{ ...QUOTES[0], series: [] }];
  const bare = [{ symbol: 'X', price: null, previousClose: null, change: null, changePercent: null, currency: 'USD', series: [] }];
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    clean(STYLES[s](one, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
    const out = STYLES[s](bare, boxFor(gw, gh), VIEW);
    clean(out, `bare ${s} ${gw}x${gh}`);
    assert.doesNotMatch(out.html, /w-up|w-down/, `bare ${s} is neutral`);
  }
});

test('listStrip: a wide strip lists 6 symbols with no charts; 4x4 has charts', () => {
  const strip = STYLES.list(QUOTES, boxFor(9, 2), VIEW).html;
  for (const q of QUOTES) assert.ok(strip.includes(q.symbol), q.symbol);
  assert.ok(!strip.includes('mk-chart'));
  assert.ok(STYLES.list(QUOTES, boxFor(4, 4), VIEW).html.includes('mk-chart'));
});

test('tilesSorted: tiles go from best to worst % and the title follows the period', () => {
  const html = STYLES.tiles(QUOTES, boxFor(8, 4), VIEW).html;
  const order = ['NVDA', 'QQQ', 'SPY', 'AAPL', 'BTC-USD', 'MC.PA'].map((s) => html.indexOf('>' + s + '<'));
  assert.ok(order.every((p) => p >= 0), String(order));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(STYLES.tiles(QUOTES, boxFor(8, 4), { ...VIEW, period: '1mo' }).html.includes('This month'));
});

test('tiles: a quote with no change sorts last and is not tinted', () => {
  const q = [{ ...QUOTES[0], symbol: 'NUL', change: null, changePercent: null }, ...QUOTES.slice(1, 3)];
  const html = STYLES.tiles(q, boxFor(8, 4), VIEW).html;
  assert.ok(html.indexOf('>NUL<') > html.indexOf('>SPY<'));
  assert.ok(html.includes('—'));
  assert.match(html, /background:var\(--fill\)"><div class="mk-row"><b[^>]*>NUL</);
});

test('focusChips: period chips, the on chip and the error line', () => {
  const html = STYLES.focus(QUOTES, boxFor(8, 4), VIEW).html;
  assert.ok(html.includes('data-range="5d"'));
  assert.match(html, /class="on" data-range="1d"/);
  assert.ok(html.includes('data-focus="1"'));
  assert.match(STYLES.focus(QUOTES, boxFor(8, 4), { ...VIEW, chipPeriod: '1y' }).html, /class="on" data-range="1y"/);
  assert.ok(STYLES.focus(QUOTES, boxFor(8, 4), { ...VIEW, chipError: true }).html.includes('Unavailable'));
  assert.ok(STYLES.focus(QUOTES, boxFor(8, 4), { ...VIEW, focus: 2 }).html.includes('QQQ · Nasdaq 100'));
});

test('spotlightRotates: tick 1 shows the second symbol', () => {
  const html = STYLES.spotlight(QUOTES, boxFor(4, 4), { ...VIEW, tick: 1 }).html;
  assert.ok(html.includes('>SPY<'));
  assert.ok(!html.includes('>AAPL<'));
  assert.ok(html.includes('mk-spot'));
  assert.ok(!STYLES.spotlight(QUOTES, boxFor(4, 4), { ...VIEW, reduceMotion: true }).html.includes('mk-spot'));
});

test('spotlightNoFade: no fade when the shown symbol did not change', () => {
  for (const [gw, gh] of SIZES) assert.ok(!STYLES.spotlight(QUOTES, boxFor(gw, gh), { ...VIEW, fade: false }).html.includes('mk-spot'), `${gw}x${gh}`);
});

const durOf = (html) => +html.match(/animation-duration:([\d.]+)s/)[1];
test('tickerElapsed: the tape and the roll resume at the elapsed time', () => {
  const lane = durOf(STYLES.ticker(QUOTES, boxFor(9, 2), VIEW).html);
  assert.ok(STYLES.ticker(QUOTES, boxFor(9, 2), { ...VIEW, elapsed: lane + 10 }).html.includes('animation-delay:-10s'), `lane 0 lasts ${lane} s`);
  assert.ok(STYLES.ticker(QUOTES, boxFor(3, 4), { ...VIEW, elapsed: 30 }).html.includes('animation-delay:-6s'), 'roll: 6 rows of 4 s');
});

test('tickerSpeed: the tape moves at one speed whatever the number of symbols, and prices do not change it', () => {
  const twice = [...QUOTES, ...QUOTES.map((q) => ({ ...q, symbol: q.symbol + 'X' }))];
  const one = durOf(STYLES.ticker(QUOTES, boxFor(12, 1), VIEW).html), two = durOf(STYLES.ticker(twice, boxFor(12, 1), VIEW).html);
  assert.ok(Math.abs(two / one - 2) < 0.25, `${one} s for 6 symbols, ${two} s for 12`);
  const moved = QUOTES.map((q) => ({ ...q, price: q.price * 3.7, changePercent: -q.changePercent * 4 }));
  assert.equal(durOf(STYLES.ticker(moved, boxFor(12, 1), VIEW).html), one);
  assert.equal(durOf(STYLES.ticker(twice, boxFor(3, 4), VIEW).html), 2 * durOf(STYLES.ticker(QUOTES, boxFor(3, 4), VIEW).html));
});

test('tickerFills: one or two symbols repeat so a copy has at least 6 items', () => {
  const html = STYLES.ticker(QUOTES.slice(0, 1), boxFor(12, 2), VIEW).html;
  assert.ok((html.match(/class="mk-tk"/g) || []).length >= 12);
});

test('tickerReduced: with reduced motion Ticker renders like List', () => {
  const v = { ...VIEW, reduceMotion: true };
  assert.equal(STYLES.ticker(QUOTES, boxFor(9, 2), v).html, STYLES.list(QUOTES, boxFor(9, 2), v).html);
  assert.ok(STYLES.ticker(QUOTES, boxFor(9, 2), VIEW).html.includes('mk-lane'));
});

test('rangeDot: the dot sits where the price is between low and high', () => {
  const q = [{ ...QUOTES[0], series: [10, 8, 12], price: 11 }];
  assert.ok(STYLES.range(q, boxFor(4, 4), VIEW).html.includes('left:75%'));
  const bare = [{ symbol: 'X', price: null, previousClose: null, change: null, changePercent: null, series: [] }];
  assert.ok(STYLES.range(bare, boxFor(4, 4), VIEW).html.includes('left:50%'));
});

const MANY = Array.from({ length: 20 }, (_, i) => ({ ...QUOTES[i % 6], symbol: 'S' + i, changePercent: i, change: i })); // later = better

test('list at 2x1: one-line rows with a positive height and no title', () => {
  const html = STYLES.list(QUOTES, boxFor(2, 1), VIEW).html;
  assert.ok(!html.includes('w-title'));
  const hs = [...html.matchAll(/class="mk-li" style="[^"]*height:([\d.]+)px/g)].map((m) => +m[1]);
  assert.ok(hs.length >= 1 && hs.every((x) => x > 0), String(hs));
});

test('one cell high: Focus and Spotlight use one line, with no big figures and no dots', () => {
  for (const gw of [2, 3, 4, 9]) for (const s of ['focus', 'spotlight']) {
    const html = STYLES[s](QUOTES, boxFor(gw, 1), VIEW).html;
    assert.ok(!html.includes('w-big') && !html.includes('mk-dots') && html.includes('>AAPL<'), `${s} ${gw}x1`);
  }
  assert.ok(!STYLES.spotlight(MANY, boxFor(2, 2), VIEW).html.includes('mk-dots'), '20 dots do not fit 2 wide');
});

test('compare shows the first n symbols, and at most 6 lines', () => {
  const html = STYLES.compare(MANY, boxFor(3, 2), VIEW).html;
  const shown = [...html.matchAll(/>S(\d+)</g)].map((m) => +m[1]);
  assert.ok(shown.length >= 1 && shown.every((i) => i < shown.length), String(shown));
  const strip = [...STYLES.compare(MANY, boxFor(9, 2), VIEW).html.matchAll(/>S(\d+)</g)].map((m) => +m[1]);
  assert.ok(strip.every((i) => i < strip.length), String(strip));
  for (const [gw, gh] of [[4, 4], [12, 8]]) {
    const out = STYLES.compare(MANY, boxFor(gw, gh), VIEW);
    const svg = out.charts[0](600, 300);
    assert.ok((svg.match(/<circle/g) || []).length <= 12, 'at most 6 lines'); // two circles per line end
    assert.ok(!/>S([6-9]|1\d)</.test(out.html + svg), `${gw}x${gh} draws only S0-S5`);
  }
});

test('the CSS gives <b> in Markets a 600 weight', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../web/widgets/widgets.css', import.meta.url), 'utf8');
  assert.match(css, /\.mk b\s*\{\s*font-weight:\s*600;/);
});

test('rangeLabels: low/now/high only when a column is about 6 cells wide; the % column sizes to its content', () => {
  assert.doesNotMatch(STYLES.range(QUOTES, boxFor(4, 4), VIEW).html, /mk-rg-l/);
  const wide = STYLES.range(QUOTES, boxFor(8, 4), VIEW).html;
  assert.match(wide, /mk-rg-l/);
  assert.match(wide, /minmax\(0,1fr\) auto/);
});

test('idPrefix: two widgets rendering the same style share no gradient id', () => {
  const all = (out) => out.html + out.charts.map((c) => c(200, 80)).join('');
  const ids = (txt) => new Set([...txt.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  let seen = 0;
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const a = all(STYLES[s](QUOTES, boxFor(gw, gh), { ...VIEW, idPrefix: 'a-' })), ia = ids(a);
    const ib = ids(all(STYLES[s](QUOTES, boxFor(gw, gh), { ...VIEW, idPrefix: 'b-' })));
    seen += ia.size;
    for (const id of ia) assert.ok(!ib.has(id), `${s} ${gw}x${gh}: ${id}`);
    for (const [, ref] of a.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ia.has(ref), `${s} ${gw}x${gh}: url(#${ref})`);
  }
  assert.ok(seen > 0);
});

test('symbols fit: List, Compare and Range size the symbol column to the longest symbol, at 2vmin or more', () => {
  for (const [name, gw, gh] of [['list', 4, 4], ['list', 9, 2], ['range', 4, 4], ['range', 2, 8], ['compare', 3, 4], ['compare', 4, 2]]) {
    const html = STYLES[name](QUOTES, boxFor(gw, gh), VIEW).html, where = `${name} ${gw}x${gh}`;
    const fs = +html.match(/mk-sym mk-ell" style="font-size:([\d.]+)vmin/)[1];
    assert.ok(fs >= 2, where);
    const col = html.match(/grid-template-columns:([\d.]+)vmin/);
    if (col) assert.ok(+col[1] >= textW('BTC-USD', fs), where);
  }
});

test('a 9x2 List strip keeps all 6 symbols in 3 columns, with plain % when pills would cost a column', () => {
  assert.equal((STYLES.list(QUOTES, boxFor(9, 2), VIEW).html.match(/class="mk-li"/g) || []).length, 6);
  const wide = [...QUOTES.slice(0, 5), mk('^GSPC', 'S&P 500', 7344.73, 0.65, 7)]; // the widest price of the tablet test
  const html = STYLES.list(wide, boxFor(9, 2), VIEW).html;
  assert.equal((html.match(/class="mk-li"/g) || []).length, 6);
  assert.ok(!html.includes('mk-pill'));
});

test('focus at 4x2: figures beside the chart, as in a strip', () => {
  assert.match(STYLES.focus(QUOTES, boxFor(4, 2), VIEW).html, /font-size:5\.4vmin/);
});

test('range at 2 wide: the symbol sits over the bar and %, so the row never overflows', () => {
  const html = STYLES.range(QUOTES, boxFor(2, 8), VIEW).html;
  assert.match(html, /grid-column:1\/-1/);
  assert.doesNotMatch(STYLES.range(QUOTES, boxFor(4, 4), VIEW).html, /grid-column:1\/-1/);
});

test('compare: one clock for all, a blank where a market was closed, % from the first point in the window', () => {
  const at = (iso) => Date.parse(iso) / 1000, Q = 9e5 / 1000;
  const run = (from, to) => { const t = []; for (let x = at(from); x <= at(to); x += Q) t.push(x); return t; };
  // BTC trades the whole 24 h; AAPL has a session before the window, then 16:00–21:00 and 14:30–16:00 inside it.
  const btcT = run('2026-12-01T16:00Z', '2026-12-02T16:00Z');
  const aaplT = [...run('2026-11-30T14:30Z', '2026-11-30T21:00Z'), ...run('2026-12-01T16:00Z', '2026-12-01T21:00Z'), ...run('2026-12-02T14:30Z', '2026-12-02T16:00Z')];
  const btc = { ...QUOTES[3], series: btcT.map((_, i) => 200 - 10 * i / (btcT.length - 1)), times: btcT, changePercent: 9 };
  const aaplIn = aaplT.filter((t) => t >= at('2026-12-01T16:00Z')).length;
  const aapl = { ...QUOTES[0], series: aaplT.map((_, i) => (i < aaplT.length - aaplIn ? 50 : 100 + 10 * (i - (aaplT.length - aaplIn)) / (aaplIn - 1))), times: aaplT };
  const none = { ...QUOTES[2], times: QUOTES[2].times.map((t) => t - 3 * 86400) }; // only points days ago
  const out = STYLES.compare([btc, aapl, none], boxFor(8, 4), VIEW);
  const svg = out.charts[0](600, 300);
  clean(out, 'compare 8x4');
  const d = (col) => svg.match(new RegExp(`<path d="([^"]+)" fill="none" stroke="${col}"`))[1];
  const btcD = d('#64d2ff'), aaplD = d('#ffd60a');
  assert.equal((btcD.match(/M/g) || []).length, 1, 'BTC is one line');
  assert.equal((aaplD.match(/M/g) || []).length, 2, 'AAPL breaks over the night');
  assert.equal((svg.match(/stroke="#ffd60a" stroke-opacity="\.45"[^>]*stroke-dasharray/g) || []).length, 1, 'a dotted link bridges the AAPL night');
  assert.ok(!/stroke="#64d2ff" stroke-opacity="\.45"/.test(svg), 'no link on the unbroken BTC line');
  assert.equal(btcD.match(/^M([\d.]+)/)[1], aaplD.match(/^M([\d.]+)/)[1], 'both start at 16:00 on the same x');
  assert.match(svg, />AAPL<\/text><text[^>]*>\+10\.00%</, 'AAPL from its first point in the window, not the old session');
  assert.match(svg, />BTC-USD<\/text><text[^>]*>−5\.00%</);
  assert.match(svg, />QQQ<\/text><text[^>]*>—</, 'no point in the window');
  assert.match(out.html, /Last 24 hours/);
  // Small cells: bars of the same %.
  const bars = STYLES.compare([btc, aapl, none], boxFor(3, 4), VIEW).html;
  assert.match(bars, /\+10\.00%/); assert.match(bars, /−5\.00%/); assert.match(bars, />—</);
  assert.match(STYLES.compare([btc], boxFor(8, 4), { ...VIEW, period: '1y' }).html, /Last 12 months/);
});

test('compare: a daily line keeps a weekend across a clock change, and breaks over a holiday', () => {
  const day = 864e5, days = [];
  // Weekdays of the last 30 days at 14:30 UTC, at 13:30 before the clock change one Monday ago.
  const change = NOW - 9 * day;
  for (let t = NOW - 29 * day; t <= NOW; t += day) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 === 0) continue;
    days.push(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), t < change ? 13 : 14, 30) / 1000);
  }
  const q = (times) => ({ ...QUOTES[0], series: times.map((_, i) => 100 + i), times });
  const paths = (times) => STYLES.compare([q(times)], boxFor(8, 4), { ...VIEW, period: '1mo' }).charts[0](600, 300)
    .match(/<path d="([^"]+)" fill="none"/)[1].match(/M/g).length;
  assert.equal(paths(days), 1);
  const monday = days.findIndex((t, i) => i > 0 && new Date(t * 1000).getUTCDay() === 1);
  assert.equal(paths(days.filter((_, i) => i !== monday)), 2, 'a Monday holiday: Fri → Tue is 4 days');
});

test('compare: a long symbol and its % never overlap at the line ends', () => {
  const box = boxFor(8, 3), u = box.u;
  const svg = STYLES.compare([mk('ASTER36341-USD', 'Aster', 0.47, -13.93, 1), mk('BTC-USD', 'Bitcoin', 59754, -1.75, 2)], box, VIEW).charts[0](box.w, box.h * 0.7);
  const m = svg.match(/<text x="([\d.]+)"[^>]*>ASTER-USD<\/text><text x="([\d.]+)"[^>]*>([^<]+)</);
  assert.ok(m, 'the label reads ASTER-USD');
  assert.ok(+m[1] + textW('ASTER-USD', 2) * u <= +m[2] - textW(m[3], 2) * u, `${m[1]} ${m[2]} ${m[3]}`);
});

test('compare: line-end labels stay inside the chart when every line ends at the bottom', () => {
  const box = boxFor(8, 3), ch = box.h * 0.7;
  const down = ['A', 'B', 'C', 'D', 'E'].map((s, k) => {
    const q = mk(s + '-USD', s, 100, -20, k);
    return { ...q, series: q.series.map((v, i) => v * (1 - i / 39 * 0.25)) }; // all fall together to the bottom
  });
  const ys = [...STYLES.compare(down, box, VIEW).charts[0](box.w, ch).matchAll(/<text x="[\d.]+" y="([\d.-]+)"[^>]*>[A-E]-USD</g)].map((m) => +m[1]);
  assert.equal(ys.length, 5);
  for (const y of ys) assert.ok(y > 0 && y <= ch, `label at y=${y}, chart ${ch} high`);
});

test('spotlight: in a banner the curve runs the full width and rises higher, fading out under the figures', () => {
  const html = (gw, gh) => STYLES.spotlight(QUOTES, boxFor(gw, gh), VIEW).html;
  const curve = (gw, gh) => html(gw, gh).match(/mk-bleed[^"]*" style="height:(\d+)%/)[1];
  assert.equal(curve(12, 3), '66');
  assert.ok(html(12, 3).includes('mask-image'));
  assert.equal(curve(12, 4), '50');
  assert.equal(curve(4, 3), '42');
  assert.ok(!html(12, 4).includes('mask-image'));
});

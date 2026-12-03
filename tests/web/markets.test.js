import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupResults, parseSymbols, formatPrice, formatChange } from '../../web/widgets/markets/format.js';

test('symbols are split, uppercased and deduplicated', () => {
  assert.deepEqual(parseSymbols('aapl, SPY  qqq,aapl'), ['AAPL', 'SPY', 'QQQ']);
  assert.deepEqual(parseSymbols(''), []);
  assert.deepEqual(parseSymbols(undefined), []);
});

test('prices', () => {
  assert.equal(formatPrice(189.5, 'USD'), '$189.50');
  assert.equal(formatPrice(712.3, 'EUR'), '712.30 €');
  assert.equal(formatPrice(64000, 'USD'), '$64,000');
  assert.equal(formatPrice(712.3, 'GBp'), '712.30 GBp');
});

test('changes', () => {
  assert.deepEqual(formatChange(1.234, 0.65), { text: '+1.23 (+0.65%)', dir: 'up' });
  assert.deepEqual(formatChange(-2, -1.5), { text: '−2.00 (−1.50%)', dir: 'down' });
  assert.deepEqual(formatChange(0, 0), { text: '0.00 (0.00%)', dir: 'flat' });
  assert.deepEqual(formatChange(null, null), { text: '—', dir: 'flat' });
});

test('groupsFailedSymbols', () => {
  const ok = { symbol: 'AAPL', price: 1 };
  const bad = { symbol: 'NOPE123', error: 'No data found' };
  assert.deepEqual(groupResults([ok, bad]), { rows: [ok], failed: ['NOPE123'] });
  assert.deepEqual(groupResults([]), { rows: [], failed: [] });
});

import { esc, withPrice, dayRange, linePath, fitGrid, tint, cells, boxFor, periodLabel, shortSym } from '../../web/widgets/markets/draw.js';

test('draw: esc, withPrice', () => {
  assert.equal(esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
  assert.deepEqual(withPrice([1, 2], 3), [1, 2, 3]);
  assert.deepEqual(withPrice([], 5), [5, 5]);
  assert.deepEqual(withPrice([1, 2], null), [1, 2]);
});

test('draw: dayRange', () => {
  const r = dayRange({ series: [10, 8, 12], price: 11 });
  assert.deepEqual([r.lo, r.hi, r.open, r.now, r.at(11)], [8, 12, 10, 11, 75]);
  assert.equal(dayRange({ series: [5, 5], price: 5 }).at(5), 50);
});

test('draw: linePath never outputs NaN', () => {
  for (const v of [[], [5], [3, 3, 3], [1, 2, 3]]) {
    const { svg } = linePath(v, 100, 40, { area: 0.3, base: 2, dot: 3, id: 'x' });
    assert.ok(!svg.includes('NaN'), JSON.stringify(v));
  }
  assert.ok(linePath([1, 2, 3], 100, 40, { area: 0.3, id: 'g1' }).svg.includes('id="g1"'));
});

test('draw: linePath padY keeps the extremes off the top and bottom, the ends on the sides', () => {
  const { pts } = linePath([1, 3, 2], 100, 40, { pad: 0, padY: 6 });
  assert.deepEqual(pts.map((p) => p[0]), [0, 50, 100]);
  assert.deepEqual(pts.map((p) => p[1]), [34, 6, 20]);
});

test('draw: fitGrid fills the box with tiles above the minimum', () => {
  for (const [gw, gh] of [[4, 4], [8, 4], [9, 2]]) {
    const { w, h, u } = boxFor(gw, gh);
    const f = fitGrid(6, w, h, u, 1.33, 10, 7.5);
    assert.equal(f.c * f.r, f.n);
    assert.ok(f.tw >= 10 * u && f.th >= 7.5 * u);
  }
  const { w, h, u } = boxFor(8, 4);
  assert.ok(fitGrid(2, w, h, u, 1.33, 10, 7.5).n <= 2);
  assert.deepEqual(fitGrid(6, 10, 10, 8, 1.33, 10, 7.5), { n: 1, c: 1, r: 1, tw: 10, th: 10 });
});

test('draw: tint, cells round-trip, periodLabel', () => {
  assert.deepEqual([0.5, 1, 2, 2.1, -3].map(tint), [0.2, 0.34, 0.34, 0.5, 0.5]);
  for (let gw = 1; gw <= 12; gw++) for (let gh = 1; gh <= 8; gh++) assert.deepEqual(cells(boxFor(gw, gh)), { gw, gh });
  assert.equal(periodLabel('1mo', 'tiles'), 'This month');
  assert.equal(periodLabel('1d', 'suffix'), ' today');
  assert.equal(periodLabel('5d', 'range'), 'Week range');
  assert.equal(periodLabel('1y', 'compare'), 'This year');
});

test('shortSym drops the number Yahoo adds to newer coins, and nothing else', () => {
  assert.equal(shortSym('HYPE32196-USD'), 'HYPE-USD');
  assert.equal(shortSym('ASTER36341-USD'), 'ASTER-USD');
  for (const s of ['BTC-USD', 'BRK-B', '^GSPC', 'EURUSD=X', 'MC.PA', 'SAP.DE']) assert.equal(shortSym(s), s);
});

test('swipeStep: a sideways swipe of 40 px or more moves one asset, anything else none', async () => {
  const { swipeStep } = await import('../../web/widgets/markets/widget.js');
  assert.equal(swipeStep(-120, 10), 1); // to the left: the next one
  assert.equal(swipeStep(90, -20), -1); // to the right: the previous one
  assert.equal(swipeStep(-39, 0), 0); // a tap or a small slip
  assert.equal(swipeStep(-60, 80), 0); // more up or down than sideways
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupResults, parseSymbols, formatPrice, formatChange, sparklinePoints } from '../../web/widgets/markets/format.js';

test('symbols are split, uppercased and deduplicated', () => {
  assert.deepEqual(parseSymbols('aapl, SPY  qqq,aapl'), ['AAPL', 'SPY', 'QQQ']);
  assert.deepEqual(parseSymbols(''), []);
  assert.deepEqual(parseSymbols(undefined), []);
});

test('prices', () => {
  assert.equal(formatPrice(189.5, 'USD'), '$189.50');
  assert.equal(formatPrice(712.3, 'EUR'), '712.30 €');
  assert.equal(formatPrice(64000, 'USD'), '$64,000.00');
  assert.equal(formatPrice(712.3, 'GBp'), '712.30 GBp');
});

test('changes', () => {
  assert.deepEqual(formatChange(1.234, 0.65), { text: '+1.23 (+0.65%)', dir: 'up' });
  assert.deepEqual(formatChange(-2, -1.5), { text: '−2.00 (−1.50%)', dir: 'down' });
  assert.deepEqual(formatChange(0, 0), { text: '0.00 (0.00%)', dir: 'flat' });
  assert.deepEqual(formatChange(null, null), { text: '—', dir: 'flat' });
});

test('sparkline', () => {
  assert.equal(sparklinePoints([1, 2, 3], 100, 10), '0,10 50,5 100,0');
  assert.equal(sparklinePoints([4], 100, 10), '0,5 100,5');
  assert.equal(sparklinePoints([2, 2], 100, 10), '0,5 100,5');
  assert.equal(sparklinePoints([], 100, 10), '');
});

test('groupsFailedSymbols', () => {
  const ok = { symbol: 'AAPL', price: 1 };
  const bad = { symbol: 'NOPE123', error: 'No data found' };
  assert.deepEqual(groupResults([ok, bad]), { rows: [ok], failed: ['NOPE123'] });
  assert.deepEqual(groupResults([]), { rows: [], failed: [] });
});

import { esc, withPrice, pctSeries, dayRange, linePath, fitGrid, tint, cells, boxFor, periodLabel } from '../../web/widgets/markets/draw.js';

test('draw: esc, withPrice, pctSeries', () => {
  assert.equal(esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
  assert.deepEqual(withPrice([1, 2], 3), [1, 2, 3]);
  assert.deepEqual(withPrice([], 5), [5, 5]);
  assert.deepEqual(withPrice([1, 2], null), [1, 2]);
  assert.deepEqual(pctSeries({ series: [100, 101], price: 102, previousClose: 100 }), [0, 1, 2]);
  assert.deepEqual(pctSeries({ series: [50, 55], price: 60, previousClose: null }), [0, 10, 20]);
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

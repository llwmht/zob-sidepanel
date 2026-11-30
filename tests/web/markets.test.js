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

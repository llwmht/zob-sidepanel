import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSymbols, joinSymbols, addSymbol, removeSymbol, exactMatch, describe, typedSymbol, MAX_SYMBOLS } from '../../web/editor/symbol-search.js';
import { parseSymbols } from '../../web/widgets/markets/format.js';

test('splitSymbols parses like the widget, joinSymbols round-trips', () => {
  const text = 'aapl, SPY  btc-usd,,mc.pa aapl';
  assert.deepEqual(splitSymbols(text), parseSymbols(text));
  assert.deepEqual(splitSymbols(text), ['AAPL', 'SPY', 'BTC-USD', 'MC.PA']);
  assert.deepEqual(splitSymbols(''), []);
  assert.equal(joinSymbols(['AAPL', 'MC.PA']), 'AAPL, MC.PA');
  assert.deepEqual(splitSymbols(joinSymbols(['AAPL', 'MC.PA'])), ['AAPL', 'MC.PA']);
});

test('addSymbol appends uppercased, keeps order, no duplicates, respects max', () => {
  assert.deepEqual(addSymbol(['AAPL'], ' mc.pa '), ['AAPL', 'MC.PA']);
  const list = ['AAPL'];
  assert.equal(addSymbol(list, 'aapl'), list);
  assert.equal(addSymbol(list, '  '), list);
  const full = Array.from({ length: MAX_SYMBOLS }, (_, i) => 'S' + i);
  assert.equal(addSymbol(full, 'NEW'), full);
  assert.deepEqual(addSymbol(['A'], 'B', 2), ['A', 'B']);
  assert.deepEqual(addSymbol(['A', 'B'], 'C', 2), ['A', 'B']);
  assert.equal(MAX_SYMBOLS, 20);
});

test('removeSymbol keeps the others in order', () => {
  assert.deepEqual(removeSymbol(['AAPL', 'SPY', 'QQQ'], 'SPY'), ['AAPL', 'QQQ']);
  assert.deepEqual(removeSymbol(['AAPL'], 'NOPE'), ['AAPL']);
});

test('exactMatch ignores case, describe joins name and exchange', () => {
  const r = [{ symbol: 'LVMUY', name: 'LVMH', exchange: 'OTC Markets' }, { symbol: 'MC.PA', name: 'LVMH', exchange: 'Paris' }];
  assert.equal(exactMatch(r, ' mc.pa'), r[1]);
  assert.equal(exactMatch(r, 'MC'), null);
  assert.equal(describe(r[1]), 'LVMH · Paris');
  assert.equal(describe({ symbol: 'X', name: '', exchange: 'NYSE' }), 'NYSE');
});

test('typedSymbol: what Enter adds without a search hit, by the app symbol rule', () => {
  assert.equal(typedSymbol(' mc.pa '), 'MC.PA');
  assert.equal(typedSymbol('^gspc'), '^GSPC');
  assert.equal(typedSymbol('eurusd=x'), 'EURUSD=X');
  assert.equal(typedSymbol('brk-b'), 'BRK-B');
  for (const bad of ['', '   ', 'apple inc', 'A'.repeat(21), 'AAPL,SPY', 'é']) assert.equal(typedSymbol(bad), null, bad);
});

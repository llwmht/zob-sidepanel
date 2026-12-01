import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCities, joinCities, findCity, matchCities, utcOffset } from '../../web/editor/city-search.js';
import { addItem } from '../../web/editor/chip-list.js';
import { plain } from '../../web/widgets/clock/time.js';

test('splitCities splits on commas like the widget, joinCities round-trips', () => {
  assert.deepEqual(splitCities(' London,New York ,, Tokyo '), ['London', 'New York', 'Tokyo']);
  assert.deepEqual(splitCities(''), []);
  assert.equal(joinCities(['London', 'São Paulo']), 'London, São Paulo');
});

test('findCity ignores case and accents, unknown is null', () => {
  assert.deepEqual(findCity('sao paulo'), ['São Paulo', 'America/Sao_Paulo']);
  assert.deepEqual(findCity(' TOKYO '), ['Tokyo', 'Asia/Tokyo']);
  assert.equal(findCity('Atlantis'), null);
});

test('matchCities: contains, prefix matches first, accents optional', () => {
  assert.deepEqual(matchCities('sa').map(([n]) => n), ['San Francisco', 'São Paulo', 'Casablanca']);
  assert.deepEqual(matchCities('pa').map(([n]) => n).slice(0, 1), ['Paris']);
  assert.ok(matchCities('pa').some(([n]) => n === 'São Paulo'));
  assert.deepEqual(matchCities('  '), []);
  assert.deepEqual(matchCities('zzz'), []);
});

test('utcOffset names the offset at a date', () => {
  const jan = new Date(Date.UTC(2026, 0, 15, 12));
  assert.equal(utcOffset('Europe/London', jan), 'UTC');
  assert.equal(utcOffset('Europe/Paris', jan), 'UTC+1');
  assert.equal(utcOffset('Asia/Kolkata', jan), 'UTC+5:30');
  assert.equal(utcOffset('America/New_York', new Date(Date.UTC(2026, 6, 1))), 'UTC-4');
});

test('addItem with the accent-free key: no duplicates, order kept', () => {
  assert.deepEqual(addItem(['London'], 'São Paulo', Infinity, plain), ['London', 'São Paulo']);
  const list = ['Sao Paulo'];
  assert.equal(addItem(list, 'São Paulo', Infinity, plain), list);
  const two = ['A', 'B'];
  assert.equal(addItem(two, 'C', 2), two);
});

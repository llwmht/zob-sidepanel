import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICON_NAMES } from '../../web/shared/icons.js';
import { describeCode, KINDS } from '../../web/widgets/weather/weather-codes.js';

const text = (c) => describeCode(c).text;

test('WMO code groups', () => {
  assert.equal(text(0), 'Clear');
  assert.equal(text(1), 'Mostly clear');
  assert.equal(text(2), 'Partly cloudy');
  assert.equal(text(3), 'Cloudy');
  assert.equal(text(45), 'Fog');
  assert.equal(text(48), 'Fog');
  assert.equal(text(53), 'Drizzle');
  assert.equal(text(63), 'Rain');
  assert.equal(text(66), 'Freezing rain');
  assert.equal(text(73), 'Snow');
  assert.equal(text(81), 'Showers');
  assert.equal(text(86), 'Snow showers');
  assert.equal(text(95), 'Thunderstorm');
  assert.equal(text(99), 'Thunderstorm');
});

test('unknown codes', () => {
  assert.equal(text(4), 'Unknown');
  assert.equal(text(undefined), 'Unknown');
});

test('every description has an icon', () => {
  for (const c of [0, 1, 2, 3, 45, 51, 61, 66, 71, 80, 85, 95, 4]) assert.ok(ICON_NAMES.includes(describeCode(c).icon), c + ' maps to an icon name');
});

test('kind follows the code and day or night', () => {
  const k = (c, d) => describeCode(c, d).kind;
  assert.equal(k(0, true), 'sun'); assert.equal(k(0, false), 'night');
  assert.equal(k(2, true), 'partly'); assert.equal(k(1, false), 'partly-night');
  assert.equal(k(3), 'cloud'); assert.equal(k(45), 'fog'); assert.equal(k(55), 'drizzle');
  assert.equal(k(63), 'rain'); assert.equal(k(81), 'rain'); assert.equal(k(67), 'sleet');
  assert.equal(k(75), 'snow'); assert.equal(k(86), 'snow'); assert.equal(k(96), 'storm'); assert.equal(k(1234), 'cloud');
});
test('every kind draws an svg with no NaN', async () => {
  const { wxIcon, wxIconAt } = await import('../../web/widgets/weather/icons.js');
  for (const kind of KINDS) {
    assert.match(wxIcon(kind, 40), /^<svg[^>]*width="40"/);
    assert.doesNotMatch(wxIcon(kind, 40) + wxIconAt(kind, 1, 2, 30), /NaN|undefined/);
  }
});

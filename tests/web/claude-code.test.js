import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageStale, formatAge, formatTokens, pace, WINDOW_MS } from '../../web/widgets/claude-code/format.js';

const NOW = Date.parse('2026-11-30T12:00:00Z');
const ago = (s) => new Date(NOW - s * 1000).toISOString();

test('ages', () => {
  assert.equal(formatAge(59000), '<1 min');
  assert.equal(formatAge(180000), '3 min');
  assert.equal(formatAge(125 * 60000), '2 h');
});

test('usageStale per source', () => {
  assert.equal(usageStale({ source: 'hud', updatedAt: ago(60) }, NOW), false);
  assert.equal(usageStale({ source: 'hud', updatedAt: ago(700) }, NOW), true);
  assert.equal(usageStale({ source: 'probe', updatedAt: ago(2700) }, NOW), false);
  assert.equal(usageStale({ source: 'probe', updatedAt: ago(2701) }, NOW), true);
  assert.equal(usageStale({ source: 'tokens', updatedAt: ago(99999) }, NOW), false);
  assert.equal(usageStale({ source: 'hud', updatedAt: ago(1), stale: true }, NOW), true);
});

test('formatTokens', () => {
  assert.equal(formatTokens(850), '850');
  assert.equal(formatTokens(12345), '12 k');
  assert.equal(formatTokens(1234567), '1.2 M');
});

test('pace: time gone, the % at the reset and when 100 % is reached', () => {
  const H = 3600e3, week = WINDOW_MS.seven_day;
  const at = (percent, hoursLeft, ms = week) => pace({ percent, resetsAt: hoursLeft === null ? null : NOW + hoursLeft * H }, ms, NOW);
  assert.deepEqual(at(30, 84), { gone: 0.5, projected: 60, hitIn: 196 * H }); // half the week gone
  assert.deepEqual(at(80, 84), { gone: 0.5, projected: 160, hitIn: 21 * H });
  assert.deepEqual(at(50, 2.5, WINDOW_MS.five_hour), { gone: 0.5, projected: 100, hitIn: 2.5 * H });
  assert.deepEqual(at(0, 84), { gone: 0.5, projected: 0, hitIn: null });
  assert.equal(at(100, 84).hitIn, 0);
  assert.deepEqual(at(40, -1), { gone: 1, projected: 40, hitIn: 252 * H }); // the reset has passed
  assert.deepEqual(at(5, 168), { gone: 0, projected: null, hitIn: null }); // just reset: no pace yet
  assert.equal(at(5, 200).gone, 0);
  assert.equal(at(30, null), null);
});

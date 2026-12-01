import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageStale, formatAge, formatTokens } from '../../web/widgets/claude-code/format.js';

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
  assert.equal(usageStale({ source: 'probe', updatedAt: ago(700) }, NOW), false);
  assert.equal(usageStale({ source: 'probe', updatedAt: ago(1900) }, NOW), true);
  assert.equal(usageStale({ source: 'tokens', updatedAt: ago(99999) }, NOW), false);
  assert.equal(usageStale({ source: 'hud', updatedAt: ago(1), stale: true }, NOW), true);
});

test('formatTokens', () => {
  assert.equal(formatTokens(850), '850');
  assert.equal(formatTokens(12345), '12 k');
  assert.equal(formatTokens(1234567), '1.2 M');
});

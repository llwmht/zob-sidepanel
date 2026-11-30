import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortSessions, sessionLine, usageBar, usageStale, usageWindows, formatAge, formatTokens } from '../../web/widgets/claude-code/format.js';

const NOW = Date.parse('2026-11-30T12:00:00Z');
const ago = (s) => new Date(NOW - s * 1000).toISOString();

test('sessionLine states', () => {
  assert.deepEqual(sessionLine({ project: 'zob', state: 'permission', tool: 'Bash', detail: 'git push', since: ago(180) }, NOW),
    { dot: 'permission', title: 'zob', text: 'Permission: Bash', detail: 'git push', age: '3 min' });
  assert.deepEqual(sessionLine({ project: 'a', state: 'waiting', since: ago(10) }, NOW),
    { dot: 'waiting', title: 'a', text: 'Waiting for you', detail: '', age: '<1 min' });
  assert.equal(sessionLine({ project: 'a', state: 'working', since: ago(7500) }, NOW).text, 'Working…');
});

test('ages', () => {
  assert.equal(formatAge(59000), '<1 min');
  assert.equal(formatAge(180000), '3 min');
  assert.equal(formatAge(125 * 60000), '2 h');
});

test('usageBar labels and stale', () => {
  const at = (iso) => ({ percent: 42.4, resetsAt: iso });
  const soon = new Date(NOW + 3600000);
  const hhmm = String(soon.getHours()).padStart(2, '0') + ':' + String(soon.getMinutes()).padStart(2, '0');
  assert.deepEqual(usageBar(at(soon.toISOString()), NOW), { percent: 42, label: 'Resets ' + hhmm, stale: false });
  const far = new Date(NOW + 3 * 86400000);
  assert.equal(usageBar(at(far.toISOString()), NOW).label, 'Resets ' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][far.getDay()]);
  assert.equal(usageBar({ ...at(soon.toISOString()), stale: true }, NOW).stale, true);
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

test('usageBar without a reset time has an empty label', () => {
  assert.equal(usageBar({ percent: 10, resetsAt: null }, NOW).label, '');
  assert.equal(usageBar({ percent: 10 }, NOW).label, '');
  assert.equal(usageBar({ percent: 10, resetsAt: 'soon' }, NOW).label, '');
});

test('usageWindows skips a missing window', () => {
  const w = { percent: 5, resetsAt: null };
  assert.deepEqual(usageWindows({ fiveHour: w, sevenDay: null }), [['5-hour', w]]);
  assert.deepEqual(usageWindows({ fiveHour: null, sevenDay: w }), [['Week', w]]);
  assert.deepEqual(usageWindows({ fiveHour: w, sevenDay: w }), [['5-hour', w], ['Week', w]]);
});

test('permissionSessionsFirst', () => {
  const s = [{ project: 'a', state: 'working' }, { project: 'b', state: 'permission' }, { project: 'c', state: 'waiting' }, { project: 'd', state: 'permission' }];
  assert.deepEqual(sortSessions(s).map((x) => x.project), ['b', 'd', 'a', 'c']);
  assert.deepEqual(s.map((x) => x.project), ['a', 'b', 'c', 'd']);
});

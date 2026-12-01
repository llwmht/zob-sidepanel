import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWhen, formatWhen } from '../../web/editor/when-picker.js';
import { parseCountdown } from '../../web/widgets/clock/time.js';

const now = new Date(2026, 11, 1, 10, 0); // Tue 1 Dec 2026

test('parseWhen reads weekly and once strings', () => {
  assert.deepEqual(parseWhen('Fri 18:00', now), { mode: 'weekly', day: 'Fri', date: '2026-12-04', time: '18:00' });
  assert.deepEqual(parseWhen('monday 7:05', now), { mode: 'weekly', day: 'Mon', date: '2026-12-07', time: '07:05' });
  assert.deepEqual(parseWhen(' 2026-12-24 9:30 ', now), { mode: 'once', day: 'Thu', date: '2026-12-24', time: '09:30' });
  assert.deepEqual(parseWhen('2026-12-24T18:00', now).mode, 'once');
  assert.equal(parseWhen('2026-12-27 18:00', now).day, 'Sun');
});

test('parseWhen: garbage and impossible values give Fri 18:00, weekly', () => {
  const dflt = { mode: 'weekly', day: 'Fri', date: '2026-12-04', time: '18:00' };
  for (const bad of ['', null, undefined, 'soon', 'Fri 25:00', 'Xyz 10:00', '2026-02-30 10:00', '2026-12-24']) {
    assert.deepEqual(parseWhen(bad, now), dflt, String(bad));
  }
});

test('formatWhen writes what parseCountdown reads, and round-trips', () => {
  assert.equal(formatWhen({ mode: 'weekly', day: 'Sat', date: '2026-12-01', time: '09:00' }), 'Sat 09:00');
  assert.equal(formatWhen({ mode: 'once', day: 'Fri', date: '2027-01-01', time: '00:00' }), '2027-01-01 00:00');
  for (const s of ['Fri 18:00', 'Sun 23:59', '2027-01-01 00:00', 'wed 7:00', '2026-12-24 9:30']) {
    const again = formatWhen(parseWhen(s, now));
    assert.equal(parseCountdown(again, now).at.getTime(), parseCountdown(s, now).at.getTime(), s);
    assert.equal(formatWhen(parseWhen(again, now)), again);
  }
});

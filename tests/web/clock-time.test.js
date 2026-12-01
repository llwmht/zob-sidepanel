import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoWeek, dayOfYear, sunTimes, moonPhase, inWords, CITIES, cityTime, parseCountdown, progress } from '../../web/widgets/clock/time.js';

test('isoWeek and dayOfYear at year ends', () => {
  assert.equal(isoWeek(new Date(2026, 11, 31)), 53); assert.equal(isoWeek(new Date(2027, 0, 1)), 53);
  assert.equal(isoWeek(new Date(2027, 0, 4)), 1); assert.equal(dayOfYear(new Date(2028, 11, 31)), 366);
});
test('sunTimes for Paris within 3 minutes; polar null', () => {
  const near = (m, hh, mm) => assert.ok(Math.abs(m - (hh * 60 + mm)) <= 3, `${m} vs ${hh}:${mm}`);
  const dec = sunTimes(new Date('2026-12-01T12:00:00+01:00'), 48.8566, 2.3522, 60); near(dec.rise, 8, 22); near(dec.set, 16, 56);
  const jun = sunTimes(new Date('2026-06-21T12:00:00+02:00'), 48.8566, 2.3522, 120); near(jun.rise, 5, 47); near(jun.set, 21, 58);
  // Far from its meridian (Paris time at 150°E) the times wrap into 0–1440.
  const far = sunTimes(new Date('2026-12-01T12:00:00Z'), 48.8566, 150, 60); assert.ok(far.rise >= 0 && far.set < 1440);
  assert.equal(sunTimes(new Date('2026-06-21T12:00:00Z'), 78.2, 15.6), null);
  assert.equal(sunTimes(new Date('2026-12-21T12:00:00Z'), 78.2, 15.6), null);
});
test('moon phase near a known full moon (2026-12-24)', () => {
  // Full moon 2026-12-24 01:28 UTC (USNO / moongiant / Sky at Night).
  const m = moonPhase(new Date('2026-12-24T01:28:00Z')); assert.equal(m.name, 'Full moon'); assert.ok(m.lit > 0.97);
});
test('inWords', () => {
  const at = (h, mi) => inWords(new Date(2026, 0, 1, h, mi)).join(' ');
  assert.equal(at(10, 0), "It's ten o'clock"); assert.equal(at(10, 15), "It's quarter past ten");
  assert.equal(at(10, 30), "It's half past ten"); assert.equal(at(10, 45), "It's quarter to eleven"); assert.equal(at(23, 58), "It's twelve o'clock");
});
test('cityTime with daylight saving', () => {
  // 2026-03-10: New York is on EDT (UTC-4), Paris still CET (UTC+1): 5 h apart.
  const d = new Date('2026-03-10T12:00:00Z');
  assert.equal(cityTime('new york', d).minutes, 8 * 60); assert.equal(cityTime('Nowhere', d), null);
  assert.equal(cityTime('new york', d).name, 'New York');
  assert.ok(CITIES.length >= 35 && CITIES.every(([n, z]) => n && z));
});
test('parseCountdown', () => {
  const now = new Date(2026, 11, 1, 10, 20); // Tue
  assert.deepEqual(parseCountdown('Fri 18:00', now).at, new Date(2026, 11, 4, 18, 0));
  assert.equal(parseCountdown('2026-12-25 08:00', now).weekly, false);
  assert.equal(parseCountdown('nonsense', now), null);
  assert.deepEqual(parseCountdown('Tue 10:20', now).at, new Date(2026, 11, 1, 10, 20)); // exact minute: now
  assert.deepEqual(parseCountdown('Tue 10:19', now).at, new Date(2026, 11, 8, 10, 19)); // passed: next week
  assert.equal(parseCountdown('2026-13-01 08:00', now), null);
});
test('progress fractions', () => {
  const p = progress(new Date(2026, 0, 1, 12, 0)); // Thu noon
  assert.equal(p.day, 0.5); assert.ok(Math.abs(p.week - 3.5 / 7) < 1e-9);
  assert.ok(Math.abs(p.month - 0.5 / 31) < 1e-9); assert.ok(Math.abs(p.year - 0.5 / 365) < 1e-9);
});

test('cityTime ignores accents', () => {
  assert.equal(cityTime('sao paulo', new Date('2026-12-01T12:00:00Z')).name, 'São Paulo');
  assert.equal(cityTime('SÃO PAULO ', new Date('2026-12-01T12:00:00Z')).name, 'São Paulo');
});

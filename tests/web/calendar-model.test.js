process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowFor, addDays, calendarsOf, merge, dayEvents, lanes, untilLabel, COLORS } from '../../web/widgets/calendar/model.js';

const at = (d, h = 0, mi = 0) => new Date(2026, 10, d, h, mi).getTime(); // November 2026

test('windowStartsMonday', () => {
  const w = windowFor(new Date(2026, 11, 3, 14).getTime());
  assert.equal(w.from, new Date(2026, 10, 30).getTime());
  assert.equal(w.to, new Date(2026, 11, 18).getTime());
});
test('addDaysAcrossDst', () => {
  assert.equal(addDays(new Date(2026, 9, 24).getTime(), 1), new Date(2026, 9, 25).getTime());
});
test('calendarsOfSkipsEmptyAndNamesByHost', () => {
  const c = calendarsOf({ cal1Url: 'https://a.test/x.ics', cal1Name: 'Work', cal1Color: 'teal', cal2Url: '', cal3Url: 'webcal://p01-caldav.icloud.com/abc', cal3Name: '', cal3Color: 'nope' });
  assert.deepEqual(c, [
    { url: 'https://a.test/x.ics', name: 'Work', color: COLORS.teal },
    { url: 'webcal://p01-caldav.icloud.com/abc', name: 'p01-caldav.icloud.com', color: COLORS.amber },
  ]);
});
test('calendarsOfNeverNamesByLink: a host, else "Calendar N" (its slot)', () => {
  const c = calendarsOf({ cal2Url: 'p01-caldav.icloud.com/private-SECRET?token=x', cal3Url: 'file:///private-SECRET', cal4Url: 'webcal://p02.example.com/private-SECRET' });
  assert.deepEqual(c.map((x) => x.name), ['Calendar 2', 'Calendar 3', 'p02.example.com']);
});
const cals = [{ name: 'Work', color: '#1' }, { name: 'Perso', color: '#2' }, { name: 'Z', color: '#3' }];
test('mergeNotesAndErrors', () => {
  const ev = { start: 5, end: 9, allDay: false, title: 'T' };
  const m = merge([{ events: [ev], skipped: 2, fetchedAt: 1 }, { error: 'Offline' }, { loading: true }], cals, 10);
  assert.deepEqual(m.notes, ['Work: 2 events may be missing', 'Perso: Offline']);
  assert.equal(m.loading, true); assert.equal(m.error, null);
  assert.deepEqual(m.events, [{ ...ev, location: '', color: '#1' }]);
  assert.equal(merge([{ events: [ev], skipped: 1 }], cals, 10).notes[0], 'Work: 1 event may be missing');
  assert.equal(merge([{ error: 'Offline' }, { error: 'X' }], cals, 10).error, 'Offline');
  assert.equal(merge([{ error: 'Offline', events: [ev] }], cals, 10).error, null);
});
test('ageMin', () => {
  assert.equal(merge([{ events: [], fetchedAt: 0 }], cals, 90 * 60000).ageMin, 90);
  assert.equal(merge([{ events: [], fetchedAt: 0 }], cals, 50 * 60000).ageMin, null);
});
test('overMidnightOnBothDays', () => {
  const e = { start: at(6, 23), end: at(7, 1), allDay: false };
  assert.equal(dayEvents([e], at(6)).length, 1);
  assert.equal(dayEvents([e], at(7)).length, 1);
  assert.equal(dayEvents([e], at(8)).length, 0);
  const ad = { start: at(6, 12), end: at(6, 13), allDay: true };
  assert.equal(dayEvents([e, ad], at(6))[0], ad);
});
test('lanesSideBySide', () => {
  const t = [[10, 11], [10.5, 12], [13, 14]].map(([a, b]) => ({ start: at(6) + a * 36e5, end: at(6) + b * 36e5 }));
  assert.deepEqual(lanes(t).map((l) => l.cols), [2, 2, 1]);
  assert.deepEqual(lanes(t).map((l) => l.col), [0, 1, 0]);
});
test('untilLabel', () => {
  const now = at(6, 9);
  assert.equal(untilLabel(now + 47 * 60000, now + 9e6, now), 'in 47 min');
  assert.equal(untilLabel(now - 1000, now + 9e6, now), 'now');
  assert.equal(untilLabel(now + 90 * 60000, now + 9e6, now), 'in 1 h 30 min');
  assert.equal(untilLabel(now + 2 * 36e5, now + 4 * 36e5, now), 'in 2 h');
  assert.equal(untilLabel(now + 3 * 36e5, now + 4 * 36e5, now), 'in 3 h');
  assert.equal(untilLabel(now + 3 * 36e5 + 50 * 60000, now + 5 * 36e5, now), 'in 3 h');
  assert.equal(untilLabel(now + 12 * 36e5 + 59 * 60000, now + 14 * 36e5, now), 'in 12 h');
  assert.equal(untilLabel(now + 13 * 36e5, now + 14 * 36e5, now), '');
  assert.equal(untilLabel(now - 9e6, now - 1000, now), '');
});
test('colorsMatchManifest: the four colour choices are COLORS, red included', async () => {
  const { readFile } = await import('node:fs/promises');
  const man = JSON.parse(await readFile(new URL('../../web/widgets/calendar/manifest.json', import.meta.url), 'utf8'));
  for (let n = 1; n <= 4; n++) assert.deepEqual(man.settings[`cal${n}Color`].options.map((o) => o[0]), Object.keys(COLORS), `cal${n}Color`);
  assert.equal(COLORS.red, '#ef5350');
  assert.equal(calendarsOf({ cal1Url: 'https://a.test/x.ics', cal1Color: 'red' })[0].color, '#ef5350');
});

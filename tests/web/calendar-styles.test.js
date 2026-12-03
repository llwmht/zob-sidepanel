process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, STYLE_NAMES } from '../../web/widgets/calendar/styles.js';
import { merge } from '../../web/widgets/calendar/model.js';
import { boxFor } from '../../web/widgets/draw.js';

const at = (d, h = 0, mi = 0) => (d >= 30 ? new Date(2026, 10, d, h, mi) : new Date(2026, 11, d, h, mi)).getTime();
const NOW = at(3, 9, 13); // Thu 3 Dec 2026, 09:13
const VIEW = { now: NOW };
const ev = (title, start, end, location = '', allDay = false) => ({ start, end, allDay, title, location });
const CALS = [{ name: 'Home', color: '#f06292' }, { name: 'Personal', color: '#4fa3ff' }, { name: 'Work', color: '#ffb74d' }];
// The sample week, plus a finished event today, an over-midnight one and an overlapping pair. Tuesday 8 is empty.
const ROWS = [
  { fetchedAt: NOW, skipped: 0, events: [
    ev('Night train', at(1, 23), at(2, 1)), ev('Cinema', at(2, 20, 30), at(2, 22, 30), 'Gaumont'),
    ev("Dinner at Léa's", at(4, 20), at(4, 23), 'Lyon'), ev('Weekend in Annecy', at(5), at(7), '', true),
  ] },
  { fetchedAt: NOW, skipped: 0, events: [
    ev('Football', at(1, 19), at(1, 20, 30), 'City stadium'), ev('Breakfast', at(3, 7, 30), at(3, 8, 15)), ev('Dentist', at(3, 18), at(3, 18, 45)),
  ] },
  { fetchedAt: NOW, skipped: 0, events: [
    ev('Team sync', at(30, 9, 30), at(30, 10, 15), 'Meet'), ev('Sprint review', at(2, 14), at(2, 15)), ev('Call Martin', at(2, 14, 30), at(2, 15, 30)),
    ev('Client Durand', at(3, 10), at(3, 11), 'Office'), ev('Team sync', at(7, 9, 30), at(7, 10, 15), 'Meet'), ev('Sprint review', at(9, 14), at(9, 15)),
  ] },
];
const BUSY = merge(ROWS, CALS, NOW);
const EMPTY = merge([{ events: [], fetchedAt: NOW }], CALS, NOW);
const STATES = {
  busy: BUSY,
  empty: EMPTY,
  notes: { ...BUSY, notes: ['Work: Offline'] },
  loading: { ...EMPTY, loading: true },
  error: { ...EMPTY, notes: ['Work: Offline'], error: 'Offline' },
};
const SIZES = [[4, 2], [6, 3], [8, 4], [12, 4], [6, 6], [12, 8]];
const B84 = boxFor(8, 4);

test('STYLE_NAMES lists the 4 styles in the owner\'s order', () => {
  assert.deepEqual(STYLE_NAMES, ['today', 'columns', 'agenda', 'grid']);
  assert.deepEqual(Object.keys(STYLES), STYLE_NAMES);
});

test('allSizes: every style at every size and state has no NaN, undefined or null', () => {
  for (const s of STYLE_NAMES) for (const [k, m] of Object.entries(STATES)) {
    for (const box of [...SIZES.map(([w, h]) => boxFor(w, h)), { w: 0, h: 0, u: 8 }]) {
      assert.doesNotMatch(STYLES[s](m, box, VIEW).html, /NaN|undefined|null/, `${s} ${k} ${box.w}x${box.h}`);
    }
  }
});

test('escapes: titles and places are escaped in every style', () => {
  const m = merge([{ events: [ev('<b>&"x"', at(3, 12), at(3, 13), '<i>')] }], CALS, NOW);
  for (const s of STYLE_NAMES) {
    for (const [w, h] of SIZES) {
      const html = STYLES[s](m, boxFor(w, h), VIEW).html;
      assert.ok(!html.includes('<b>&"x"') && !html.includes('<i>'), `${s} ${w}x${h}`);
    }
    assert.ok(STYLES[s](m, B84, VIEW).html.includes('&lt;b&gt;&amp;&quot;x&quot;'), s);
  }
});

test('todayStyle: the next event large with its countdown, the next days beside, finished events dimmed', () => {
  const html = STYLES.today(BUSY, B84, VIEW).html;
  for (const s of ['10:00', 'Client Durand', 'in 47 min', 'Fri', 'Dinner at Léa&#39;s', 'Office']) assert.ok(html.includes(s), s);
  const chip = html.split('<div class="cal-ev').find((x) => x.includes('Breakfast'));
  assert.match(chip, /^[^>]*cal-past/);
  assert.ok(!STYLES.today(BUSY, boxFor(4, 2), VIEW).html.includes('Fri 4'), 'no next days below 6 wide');
});

test('columnsStyle: Monday to Sunday, today highlighted, an over-midnight event on both days', () => {
  const html = STYLES.columns(BUSY, B84, VIEW).html;
  const days = [...html.matchAll(/class="cal-day[^"]*">([^<]+)</g)].map((x) => x[1]);
  assert.deepEqual(days, ['Mon 30', 'Tue 1', 'Wed 2', 'Thu 3', 'Fri 4', 'Sat 5', 'Sun 6']);
  assert.match(html, /class="cal-day cal-today">Thu 3</);
  assert.equal(html.split('Night train').length - 1, 2);
  const small = [...STYLES.columns(BUSY, boxFor(4, 2), VIEW).html.matchAll(/class="cal-day[^"]*">([^<]+)</g)].map((x) => x[1]);
  assert.deepEqual(small, ['Thu 3', 'Fri 4', 'Sat 5', 'Sun 6']);
});

test('agendaStyle: empty days skipped, a two-day event once with "2 days"', () => {
  const html = STYLES.agenda(BUSY, B84, VIEW).html;
  assert.ok(html.includes('Thursday 3') && html.includes('Monday 7'));
  assert.ok(!html.includes('Tuesday 8') && !html.includes('Sunday 6'));
  assert.equal(html.split('Weekend in Annecy').length - 1, 1);
  assert.ok(html.includes('2 days'));
});

test('agendaStyle: too many events end with "+N more"', () => {
  const many = Array.from({ length: 30 }, (_, i) => ev('Item ' + i, at(3, 10, i), at(3, 10, i + 1)));
  const html = STYLES.agenda(merge([{ events: many }], CALS, NOW), B84, VIEW).html;
  const shown = html.split('Item ').length - 1;
  assert.ok(shown > 0 && shown < 30);
  assert.ok(html.includes(`+${30 - shown} more`));
});

test('gridStyle: all-day row on top, hours at least 08-20, now line in today only, overlaps side by side', () => {
  const html = STYLES.grid(BUSY, B84, VIEW).html;
  const a = html.indexOf('cal-allday'), e = html.indexOf('Weekend in Annecy'), h = html.indexOf('cal-hours');
  assert.ok(a >= 0 && a < e && e < h, 'Annecy in the all-day row above the hours');
  assert.match(html, />08(:00)?</);
  assert.match(html, />20(:00)?</);
  const cols = html.split('<div class="cal-col');
  assert.equal(cols.filter((c) => c.includes('cal-now')).length, 1);
  assert.match(cols.find((c) => c.includes('cal-now')), /^ cal-today/);
  assert.equal(html.split('width:50%').length - 1, 2);
});

test('notesShown: notes, age, loading and error in every style', () => {
  for (const s of STYLE_NAMES) {
    assert.ok(STYLES[s](STATES.notes, B84, VIEW).html.includes('Work: Offline'), s);
    assert.ok(STYLES[s]({ ...BUSY, ageMin: 90 }, B84, VIEW).html.includes('Updated 90 min ago'), s);
    assert.ok(STYLES[s](STATES.loading, B84, VIEW).html.includes('Loading calendars…'), s);
    assert.ok(STYLES[s](STATES.error, B84, VIEW).html.includes('Offline'), s);
  }
});

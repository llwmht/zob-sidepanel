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
const SIZES = [[4, 2], [6, 3], [8, 4], [12, 4], [6, 6], [12, 8], [3, 3], [3, 8]];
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

const allDayPart = (html) => html.slice(html.indexOf('cal-allday'), html.indexOf('cal-gbody'));
const labelsOf = (html) => [...html.matchAll(/<span style="top:[^"]*">(\d\d)(?::00)?</g)].map((x) => x[1]);

test('gridAllDayMore: the all-day row keeps 2 rows, the last one "+N more" when it cuts events', () => {
  const extra = ['Fair', 'Market', 'Visit'].map((t) => ev(t, at(5), at(6), '', true));
  const html = STYLES.grid(merge([...ROWS, { events: extra }], [...CALS, CALS[0]], NOW), B84, VIEW).html;
  const part = allDayPart(html);
  const shown = ['Weekend in Annecy', 'Fair', 'Market', 'Visit'].filter((t) => part.includes(t)).length;
  assert.ok(shown >= 1 && shown < 4);
  assert.ok(part.includes(`+${4 - shown} more`), part);
  assert.ok(!allDayPart(STYLES.grid(BUSY, B84, VIEW).html).includes('more'));
});

test('gridMidnight: a tail from midnight is clipped at the top, it does not pull the hours to 00', () => {
  const late = merge([{ events: [ev('Team sync', at(30, 9), at(30, 10)), ev('Late party', at(4, 23), at(5, 1))] }], CALS, NOW);
  const html = STYLES.grid(late, B84, VIEW).html;
  assert.equal(labelsOf(html)[0], '08');
  const cols = html.split('<div class="cal-col').slice(1);
  assert.match(cols[5], /top:0%[^"]*">(<span[^>]*>)?Late party/, 'Saturday: the tail at the top edge');
  assert.match(cols[4], /Late party/, 'Friday: the start');
  const trip = merge([{ events: [ev('Team sync', at(30, 9), at(30, 10)), ev('Long trip', at(1, 18), at(3, 6))] }], CALS, NOW);
  assert.deepEqual(labelsOf(STYLES.grid(trip, B84, VIEW).html).slice(-1), ['20'], 'a whole day inside the trip does not stretch to 24');
});

test('legend: names with their colour in Today and Agenda from 8x4 with 2+ calendars only', () => {
  const cals = [...CALS.slice(0, 2), { name: '<b>Work</b>', color: '#ffb74d' }];
  for (const s of ['today', 'agenda']) {
    const html = STYLES[s](BUSY, B84, { now: NOW, cals }).html;
    assert.ok(html.includes('cal-legend') && html.includes('Home') && html.includes('&lt;b&gt;Work'), s);
    assert.ok(!html.includes('<b>Work'), s);
    assert.ok(!STYLES[s](BUSY, boxFor(4, 2), { now: NOW, cals }).html.includes('cal-legend'), s + ' 4x2');
    assert.ok(!STYLES[s](BUSY, B84, { now: NOW, cals: cals.slice(0, 1) }).html.includes('cal-legend'), s + ' one calendar');
  }
  for (const s of ['columns', 'grid']) assert.ok(!STYLES[s](BUSY, B84, { now: NOW, cals }).html.includes('cal-legend'), s);
});

test('agendaOverMidnight: a timed event past midnight is listed on both days', () => {
  const html = STYLES.agenda(merge([{ events: [ev('Late party', at(4, 23), at(5, 1))] }], CALS, NOW), B84, VIEW).html;
  assert.ok(html.includes('Friday 4') && html.includes('Saturday 5'));
  assert.equal(html.split('Late party').length - 1, 2);
  assert.ok(html.includes('23:00–01:00') && html.includes('until 01:00'));
});

test('gridShortBlocks: a block too short for two lines shows its title on one line, without its time', () => {
  const html = STYLES.grid(BUSY, boxFor(8, 6), VIEW).html;
  for (const t of ['Client Durand', 'Sprint review']) {
    const blk = html.split('<div class="cal-blk').find((x) => x.includes(t));
    assert.match(blk, /class="cal-bt cal-one"/, t);
    assert.doesNotMatch(blk, /cal-t/, t);
  }
});

test('columnsSmall: at 4x2 every day with events shows a chip first, titles on one line', () => {
  const cellsOf = (html) => html.split('<div class="cal-cell').slice(1);
  for (const m of [BUSY, STATES.notes]) {
    const html = STYLES.columns(m, boxFor(4, 2), VIEW).html;
    for (const c of cellsOf(html)) if (/more|\+\d/.test(c)) assert.match(c, /<div class="cal-ev/, c);
    assert.match(cellsOf(html)[0], /Breakfast|Client Durand/);
    assert.doesNotMatch(html, /class="cal-n"/);
  }
});

test('todayMoreInHeader: a "+N" with no room under the list goes in the header', () => {
  const evs = [ev('Client meeting about the quarterly budget review', at(3, 10), at(3, 11))]; // a big title on 2 lines
  for (let i = 0; i < 6; i++) evs.push(ev('Later ' + i, at(3, 12 + i), at(3, 12 + i, 30)));
  const m = merge([{ events: evs, fetchedAt: NOW }], CALS, NOW);
  const small = STYLES.today(m, boxFor(4, 2), VIEW).html;
  assert.match(small, /Today · Thu 3 <span class="w-muted">\+6<\/span><\/div>/);
  assert.doesNotMatch(small, /cal-more/);
  const tall = STYLES.today(m, boxFor(4, 4), VIEW).html;
  assert.match(tall, /Today · Thu 3<\/div>/);
  assert.match(tall, /\+4 more/);
});

test('agendaLongEvent: a timed event over a day starts "18:00 →", is "All day" in between and ends "until 18:00"', () => {
  const html = STYLES.agenda(merge([{ events: [ev('Retreat', at(3, 18), at(5, 18)), ev('Shift', at(6, 18), at(7, 18))] }], CALS, NOW), boxFor(12, 8), VIEW).html;
  const when = [...html.matchAll(/<b>([^<]*)<\/b> (Retreat|Shift)/g)].map((x) => `${x[1]} ${x[2]}`);
  assert.deepEqual(when, ['18:00 → Retreat', 'All day Retreat', 'until 18:00 Retreat', '18:00 → Shift', 'until 18:00 Shift']);
  assert.doesNotMatch(html, /18:00–18:00/);
  // Over the spring-forward night the same 18:00 to 18:00 is 23 h, still a day.
  const spring = new Date(2027, 2, 27, 9).getTime();
  const dst = STYLES.agenda(merge([{ events: [ev('Shift', new Date(2027, 2, 27, 18).getTime(), new Date(2027, 2, 28, 18).getTime())] }], CALS, spring), boxFor(12, 8), { now: spring }).html;
  assert.ok(dst.includes('<b>18:00 →</b> Shift') && dst.includes('<b>until 18:00</b> Shift'), dst);
});

// A grid block's left and width (%), by title.
const blkOf = (html, t) => {
  const b = html.split('<div class="cal-blk').find((x) => x.includes(t));
  const [, left, width] = b.match(/left:([\d.]+)%;width:([\d.]+)%/);
  return { left: +left, width: +width };
};

test('gridShortThenNext: a 15 min block drawn at its minimum height does not cover the next event', () => {
  for (const [w, h] of [[12, 8], [8, 4], [3, 8]]) {
    const m = merge([{ events: [ev('Standup', at(3, 9, 45), at(3, 10)), ev('Workshop', at(3, 10), at(3, 11))] }], CALS, NOW);
    const html = STYLES.grid(m, boxFor(w, h), VIEW).html;
    const a = blkOf(html, 'Standup'), b = blkOf(html, 'Workshop');
    assert.ok(a.left + a.width <= b.left || b.left + b.width <= a.left, `${w}x${h} ${JSON.stringify([a, b])}`);
  }
  const hours = merge([{ events: [ev('Standup', at(3, 9), at(3, 10)), ev('Workshop', at(3, 10), at(3, 11))] }], CALS, NOW);
  const html = STYLES.grid(hours, boxFor(12, 8), VIEW).html;
  assert.equal(blkOf(html, 'Standup').width, 100);
  assert.equal(blkOf(html, 'Workshop').width, 100);
});

test('narrowNoClippedWord: a word wider than the chip or block puts the title on one line with an ellipsis', () => {
  const m = merge([{ events: [ev('Supercalifragilistic', at(3, 14), at(3, 16)), ev('Quarterly budget review with the Durand team', at(4, 14), at(4, 16))] }], CALS, NOW);
  // The class string after `cls` of the span whose text has `t`.
  const title = (html, cls, t = 'Supercalifragilistic') => html.split(`<span class="${cls}`).find((x) => x.split('</span>')[0].includes(t));
  for (const [w, h] of [[3, 3], [3, 8]]) assert.match(title(STYLES.columns(m, boxFor(w, h), VIEW).html, 'cal-n'), /^ cal-one"/, `columns ${w}x${h}`);
  assert.match(title(STYLES.grid(m, boxFor(3, 8), VIEW).html, 'cal-bt'), /^ cal-one"/, 'grid 3x8');
  // A no-break space (French typing puts one before ":" or "?") joins the words: the browser cannot break there.
  const nb = merge([{ events: [ev('Tea time', at(3, 14), at(3, 16))] }], CALS, NOW);
  assert.match(title(STYLES.columns(nb, boxFor(6, 4), VIEW).html, 'cal-n', 'Tea'), /^ cal-one"/, 'no-break space');
  // Every word fits: the title keeps its lines.
  assert.match(title(STYLES.columns(m, boxFor(12, 8), VIEW).html, 'cal-n', 'Quarterly'), /^">/, 'columns 12x8');
  assert.match(title(STYLES.grid(m, boxFor(12, 8), VIEW).html, 'cal-bt', 'Quarterly'), /^" style="-webkit-line-clamp/, 'grid 12x8');
});

test('narrowMore: "+N" alone where "+N more" would wrap', () => {
  const evs = Array.from({ length: 6 }, (_, i) => ev('Item ' + i, at(3, 10 + i), at(3, 10 + i, 30)));
  const m = merge([{ events: evs }], CALS, NOW);
  const cell = STYLES.columns(m, boxFor(3, 3), VIEW).html.split('<div class="cal-cell').slice(1)[0];
  const more = cell.match(/<div class="cal-more w-muted">([^<]*)<\/div>/);
  assert.ok(more, cell);
  assert.match(more[1], /^\+\d+$/);
  const lots = merge([{ events: Array.from({ length: 30 }, (_, i) => ev('Item ' + i, at(3, 8, i), at(3, 8, i + 1))) }], CALS, NOW);
  assert.match(STYLES.columns(lots, boxFor(12, 8), VIEW).html, /<div class="cal-more w-muted">\+\d+ more<\/div>/, 'wide: "+N more"');
});

# M11 Clock Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Clock widget gets 18 selectable styles that adapt to any cell, all computed on the tablet, with a
touch-driven Timer.

**Architecture:** Pure helpers in `web/widgets/clock/time.js`; 18 pure style functions in
`web/widgets/clock/styles.js` built like Weather's (HTML string plus SVG chart callbacks, on `web/widgets/draw.js`);
`widget.js` ticks on whole seconds or minutes, owns the Timer state and renders the chosen style.

**Tech Stack:** Vanilla ES modules, `node --test`, `Intl.DateTimeFormat`, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-m11-clock-styles-design.md` (read its "Calls made after the builder
check" section too).

**Visual reference:** `C:\Projects\zob-sidepanel\protos\liquid-glass\clock.html` (outside git, approved). Port its
styles (Digital … Year, Segments and Letters are gone) and helpers (`inWords`, `isoWeek`, `dayOfYear`, the moon
maths); replace its constants (`SUN`, `CITIES`, `BATTERY`, the Countdown target, the Timer sample) with real data.
`?t=HH:MM` freezes its time. Read the source, not screenshots.

## Global Constraints

- English everywhere. Commits in the owner's name with no Co-Authored-By line or AI signature. Keep line endings.
- No new npm, Gradle or NuGet dependency.
- **Text:** never below 2vmin; weights 300–600 only; nothing clips or overlaps from 2×1 to 12×8. Size text with
  `textW` from `web/widgets/draw.js`.
- **Escaping:** `countdownLabel` and city names reach the HTML escaped (`esc`).
- **Style setting:** `style` is a `choice` with `preview: true`, default `digital`. Options in order: `digital`
  Digital, `analog` Analog, `words` Words, `flip` Flip, `world` World, `dayRing` Day ring, `calendar` Calendar,
  `progress` Progress, `arcs` Arcs, `binary` Binary, `timeline` Timeline, `countdown` Countdown, `stack` Stack, `moon`
  Moon, `sky` Sky, `dots` Dots, `timer` Timer, `year` Year.
- **Other settings:** `seconds` (false), `date` (true), `battery` (false) stay; new `latitude`, `longitude` (number,
  null), `cities` (string, "London, New York, Tokyo"), `countdownLabel` (string, "Weekend"), `countdownAt` (string,
  "Fri 18:00"). Description: "Time in 18 styles: digital, analog, world, sun and moon, timers".
- **Colours:** accent `#ff9f0a`; Arcs `#ff375f` / `#30d158` / `#64d2ff`; daylight `#ffd60a`; night `#1c1c3a` /
  `#5e5ce6`.
- **No location:** sun styles use 07:00–19:00 and leave out sunrise/sunset text.
- **Ticking:** next whole second (seconds on, or a style that shows seconds) or whole minute via `setTimeout`; no
  render while `ctx.active()` is false; `ctx.mini` ticks once a minute.

## Review Focus

1. **Year and week boundaries:** ISO week of 2026-12-31 and 2027-01-01, `dayOfYear` on 31 Dec in a leap year. Pinned
   in Task 1.
2. **Polar sun:** `sunTimes` at 78°N in June and December returns null, and Day ring/Timeline/Sky fall back without
   NaN. Pinned in Tasks 1 and 2.
3. **Daylight saving:** `cityTime('New York', …)` on a date where only one of Paris/New York has changed clocks
   gives the right offset. Pinned in Task 1.
4. **Countdown at and past its target:** weekly target at the exact minute, a one-off date in the past, garbage
   text. Pinned in Task 1 and Task 3.
5. **Timer across hide/show:** a running timer is right after its page was hidden for longer than its remaining
   time (shows done). Pinned in Task 4 with a fake clock.

---

### Task 1: `time.js`

**Files:** Create `web/widgets/clock/time.js`; Test `tests/web/clock-time.test.js`.

**Produces** (all pure; `date` is a `Date`, times in local minutes since midnight):
`isoWeek(date) → number`, `dayOfYear(date) → number`, `sunTimes(date, lat, lon) → {rise, set} | null`,
`moonPhase(date) → {phase, lit, name, toFull, toNew}`, `inWords(date) → [string, string, string]`,
`CITIES` (array of `[name, ianaZone]`, ~40), `cityTime(name, date) → {name, minutes, dayOffset} | null`,
`parseCountdown(text, now) → {at: Date, weekly: boolean} | null`, `progress(date) → {day, week, month, year}`.

- [ ] **Step 1: Failing tests** in `tests/web/clock-time.test.js`:

```js
test('isoWeek and dayOfYear at year ends', () => {
  assert.equal(isoWeek(new Date(2026, 11, 31)), 53); assert.equal(isoWeek(new Date(2027, 0, 1)), 53);
  assert.equal(isoWeek(new Date(2027, 0, 4)), 1); assert.equal(dayOfYear(new Date(2028, 11, 31)), 366);
});
test('sunTimes for Paris within 3 minutes; polar null', () => {
  const near = (m, hh, mm) => assert.ok(Math.abs(m - (hh * 60 + mm)) <= 3, `${m} vs ${hh}:${mm}`);
  const dec = sunTimes(new Date('2026-12-01T12:00:00+01:00'), 48.8566, 2.3522); near(dec.rise, 8, 22); near(dec.set, 16, 56);
  assert.equal(sunTimes(new Date('2026-06-21T12:00:00Z'), 78.2, 15.6), null);
  assert.equal(sunTimes(new Date('2026-12-21T12:00:00Z'), 78.2, 15.6), null);
});
test('moon phase near a known full moon (2026-12-24)', () => {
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
});
test('parseCountdown', () => {
  const now = new Date(2026, 11, 1, 10, 20); // Tue
  assert.deepEqual(parseCountdown('Fri 18:00', now).at, new Date(2026, 11, 4, 18, 0));
  assert.equal(parseCountdown('2026-12-25 08:00', now).weekly, false);
  assert.equal(parseCountdown('nonsense', now), null);
  assert.deepEqual(parseCountdown('Tue 10:20', now).at, new Date(2026, 11, 1, 10, 20)); // exact minute: now
});
```

- [ ] **Step 2:** `node --test tests/web/clock-time.test.js` → FAIL (module missing).
- [ ] **Step 3: Implement.** `sunTimes`: NOAA sunrise equation (solar declination and equation of time, zenith
  90.833°), returning local minutes for `date`'s local day; null when |cos H| > 1. `cityTime` uses
  `Intl.DateTimeFormat('en-GB', {timeZone, hour:'2-digit', minute:'2-digit', hourCycle:'h23', year, month, day})` and
  compares the calendar day with the local one for `dayOffset`. `parseCountdown`: weekly target already passed this
  week (before now's minute) → next week.
- [ ] **Step 4:** run → PASS; full suite `node --test tests/web/*.test.js`.
- [ ] **Step 5: Commit** `feat(clock): time, sun, moon, words, cities and countdown helpers`.

### Task 2: Styles Digital … Arcs (the first 9)

**Files:** Create `web/widgets/clock/styles.js`; Test `tests/web/clock-styles.test.js`.

**Produces:** `STYLES[name](now, {w, h, u}, view) → {html, charts}` and `STYLE_NAMES = Object.keys(STYLES)` (keys in
manifest order; this task adds `digital, analog, words, flip, world, dayRing, calendar, progress, arcs`).
`view = {seconds, date, battery: number|null, sun: {rise, set}|null, cities: string[], countdown: {label, at,
weekly}|null, timer: {state: 'idle'|'running'|'paused'|'done', total, left, endsAt}, idPrefix}`.

- [ ] **Step 1: Failing tests:**

```js
const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4], [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const NOW = new Date(2026, 11, 1, 10, 20, 23);
const VIEW = { seconds: true, date: true, battery: 82, sun: { rise: 502, set: 1016 }, cities: ['London', 'New York', 'Tokyo'],
  countdown: { label: 'Weekend', at: new Date(2026, 11, 4, 18, 0), weekly: true }, timer: { state: 'running', total: 1500, left: 1068, endsAt: new Date(2026, 11, 1, 10, 38, 11) }, idPrefix: 'c0-' };
const clean = (out, where) => { for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where); };
test('every style at every size renders clean, with and without seconds, sun, battery', () => {
  for (const v of [VIEW, { ...VIEW, seconds: false, sun: null, battery: null }])
    for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](NOW, boxFor(gw, gh), v), `${s} ${gw}x${gh}`);
});
test('city names are escaped', () => {
  assert.ok(!STYLES.world(NOW, boxFor(4, 4), { ...VIEW, cities: ['<b>x'] }).html.includes('<b>x'));
});
test('day ring without a location still renders a ring', () => {
  assert.match(STYLES.dayRing(NOW, boxFor(4, 4), { ...VIEW, sun: null }).html, /<svg/);
});
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement the 9 styles from the prototype. World rows: "Local time" first,
  then `view.cities` through `cityTime` (unknown ones skipped). Digital extras: week, sun times when `view.sun`, battery
  when a number. Gradient/SVG ids start with `view.idPrefix`. **Step 4:** run → PASS + full suite. Check visually at the
  test SIZES (serve the worktree, a throwaway page, not committed).
- [ ] **Step 5: Commit** `feat(clock): Digital, Analog, Words, Flip, World, Day ring, Calendar, Progress and Arcs styles`.

### Task 3: Styles Binary … Year, and the manifest

**Files:** Modify `web/widgets/clock/styles.js`, `web/widgets/clock/manifest.json`; Test `tests/web/clock-styles.test.js`.

- [ ] **Step 1: Failing tests:**

```js
test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/clock/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.equal(manifest.settings.style.default, 'digital');
});
test('countdown: label escaped, past and missing targets', () => {
  assert.ok(!STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: { ...VIEW.countdown, label: '<b>x' } }).html.includes('<b>x'));
  assert.match(STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: { label: 'Trip', at: new Date(2026, 10, 1), weekly: false } }).html, /Passed/);
  assert.match(STYLES.countdown(NOW, boxFor(4, 4), { ...VIEW, countdown: null }).html, /Set a date in the editor/);
});
test('timer states', () => {
  for (const state of ['idle', 'running', 'paused', 'done']) assert.match(STYLES.timer(NOW, boxFor(4, 4), { ...VIEW, timer: { ...VIEW.timer, state } }).html, /data-timer/);
});
test('sky and timeline without a location', () => {
  for (const s of ['sky', 'timeline']) clean(STYLES[s](NOW, boxFor(4, 4), { ...VIEW, sun: null }), s);
});
```

- [ ] **Step 2:** FAIL. **Step 3:** implement Binary, Timeline, Countdown, Stack, Moon, Sky, Dots, Timer, Year from the
  prototype. Timer markup: the ring is `data-timer="toggle"`, chips `data-timer="5"|"10"|"25"`; `done` flashes the ring
  (CSS animation, none under reduced motion). Countdown ring spans the last 7 days (or the last 24 h if the target was
  set less than a day ahead). Stack digits weight 600. Write the manifest per Global Constraints.
- [ ] **Step 4:** PASS + full suite + visual check. **Step 5: Commit** `feat(clock): Binary, Timeline, Countdown, Stack, Moon, Sky, Dots, Timer and Year styles`.

### Task 4: Widget, Timer, editor, CSS, docs

**Files:** Rewrite `web/widgets/clock/widget.js`; modify `web/widgets/widgets.css`, `docs/device-checks.md`; Test
`tests/web/clock-timer.test.js`.

- [ ] **Step 1: Timer logic as a pure module** in `web/widgets/clock/timer.js`: `createTimer(nowMs) → {state(nowMs),
  tap(nowMs), pick(minutes, nowMs)}` where `state` returns `{state, total, left, endsAt}`. Failing tests:

```js
test('timer runs, pauses, resumes and finishes while hidden', () => {
  const t = createTimer(0); assert.equal(t.state(0).state, 'idle');
  t.pick(25, 0); assert.equal(t.state(60000).left, 1440);
  t.tap(60000); assert.equal(t.state(600000).left, 1440); // paused
  t.tap(600000); assert.equal(t.state(600000 + 1440000 + 5000).state, 'done');
  t.tap(2100000); assert.equal(t.state(2100000).state, 'idle');
});
```

- [ ] **Step 2:** implement the widget, following `web/widgets/weather/widget.js`: style fallback `digital`; render
  `STYLES[style](new Date(), box, view)`, charts measured then filled, ResizeObserver once per frame, `dead` guard,
  per-mount `idPrefix`; tick per Global Constraints; `view.sun` from `sunTimes` when latitude and longitude are numbers;
  battery via `ctx.bridge.call('battery')` once a minute only when `battery` is on and the style is Digital (failure →
  null); `view.cities` from the `cities` setting split on commas; `view.countdown` from `parseCountdown`; a `click`
  listener on `[data-timer]` drives `createTimer` and re-renders at once; with `ctx.mini`, the Timer shows the sample
  `{state:'running', total:1500, left:1068}` and taps are ignored. Unmount clears every timer and observer.
- [ ] **Step 3: CSS:** the `.ck` body rules the styles need (position relative for Sky's full-bleed sky, tabular
  numbers, the done flash with a `prefers-reduced-motion` guard); drop clock CSS no longer referenced
  (`grep -rn "ck-" web/`).
- [ ] **Step 4: Docs:** M11 section in `docs/device-checks.md`, M10's style: (1) each of the 18 styles at 4×4, 9×2 and
  3×2; (2) seconds and Analog's second hand never lag or skip over a minute of watching; (3) Timer: start, pause,
  resume, pick a chip, let it finish, hide its page during a run; (4) World against a phone's world clock; (5) set
  Paris's coordinates: sunrise and sunset within 3 minutes of a weather app; (6) the editor picker with 18 thumbnails
  stays smooth.
- [ ] **Step 5:** `node --test tests/web/*.test.js` all pass; open the editor stub, see 18 live thumbnails.
- [ ] **Step 6: Commit** `feat(clock): widget renders the chosen style, touch timer, live thumbnails`.

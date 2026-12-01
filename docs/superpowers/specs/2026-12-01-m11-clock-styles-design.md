# M11 — Clock styles

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/clock.html` (not in git). The owner kept 18 styles: Digital, Analog, Words, Flip,
World, Day ring, Calendar, Progress, Arcs, Binary, Timeline, Countdown, Stack, Moon, Sky, Dots, Timer and Year, each
shown at 4×4, 8×4, 3×4, 6×2, 3×2 and 9×2. Segments and Letters were dropped. `?t=HH:MM` freezes the time.

## Intent

The Clock is the fourth widget to get styles, after Markets (M8), PC stats (M9) and Weather (M10). It is the largest
widget on the owner's home page. The owner picks a style per instance in the editor through the picker M8 built,
and every style adapts to any cell size or shape.

**Goals**
- Clock gets a `style` setting with live thumbnails (default `digital`, today's look), drawn by 18 pure style
  functions as in Markets, PC stats and Weather.
- Everything is computed on the tablet with no network: the time, the date, week numbers, the sun times
  (from a location), the moon phase and other cities' times.
- Timer is the first clock style you touch to use: tap to start or pause, tap a chip to pick 5, 10 or 25 minutes.

**Non-goals**
- Alarms, sounds or notifications when a countdown or timer ends (the ring and figures show it is over).
- Calendar events.
- Any change to other widgets.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8. The M9 `textW` fit applies.
- A clock that drifts or skips: the time on screen is never more than one second behind.
- Work while hidden: the widget stops its timers while `ctx.active()` is false and catches up when shown.

## Settings

| Setting | Type | Default | Used by |
|---|---|---|---|
| `style` | choice, `preview: true` | `digital` | all |
| `seconds` | boolean | false (exists) | Digital, Analog, Flip, Arcs, Binary, Stack, Dots |
| `date` | boolean | true (exists) | Digital, Flip, Stack |
| `battery` | boolean | false (exists) | Digital (extras line) |
| `latitude`, `longitude` | number | null | Day ring, Timeline, Sky, Digital extras |
| `cities` | string, "Paris, New York, Tokyo" style | "London, New York, Tokyo" | World |
| `countdownLabel` | string | "Weekend" | Countdown |
| `countdownAt` | string | "Fri 18:00" | Countdown |

- **Style options**, in order: `digital` Digital, `analog` Analog, `words` Words, `flip` Flip, `world` World,
  `dayRing` Day ring, `calendar` Calendar, `progress` Progress, `arcs` Arcs, `binary` Binary, `timeline` Timeline,
  `countdown` Countdown, `stack` Stack, `moon` Moon, `sky` Sky, `dots` Dots, `timer` Timer, `year` Year.
- **Cities:** names are matched, ignoring case, against a built-in table of about 40 cities with their IANA time
  zones (`Intl.DateTimeFormat` with `timeZone` gives their time, so daylight saving is right). Unknown names are
  skipped. The first row of World is always the tablet's own time ("Local time").
- **Countdown target:** `countdownAt` is either `YYYY-MM-DD HH:MM` (one date) or `Ddd HH:MM` (every week, e.g. `Fri
  18:00`). Past a one-off date it shows "0" and "Passed". An unreadable value shows "Set a date in the editor".
- **Location:** without latitude and longitude, the sun-based styles use 07:00–19:00 and leave out the sunrise and
  sunset times; Sky still shows day and night.

## Computed data (pure, tested)

`web/widgets/clock/time.js`:
- `isoWeek(date)`, `dayOfYear(date)`.
- `sunTimes(date, lat, lon) → {rise, set}` in minutes since local midnight, or null for polar day or night (the
  NOAA sunrise equation; within 2 minutes of published times for Paris).
- `moonPhase(date) → {phase 0–1, lit 0–1, name, toFull, toNew}` (synodic month from a known new moon, as in the
  prototype).
- `inWords(date) → [line1, line2, line3]` (five-minute steps, "It's twenty past ten", "It's ten o'clock").
- `cityTime(name, date) → {name, minutes, dayOffset}` or null.
- `parseCountdown(text, now) → {at: Date, weekly: boolean}` or null.
- `progress(date) → {day, week, month, year}` fractions.

## The 18 styles

Layouts follow the prototype. Colours: accent orange `#ff9f0a`; Arcs uses `#ff375f`, `#30d158` and `#64d2ff`; daylight
gold `#ffd60a`; night `#1c1c3a`/`#5e5ce6`.

| Style | Layout |
|---|---|
| **Digital** (default) | The time as large as fits, thin; seconds smaller in orange when on; the date above. When roomy, an extras line: week, sun times (with a location), battery (with `battery`). |
| **Analog** | A dial with minute ticks, 12/3/6/9 when large, a date window, the hands, an orange sweeping second hand when `seconds` is on. In a strip, the time and date beside the dial. |
| **Words** | The time in words, the hour word in orange, as large as fits; the date and time small under it when tall. |
| **Flip** | Split-flap cards for hours and minutes, seconds as a small card when roomy; the date above when tall. |
| **World** | The local time first, then the chosen cities: name, "Today/Tomorrow/Yesterday, ±N h", time, a day or night dot. In a strip, cities side by side. |
| **Day ring** | The 24 hours on a ring, daylight gold and night dark, the time gone shaded, a dot for now, the time in the middle, "Sunset in …" under it. |
| **Calendar** | The time and this month's grid with today in orange; wide cells put the time beside the grid; a strip shows the current week. |
| **Progress** | Day, week, month and year as bars with %, and "… left" notes when roomy. |
| **Arcs** | Hours, minutes and seconds as three concentric rings, the time in the middle. |
| **Binary** | One column of four dots per digit (BCD), lit in orange, the digit under each column. |
| **Timeline** | Today from 06:00 to 24:00 as a ruler with daylight shaded and a needle for now; the sunset line when roomy. |
| **Countdown** | Days, hours and minutes to the target, a ring that empties over the last week (or the last 24 h for a target under a day away), the label and target. |
| **Stack** | Hours over minutes (one line when wide), huge, minutes in orange, the date above, seconds as a thin bar. |
| **Moon** | Today's phase drawn large, its name, % lit, days to the next full and new moon. |
| **Sky** | The cell becomes the sky for the time of day (dawn, day, dusk, night with stars), the sun or moon on its arc, the time and date over it. |
| **Dots** | Twelve dots: the hour dot white and large, the minute dot orange, a small dot for the seconds; the time small under it. |
| **Timer** | A ring that runs down, the time left and when it ends; chips for 5, 10 and 25 minutes. Tap the ring to start, pause or resume; tap a chip to set and start; when it reaches 0 the ring flashes until tapped. The timer lives in the widget (lost if the panel reloads). |
| **Year** | One dot per day of the year, the days gone filled, today in orange, "N days left". |

Rules for every style: text ≥ 2vmin, weights 300–600 (Stack's digits are 600, not the prototype's heavier weight);
the editor thumbnails show the live time (no network is involved).

## Code shape

- `web/widgets/clock/manifest.json`: the new settings and description "Time in 18 styles: digital, analog, world,
  sun and moon, timers".
- `web/widgets/clock/time.js` (above), `web/widgets/clock/styles.js` (`STYLES`, `STYLE_NAMES`,
  `STYLES[name](now, box, view) → {html, charts}`, `view = {seconds, date, battery, sun, cities, countdown, timer,
  idPrefix}`), `web/widgets/clock/widget.js` (ticks once a second while active and once a minute without
  seconds; Analog's sweep may use `requestAnimationFrame` while active and motion is allowed; Timer handles taps on
  `[data-timer]` elements; battery from `ctx.bridge.call('battery')` once a minute when needed).
- `web/widgets/clock/format.js` and its test are removed: the styles take the battery level as a number.
- Tests in node: every style at every size with no NaN/undefined, `time.js` functions (week numbers at year ends,
  Paris sun times on 1 Dec and 21 Jun, a polar case, moon phase on a known full moon, words at :00/:15/:30/:45/:55,
  city offsets including a DST zone, countdown parsing both forms and past dates), the label escaped (countdown
  label, city names).
- `docs/device-checks.md`: an M11 section (each style at 4×4, 9×2 and 3×2; Timer taps; the second hand and seconds
  never lag; World against a phone's world clock; sunrise and sunset against a weather app).

## Calls made after the builder check

- **Location settings:** numbers with a `null` default, as Weather's already are; the editor handles them.
- **Timer state:** kept per widget instance as an absolute end time (or the time left while paused), in the widget's
  closure. The panel keeps hidden pages mounted, so a timer keeps counting while its page is hidden and is right
  when it comes back; re-renders and resizes do not reset it. Flashing at 0 does not affect page rotation.
- **Thumbnails (`ctx.mini`):** show the live time with the instance's own settings. Timer thumbnails show a sample
  timer running (17:48 of 25 min) and ignore taps. Thumbnails tick once a minute.
- **Ticking:** each tick is scheduled for the next whole second (or minute) with `setTimeout`, so the clock never
  drifts; a tick while `ctx.active()` is false only reschedules; the first active tick renders at once.
- **Countdown:** `Ddd HH:MM` is the tablet's local time; at the exact minute it shows 0, then moves to next week.
- **Text fit:** `textW` from `web/widgets/draw.js` (M9); `fitText` is no longer used by the clock.

## Left to the builder

- Exact vmin sizes, as long as the prototype's look holds.
- The city table's content (common capitals and the owner's likely ones).
- The Sky gradients and stars.

## Risks

- **Re-rendering every second:** 18 styles with SVG at 1 Hz is fine on the tablet for one clock, but the editor's
  picker draws 18 thumbnails; they may tick at 1 Hz too. If the picker lags, thumbnails tick once a minute.
- **Timer and the rotation:** a tap on the timer also counts as a touch that pauses page rotation, which is what the
  owner wants while a timer runs.

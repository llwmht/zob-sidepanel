# M16 — Battery styles and battery details

Status: draft for the owner, 2026-12-02.

**Prototype:** `protos/liquid-glass/battery.html` (not in git). The owner kept all 8 styles: Ring, Cell, Big, Gauge,
History, Details, Segments and Strip, each shown at 4×4, 8×4, 3×4, 6×2, 3×2, 6×1, 3×1 and 9×1 with four states
(plugged in and full, charging over USB, 18 % on battery, 7 % on battery with "Overheat").

## Intent

Battery is the ninth widget to get styles. It shows the tablet's own battery. The tablet is usually plugged in, and
today a plugged-in full tablet reads "On battery" because Android reports it as not charging; the widget should say
"Plugged in · Full". The owner picks a style per instance in the editor (M8 picker); every style adapts to any cell.

**Goals**
- `style` setting with live thumbnails (default `ring`), 8 pure style functions like the other styled widgets.
- The app sends the battery's status, power source, temperature and health, and keeps 24 h of levels.
- An estimate of the time left on battery or until full, from the recent levels.

**Non-goals**
- Battery notifications or alerts; anything about the PC's battery.

**Anti-goals**
- "On battery" while plugged in.
- A made-up time estimate: none until there is enough history (below).
- Text that clips from 2×1 to 12×8.

## Data

**Today:** `battery` → `{level, charging}` (docs/bridge.md), read on demand from `ACTION_BATTERY_CHANGED`.

**Changes (app, `DeviceHandlers` + a new `BatteryHistory`):**
- `battery` → `{level, charging, status, plugged, temperature, health, history}`; `level` and `charging` unchanged
  for older pages.
  - `status`: `"charging"`, `"full"`, `"discharging"` (also for Android's "not charging"), `"unknown"`.
  - `plugged`: `"ac"`, `"usb"`, `"wireless"` or `null`.
  - `temperature`: °C as a number with one decimal (Android gives tenths), or `null`.
  - `health`: `"good"`, `"overheat"`, `"dead"`, `"overvoltage"`, `"cold"`, `"failure"` or `"unknown"`.
  - `history`: `[{t, level, plugged}]`, `t` in epoch ms, oldest first, at most one point per 5 minutes, the last
    24 h.
- `BatteryHistory` (app process): records a point whenever the level or the plugged state changes or 5 minutes have
  passed since the last point, from `ACTION_BATTERY_CHANGED` while the app runs and on each `battery` call; keeps 24 h;
  saved to `files/battery-history.json` so a restart keeps it; a corrupt file is ignored and replaced.

**Time estimate (web, pure):** on battery → minutes left to 0 %, from the rate over the last 60 minutes of history
while the plugged state did not change, when that span is ≥ 20 minutes and the level moved ≥ 2 points. Charging →
minutes to 100 % from the current climb only (see "The charge limiter"). No text otherwise. Full or held → no estimate.

## Words and colours

- State: full → "Plugged in · Full"; charging (and rising, see "The charge limiter") → "Charging · Plugged in" /
  "· USB" / "· Wireless"; plugged but held → "Plugged in · Held"; plugged, not charging, not full → "Plugged in"; on battery → "On battery", "On battery · Low" at ≤ 20 %.
- Time: "Full in 48 min" / "1 h 35 left" (`h mm` from 60 min).
- Colour: on battery green `#30d158`, ≤ 20 % orange `#ff9f0a`, ≤ 10 % red `#ff453a`; charging, full or plugged
  always green. Health other than good in orange. Temperature in °C.

## The 8 styles

| Style | Layout |
|---|---|
| **Ring** (default) | Today's ring with the % inside (bolt when charging), the state and time under it or beside it when wide. |
| **Cell** | A drawn battery, lying or standing with the cell's shape, filled to the level, bolt when charging; % and state beside or under. |
| **Big** | The % very large and thin (coloured when low), the state and time under it. |
| **Gauge** | A 240° dial like PC stats' Gauges, the % and a word inside, the state and time beside or under. |
| **History** | The level over the last 24 h as a line with the area under it, charging periods shaded green, a dotted 20 % line; the % and state on top, "24 h ago … Now" under it; Big when the chart has no room or there is under 1 h of history. |
| **Details** | Rows Level, Power, Status, Full in / Time left, Temperature, Health (2 columns when wide; as many as fit). |
| **Segments** | Ten bars lighting up to the level (the last one paler while charging), the % and state beside or under. |
| **Strip** | One line: a small battery, the %, the state, the time and the temperature when wide. |

Rules for every style:
- **One cell high:** rings and dials shrink to a small mark with the % beside it at ≥ 2vmin (never a % squeezed
  inside a tiny ring).
- **States:** loading, "Battery unavailable" on a bridge error, and on a desktop browser the sample battery (the
  editor's sample bridge) as other widgets do.
- **Refresh:** every 60 s while active as today; `ctx.mini` → one read.
- **Text** ≥ 2vmin, weights 300–600 (Big's thin % uses 300).

## Code shape

- App: `BatteryHistory` (pure logic on `(now, level, plugged)` + a file store) with JVM unit tests (points every
  5 min or on change, 24 h trim, corrupt file, restart); `DeviceHandlers` maps the extras and registers the
  `ACTION_BATTERY_CHANGED` receiver for the history while the activity runs.
- Web: `web/widgets/battery/format.js` (`stateOf(b, now) → {kind, words, colour, time}` with kind full / charging / held /
  plugged / battery, `estimate(history, now) → minutes | null`), `web/widgets/battery/styles.js` (`STYLES[name](b, box, view) → {html, charts}`), `widget.js` rendering like
  the other styled widgets; the sample bridge answers the new shape with 24 h of history.
- Manifest: `style` choice, `preview: true`, default `ring`; options `ring` Ring, `cell` Cell, `big` Big, `gauge`
  Gauge, `history` History, `details` Details, `segments` Segments, `strip` Strip; description "Tablet battery level,
  charging and history, in 8 styles".
- Node tests: every style × sizes 2×1 … 12×8 × {full, charging, low, critical, unknown, no history, old page shape
  `{level, charging}` only} clean; `stateOf` words; `estimate` cases (too little history, plug change, rate).
- Docs: `docs/bridge.md` (`battery` shape), `docs/device-checks.md` M16 (each style; plugged-in full reads "Plugged
  in · Full"; History fills over a few hours; a restart keeps the history).

## Calls made after the builder check (owner may override)

- **Receiver:** registered once in `App.onCreate` on the application context (lives as long as the app process), so
  history has no gap when the activity is recreated; each `battery` call also records.
- **Threads:** `BatteryHistory` is `@Synchronized`; the in-memory update happens on the calling thread, the file is
  written on `App.background` with the tmp-file + rename pattern of `LayoutStore`; a corrupt file reads as empty.
- **Thinning** (one point per 5 min, or on a level/plugged change) lives inside `BatteryHistory`.
- **Full:** `status == FULL`, or level 100 while plugged.
- **Refresh:** `pollWhileActive(ctx, 60000, …)`, `ctx.mini` one read (today the widget polls even when hidden).
- **Panel in a desktop browser:** "Battery unavailable" as today; the editor shows the sample battery (24 h of
  history built with the sample bridge's helpers).
- **Temperature:** tenths from Android → `x / 10.0`.

## Owner's answer: the charge limiter

The owner's tablet runs `device/shield-k1/charge-limit.sh`, which keeps the battery between 55 % and 60 % by
switching the charger off at 60 % and back on at 55 %: a sawtooth, rising about 55→60 while charging, then falling
slowly with the charger off. Android keeps reporting `Charging` throughout. The owner chose **"Plugged in · Held"**:
"Charging" (bolt, "Full in …") shows only while the level actually rises; otherwise plugged and not full reads
"Plugged in · Held" — no bolt, no time estimate, green. The thresholds, from the history since the tablet was plugged:

- Charging: the latest level change was a rise, ≤ 15 min ago.
- Held: any other latest change (a fall, or a rise over 15 min ago), or no change in ≥ 30 min plugged.
- No change yet and plugged < 30 min, or no history: Android's status as is.
- "Full in": only from the current climb (the rises back from the latest one, each ≤ 15 min after the one before, a
  fall, a stall or a gap ending it, and the point the first one rose from when that is ≤ 15 min before too), when it
  spans ≥ 10 min and ≥ 2 points; otherwise no time. On the limiter's short climb it may appear only near the top.
- Full is unchanged: status full, or level 100 while plugged.

This is decided in the web layer (`stateOf(b, now)`), so the app keeps sending Android's raw `status`.

## Left to the builder

- Exact vmin sizes as long as the prototype's look holds.

## Risks

- **History gaps** while the app is not running: the line simply has a gap (points are timestamped).
- **Estimate noise** at 1 % steps: needs ≥ 2 points of movement over ≥ 20 minutes.

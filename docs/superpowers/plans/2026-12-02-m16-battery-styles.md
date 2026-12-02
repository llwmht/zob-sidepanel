# M16 Battery Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the app sends battery status, source, temperature, health and 24 h of history; the Battery widget gets 8
styles that read "Plugged in · Held" under the owner's charge limiter.

**Architecture:** Kotlin `BatteryHistory` (pure thinning + file store) fed by an app-wide `ACTION_BATTERY_CHANGED`
receiver; the `battery` bridge reply grows; the web side adds pure `format.js` (`stateOf`, `estimate`) and
`styles.js`, rendered like the other styled widgets.

**Tech Stack:** Kotlin/Android (JUnit JVM tests, `.\gradlew.bat testDebugUnitTest`), vanilla ES modules (`node --test
tests/web/`).

**Spec:** `docs/superpowers/specs/2026-12-02-m16-battery-styles-design.md` ("Calls made after the builder check" and
"Owner's answer: the charge limiter" bind). **Prototype:** `C:\Projects\zob-sidepanel\protos\liquid-glass\battery.html`
(outside git; its `STYLES` are the approved look).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- `battery` reply: `{level, charging, status, plugged, temperature, health, history}`; `level`/`charging` unchanged;
  `status` "charging" | "full" | "discharging" | "unknown" (Android "not charging" → "discharging"); `plugged` "ac" |
  "usb" | "wireless" | null; `temperature` °C one decimal or null; `health` "good" | "overheat" | "dead" |
  "overvoltage" | "cold" | "failure" | "unknown"; `history` `[{t, level, plugged}]` oldest first, ≤ 1 point / 5 min
  unless level or plugged changed, last 24 h.
- Words: "Plugged in · Full"; "Charging · Plugged in" / "· USB" / "· Wireless"; "Plugged in · Held"; "Plugged in";
  "On battery"; "On battery · Low" (≤ 20 %); "Full in 48 min" / "1 h 35 left" (`h mm` from 60 min).
- Held rule (owner's decision, the limiter's 55–60 % sawtooth): plugged and not full → charging only when the latest
  level change since the plug was a rise ≤ 15 min ago; any other change, or none in ≥ 30 min plugged → held (green, no
  bolt, no time). No change yet and plugged < 30 min, or no history → Android's status as is. Full = status full or
  level 100 while plugged.
- Estimate: on battery, last 60 min of history with no plugged change, span ≥ 20 min, level moved ≥ 2 points →
  minutes to 0 %. "Full in" only from the current climb (rises ≤ 15 min apart back from the latest, no fall, from the
  point the first rose from), spanning ≥ 10 min and ≥ 2 points; else no text.
- Colours: battery green `#30d158`, ≤ 20 % orange `#ff9f0a`, ≤ 10 % red `#ff453a`; plugged/charging/full/held green;
  health not good in orange.
- Text ≥ 2vmin, weights 300–600; one cell high: rings/dials become a small mark with the % beside it.
- `style` choice, `preview: true`, default `ring`; options `ring` Ring, `cell` Cell, `big` Big, `gauge` Gauge,
  `history` History, `details` Details, `segments` Segments, `strip` Strip; description "Tablet battery level,
  charging and history, in 8 styles".

## Review Focus

- The owner's tablet: plugged, status "charging", level flat at 57 % for hours → "Plugged in · Held", no "Full in".
- An older page or the sample bridge sending only `{level, charging}`: every style renders, no "undefined".
- History with a gap (app not running for hours): the History line breaks at the gap instead of drawing a slope.
- App restart: history survives; a corrupt `battery-history.json` is replaced, the app does not crash.
- Level 100 while plugged with status "charging": "Plugged in · Full".

## Tasks

### Task 1: App — battery details and history
Files: create `app/src/main/kotlin/io/github/llwmht/sidepanel/BatteryHistory.kt`; modify `DeviceHandlers.kt`
(`battery`), `App.kt` (receiver in `onCreate`), `docs/bridge.md` (battery row); test
`app/src/test/kotlin/io/github/llwmht/sidepanel/BatteryHistoryTest.kt`.
- `class BatteryHistory(dir: File, save: (Runnable) -> Unit)`: `@Synchronized fun record(now: Long, level: Int,
  plugged: String?)`, `@Synchronized fun points(now: Long): List<Point>` (24 h trim), `data class Point(t, level,
  plugged)`; loads `battery-history.json` lazily, corrupt → empty; saves via `save` with tmp + rename like
  `LayoutStore`.
- A pure `fun batteryJson(level, scale, status, plugged, temperatureTenths, health, history): JSONObject` (or
  equivalent mapping functions) so the Android constants → words mapping is unit-tested.
- Tests: thinning (same level within 5 min → 1 point; level change → new point; plugged change → new point; 5 min
  → new point); 24 h trim; restart reads the file; corrupt file → empty and overwritten; status/plugged/health
  mapping incl. "not charging" → "discharging"; temperature 315 → 31.5; scale ≠ 100.
- Commit `feat(app): battery status, source, temperature, health and 24 h history`.

### Task 2: Web — state, estimate and four styles
Files: create `web/widgets/battery/format.js`, `web/widgets/battery/styles.js`; test `tests/web/battery-styles.test.js`.
- `stateOf(b, now) → {kind, words, colour, time}` (kind full / charging / held / plugged / battery);
  `estimate(history, now) → minutes | null`; `STYLES.ring/cell/big/gauge(b, box, view) → {html, charts}` from the
  prototype, `view = {now, idPrefix}`.
- Tests: the Review Focus states (flat 57 % plugged for 2 h → held; rising → charging with time; < 30 min history →
  Android status; 100 % plugged charging → full; `{level, charging}` only); estimate cases (too short, plug change,
  < 2 points, a real rate); the four styles × sizes `[[2,1],[3,1],[6,1],[9,1],[2,2],[3,2],[6,2],[3,4],[4,4],[8,4],
  [12,8],[2,8]]` × {full, charging, held, low 18 %, critical 7 % overheat, unknown, old shape} clean.
- Commit `feat(battery): state, estimate and the Ring, Cell, Big and Gauge styles`.

### Task 3: Web — History, Details, Segments, Strip, manifest, samples
Files: `web/widgets/battery/styles.js`, `web/widgets/battery/manifest.json`, `web/editor/sample-bridge.js` (new shape,
24 h history with a charge period, using its `series`/`iso` helpers); tests in `tests/web/battery-styles.test.js`.
- The four styles from the prototype; History breaks its line at gaps > 15 min, falls back to Big under 1 h of
  history or without room; Details shows as many rows as fit. `STYLE_NAMES` in manifest order.
- Tests: the matrix for all 8; History path has a break (`M` twice) for a gapped history; manifest order, default,
  description.
- Commit `feat(battery): History, Details, Segments and Strip styles, the style setting`.

### Task 4: Widget, CSS, docs
Files: rewrite `web/widgets/battery/widget.js`; `web/widgets/widgets.css` (drop unused `.bt-*`); `docs/device-checks.md`
M16 (CRLF).
- Render path as `web/widgets/claude-code/widget.js`; `pollWhileActive(ctx, 60000, …)`; `ctx.mini` one read; bridge
  error → "Battery unavailable".
- Device checks: each style; plugged under the limiter reads "Plugged in · Held" after 30 min; "Charging" with a bolt
  when the limiter lets it charge; History fills over a few hours and survives an app restart.
- Commit `feat(battery): widget renders the chosen style`.

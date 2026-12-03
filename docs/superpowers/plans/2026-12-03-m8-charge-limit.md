# M8 Charge Limit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On any rooted device, the app holds the battery between two levels by toggling a charger switch it finds
itself from a list of known switches.

**Architecture:** Pure Kotlin logic (`ChargeLimit.kt`: switch list, decision, detection verdict, threshold check)
under a `ChargeController` that talks to the device only through a `Shell` (one long-lived `su` process,
`RootShell.kt`) and a `KeyValue` store. `App` feeds it every `ACTION_BATTERY_CHANGED` and a 60 s tick; the native
Settings page gets a "Charge limit" section.

**Tech Stack:** Kotlin/Android, JUnit JVM tests (`.\gradlew.bat :app:testDebugUnitTest`), no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-m8-charge-limit-design.md`

## Global Constraints

- English everywhere; commits in the owner's name (Thomas Weill), **no Co-Authored-By line, no AI signature**; no new
  dependencies; `app/build.gradle.kts` is not touched (another session bumps the version there).
- Only paths from the switch list are ever written; nothing is written unless the user pressed "Find the charger
  switch" or the limit is on (and the one "on" write when the limit is turned off or found off at start).
- Defaults: Stop at 60 %, Resume at 55 %. Valid: both in 20–100, Resume ≤ Stop − 5.
- Detection runs only with root, plugged in, level ≤ 95 %.
- One `su` process for the app's lifetime (re-opened if it dies), never one `su` per write.
- State words, exactly: "Root not available", "Root access was refused", "Plug in the charger to test", "Charge the
  battery below 95 % to test", "Testing <label>…", "No known switch works on this device", "No current reading on
  this device: the test cannot run", "Switch not found, find it again", "Now: charging", "Now: held (charger off)",
  "Limit off".
- Settings help line, exactly: "If the tablet stops charging, untick Limit charging. If that does not help, restart it."

## Review Focus

- Root refused or revoked after a switch was saved: no crash, state "Root access was refused", nothing pretends to
  hold. Test in Task 2 (`rootRefusedShowsState`).
- Thresholds typed as empty, letters, 100/100 or Resume above Stop: refused with the old values kept. Test in Task 1
  (`thresholdChecks`) and the Settings field handler uses `validThresholds`.
- Level exactly at Stop or Resume, and the first broadcast after app start between the two with a saved decision of
  "off": stays off. Test in Task 1 (`decisionAtBoundsAndMemory`) and Task 2 (`resumesSavedDecisionAfterRestart`).
- Detection pressed while the limiter holds the charger off: the saved switch is set on first, so the baseline is a
  charging one. Test in Task 2 (`detectionTurnsSavedSwitchOnFirst`).
- Unplugged while held: broadcasts still write "off" (harmless; the tick stops) and the state reads the decision;
  replugging does not restart charging above Resume. Test in Task 2 (`replugWhileHeldWritesOffAgain`).

---

### Task 1: Pure charge-limit logic

**Files:**
- Create: `app/src/main/kotlin/io/github/llwmht/sidepanel/ChargeLimit.kt`
- Test: `app/src/test/kotlin/io/github/llwmht/sidepanel/ChargeLimitTest.kt`

**Interfaces:**
- Produces:
  - `data class ChargeSwitch(val label: String, val path: String, val on: String, val off: String)`
  - `val KNOWN_CHARGE_SWITCHES: List<ChargeSwitch>` — the spec's table, in that order (K1 bq2419x first).
  - `fun chargeDecision(level: Int, stop: Int, resume: Int, last: Boolean?): Boolean` — true = charger on.
    level ≥ stop → false; level ≤ resume → true; between → `last ?: true`.
  - `fun validThresholds(stop: Int, resume: Int): Boolean`
  - `fun switchWorks(baseline: List<Long>, cut: List<Long>): Boolean` — averages of each list; false when either list
    is empty or `abs(avg(baseline)) < NEAR_ZERO_CURRENT`; true when `avg(cut)` is non-zero with the opposite sign.
  - `const val NEAR_ZERO_CURRENT = 10L` (raw units: µA or mA, both kernels; adjust in Task 5 if the K1 says otherwise).

- [ ] **Step 1: Write the failing tests**

```kotlin
@Test fun decisionAtBoundsAndMemory() {
    assertFalse(chargeDecision(60, 60, 55, true))
    assertTrue(chargeDecision(55, 60, 55, false))
    assertFalse(chargeDecision(57, 60, 55, false))
    assertTrue(chargeDecision(57, 60, 55, true))
    assertTrue(chargeDecision(57, 60, 55, null))
}
@Test fun thresholdChecks() {
    assertTrue(validThresholds(60, 55)); assertTrue(validThresholds(100, 20))
    assertFalse(validThresholds(60, 56)); assertFalse(validThresholds(100, 100))
    assertFalse(validThresholds(19, 10)); assertFalse(validThresholds(101, 60))
}
@Test fun switchWorksEitherSign() {
    assertTrue(switchWorks(listOf(-900_000, -1_000_000), listOf(300_000, 280_000)))  // K1: µA, negative charging
    assertTrue(switchWorks(listOf(800, 900), listOf(-250, -300)))                     // mA, positive charging
}
@Test fun switchThatDoesNothingFails() = assertFalse(switchWorks(listOf(-900, -950), listOf(-880, -900)))
@Test fun nearZeroBaselineFails() = assertFalse(switchWorks(listOf(3, -2, 4), listOf(-300)))
@Test fun emptyReadingsFail() = assertFalse(switchWorks(emptyList(), listOf(-300)))
@Test fun knownListStartsWithTheShield() = assertEquals("/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state", KNOWN_CHARGE_SWITCHES.first().path)
```

- [ ] **Step 2: Run** `.\gradlew.bat :app:testDebugUnitTest --tests "*ChargeLimitTest"` — Expected: FAIL (unresolved references).
- [ ] **Step 3: Implement** the Interfaces block in `ChargeLimit.kt`.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(charge): the charge limit's switch list, decision and detection verdict`

### Task 2: Root shell and ChargeController

**Files:**
- Create: `app/src/main/kotlin/io/github/llwmht/sidepanel/RootShell.kt`
- Create: `app/src/main/kotlin/io/github/llwmht/sidepanel/ChargeController.kt`
- Test: `app/src/test/kotlin/io/github/llwmht/sidepanel/ChargeControllerTest.kt` (fake `Shell`, `MapStore` from
  `SpotifyAuthTest.kt`, a no-op sleep)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `fun interface Shell { fun run(cmd: String): String? }` — stdout trimmed, or null when the shell could not run it
    (no root, refused, died and could not re-open).
  - `class RootShell : Shell` — one `su` process; writes `cmd; echo <marker>` to its stdin and reads stdout up to the
    marker; on IOException or a dead process, closes it and opens a new one once, then returns null. `@Synchronized`.
  - `class ChargeController(shell: Shell, store: KeyValue, apiCurrent: () -> Long?, sleep: (Long) -> Unit)`:
    - `val enabled: Boolean`, `val stop: Int`, `val resume: Int`, `val switch: ChargeSwitch?` (saved path looked up
      in `KNOWN_CHARGE_SWITCHES`).
    - `fun onStart()` — limit off and a switch saved → write its on value once.
    - `fun onBattery(level: Int, plugged: Boolean)` — remembers level/plugged; when enabled with a switch: decide with
      the saved last decision, save it, write the value (also called by the tick with the remembered values).
    - `fun setEnabled(on: Boolean)` — off → writes the on value once.
    - `fun setThresholds(stop: Int, resume: Int): Boolean` — false and nothing saved when not valid.
    - `fun detect(level: Int, plugged: Boolean): String` — blocking (call off the UI thread); returns the state words
      or "Found: <label>"; pauses `onBattery` writes while running.
    - `fun state(): String` — the state line (Global Constraints words).
  - Store keys (in a `"charge"` SharedPreferences through `PrefsKeyValue`): `enabled`, `stop`, `resume`, `switch`
    (path), `last` (`"on"`/`"off"`), `rootRefused`.
  - Root check: `shell.run("id")` contains `uid=0`; null → "Root not available" (or "Root access was refused" if the
    `su` binary exists: `File("/system/xbin/su")`/`/system/bin/su`/`/sbin/su`).
  - File check: `shell.run("test -e '<path>' && echo y") == "y"`; a saved switch that fails it → state
    "Switch not found, find it again", no write.
  - Current: `shell.run("cat /sys/class/power_supply/battery/current_now")?.toLongOrNull() ?: apiCurrent()`; 5
    readings 1 s apart after a 4 s wait, for both baseline and cut (constants, tuned in Task 5).

- [ ] **Step 1: Write the failing tests**, one per behaviour, asserting on the commands the fake shell received:
  - `holdsAtStop`: enabled, K1 switch saved, `onBattery(60, true)` → last command `echo disabled > '<K1 path>'`; `state()` == "Now: held (charger off)".
  - `replugWhileHeldWritesOffAgain`: after `holdsAtStop`, `onBattery(59, true)` → writes `disabled` again.
  - `resumesAtResume`: `onBattery(55, true)` after held → `echo enabled > …`; state "Now: charging".
  - `resumesSavedDecisionAfterRestart`: store `last=off`, new controller, `onBattery(57, true)` → writes `disabled`.
  - `turningOffWritesOnOnce`: held, `setEnabled(false)` → exactly one `echo enabled`; later `onBattery(70, true)` writes nothing; state "Limit off".
  - `startWithLimitOffRestoresCharging`: store has switch, enabled false, `onStart()` → one `echo enabled`.
  - `missingSwitchFileWritesNothing`: `test -e` answers "" → no `echo`; state "Switch not found, find it again".
  - `rootRefusedShowsState`: shell returns null for everything → `detect(50, true)` == "Root not available"/"Root access was refused" as per the `su` check; `onBattery` throws nothing.
  - `detectNeedsPluggedAndBelow95`: `detect(50, false)` == "Plug in the charger to test"; `detect(96, true)` == "Charge the battery below 95 % to test"; no `echo` sent.
  - `detectFindsTheSwitchThatFlipsTheCurrent`: only the 3rd known path exists; fake `cat current_now` gives -900 before its off write and 300 after → returns "Found: <label of 3rd>", saved `switch` is its path, last command restores its on value.
  - `detectionTurnsSavedSwitchOnFirst`: K1 saved and held; `detect` sends `echo enabled > '<K1 path>'` before any other `echo`.
  - `noSwitchWorks`: currents never flip → "No known switch works on this device", every tested switch got its on value back.
  - `noCurrentReading`: `cat` null and `apiCurrent` null → "No current reading on this device: the test cannot run".
- [ ] **Step 2: Run** `.\gradlew.bat :app:testDebugUnitTest --tests "*ChargeControllerTest"` — Expected: FAIL.
- [ ] **Step 3: Implement** `RootShell` and `ChargeController` as in the Interfaces block. Values are single-quoted in commands; paths only come from `KNOWN_CHARGE_SWITCHES`.
- [ ] **Step 4: Run** the same command, then the whole suite `.\gradlew.bat :app:testDebugUnitTest` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(charge): a controller holds the battery between two levels through one root shell`

### Task 3: Wire it into the app and the Settings page

**Files:**
- Modify: `app/src/main/kotlin/io/github/llwmht/sidepanel/App.kt` (field `charge`, the existing battery receiver, `onCreate`)
- Modify: `app/src/main/kotlin/io/github/llwmht/sidepanel/SettingsActivity.kt` (new section after "Night: turn the screen off")

**Interfaces:**
- Consumes: Task 2's `ChargeController`.
- Produces: `App.charge: ChargeController`.

- [ ] **Step 1: App.** `val charge by lazy { ChargeController(RootShell(), PrefsKeyValue(getSharedPreferences("charge", MODE_PRIVATE)), { getSystemService(BatteryManager::class.java)?.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW)?.takeIf { it != Long.MIN_VALUE } }, Thread::sleep) }`. Root calls never run on the main thread: the battery receiver posts `charge.onBattery(level, plugged != 0)` to `background`; `onCreate` posts `charge.onStart()`; a main-looper `Runnable` every 60 s posts `charge.onBattery` with the last values while `charge.enabled` and the last broadcast said plugged (the controller ignores it when no switch is saved).
- [ ] **Step 2: Settings section.** Title "Charge limit"; grey line "Keeps the battery between two levels while plugged in. Needs root."; button "Find the charger switch" (disabled while running; runs `app.charge.detect(level, plugged)` on `app.background`, shows the result in the state line); a grey line with the found switch ("Switch: <label> — <path>" or "Switch: none yet"); a "Limit charging" `CheckBox` (`setEnabled`), enabled only when a switch is saved; two number `EditText`s "Stop at" / "Resume at" (%), saved on focus loss through `setThresholds`, reverted to the saved values when it returns false; the state line (`charge.state()`, refreshed in `onResume` and after each action); the help line from Global Constraints.
- [ ] **Step 3: Build** `.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest` — Expected: BUILD SUCCESSFUL.
- [ ] **Step 4: Commit** `feat(charge): the Settings page finds the charger switch and sets the limit`

### Task 4: Docs

**Files:**
- Create: `device/README.md` — what the charge limit does, the detection, the switch list (link to `ChargeLimit.kt`), how to find a switch by hand (`ls /sys/class/power_supply/*/`, as root `echo <off> > <file>`, watch `current_now` change sign, `echo <on>` back) and add its line, and "if it stops charging, restart".
- Modify: `device/shield-k1/README.md` — `charge-limit.sh` superseded by the app's limit (like `night.sh`); remove it from `/data/adb/service.d/` before turning the app's limit on; do not run both.
- Modify: `docs/PLAN.md` M8 — root screen-off dropped (device admin does it without root), "device profiles" are the switch list; link the spec.
- Modify: `docs/device-checks.md` — new section `## Charge limit (PLAN M8)` (the `## M8` heading already belongs to widget styles) with the checks of Task 5.
- [ ] **Step 1:** Write the four changes.
- [ ] **Step 2: Commit** `docs(charge): how the charge limit works and how to add a device`

### Task 5: Check on the owner's K1

Ask the owner before Step 2; the rest needs no OK. Never tap Shortcuts or macro keys; the owner's layout is not touched.

- [ ] **Step 1:** `adb install -r app/build/outputs/apk/debug/app-debug.apk`; open Settings on the tablet (`am start -n io.github.llwmht.sidepanel/.SettingsActivity`).
- [ ] **Step 2 (owner's OK):** move `/data/adb/service.d/charge-limit.sh` to `/data/local/tmp/charge-limit.sh.bak` and kill its running loop; the switch reads `enabled`.
- [ ] **Step 3:** Tap "Find the charger switch"; the owner accepts the Magisk prompt once. Expected: "Found: TI bq2419x (Shield K1)". If not, log the readings and tune `NEAR_ZERO_CURRENT` / waits in Task 1–2 constants, with a test.
- [ ] **Step 4:** Limit on, Stop = current level, Resume = level − 5: switch reads `disabled` within a broadcast or 60 s; `current_now` turns positive. Unplug and replug (owner) → still `disabled`. Set Stop above the level → `enabled`.
- [ ] **Step 5:** Limit off → `enabled`. Force-stop the app with the limit on and held → after it restarts, still `disabled`. Set back 60/55 with the limit on (the owner's choice), and check `logcat` shows one Magisk grant, not one per write.
- [ ] **Step 6:** Tick the checks in `docs/device-checks.md`; commit any tuning.

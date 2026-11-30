# M9 PC Stats Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- The PC stats widget gets 9 selectable styles that adapt to any cell.
- The Windows agent sends the core loads, the CPU clock, the network throughput and the disks.

**Architecture:**
- **Agent:** it extends `StatsReading`/`StatsSampler` with new fields. A small `NetCounter` and the disk
  reading stay testable behind fakes.
- **Web side:** the PC styles are pure functions in `web/widgets/pc-stats/styles.js`, built like
  Markets' (an HTML string plus SVG chart callbacks).
- **Shared code:** the geometry helpers move from Markets' `draw.js` to a shared `web/widgets/draw.js`.
- **Editor:** the existing style picker is reused, with a generic key.

**Tech Stack:** Vanilla ES modules, `node --test`, C# .NET 10 with xUnit (agent), LibreHardwareMonitor, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-m9-pc-stats-styles-design.md`

**Visual reference:** `C:\Projects\zob-sidepanel\protos\liquid-glass\pc-stats.html` (outside git, approved).
- Port its `STYLES`: Gauges, Chart, Meters, Rings, 'Rings only', History, Cores, Network and Disks.
- Also port its helpers `fit`, `spark`, `gaugeSvg`, `gaugeEl` and `ringsSvg`.
- Leave its sample data, nav and glass behind.
- If it is opened in a browser that is not 16:10, it wraps itself in a 1280×800 frame. Read the source,
  not the screenshot.

## Global Constraints

- English everywhere. Commits are in the owner's name with no Co-Authored-By line or AI signature. Keep
  each file's line endings (CRLF or LF) as they are.
- No new npm, Gradle or NuGet dependency.
- **Text:** text never goes below 2vmin, and weights are 300–600 only (`.w` text rules in `widgets.css`).
- **Escaping:** every string from the PC reaches the HTML escaped: the PC name, the GPU name, drive
  names and labels.
- **Colors:** CPU `#ff9f0a`, GPU `#30d158`, memory and download `#64d2ff`, upload `#bf5af2`, hot
  `#ff453a`. A temperature ≥ its warning setting (`cpuTempWarn` default 85, `gpuTempWarn` default 80)
  turns its value and drawing red.
- **Style setting:** `style` is a choice with `preview: true`, default `gauges`. Its options, in order:
  `gauges` Gauges, `chart` Chart, `meters` Meters, `rings` Rings, `ringsOnly` Rings only, `history`
  History, `cores` Cores, `network` Network, `disks` Disks.
- **New stats fields:** all optional.
  - `cpu.cores: number[]` and `cpu.clockGHz: number`.
  - `net: {down, up}` in MB/s (10⁶ bytes), summed over the interfaces that are up, excluding loopback
    and tunnel.
  - `history.netDown[]` and `history.netUp[]`, 60 points like the other histories.
  - `disks: [{name, label, sizeGB, usedGB, rateMBs}]`: fixed and ready drives only, sorted by letter,
    at most 8. `rateMBs` is null when it is unknown.
  - Disk space is read at most once a minute.
- **Missing data:**
  - Cores and Network show "Needs a newer agent" when `cores` or `net` is missing.
  - Disks shows "Needs a newer agent" when `disks` is missing, and "No drives" when it is empty.
  - No GPU (`gpu: null`) shows "—" with an empty track in place of its value.
- **Thresholds:**
  - Disk bars: orange above 75 % used, red above 90 %.
  - Free space: "312 GB free"; from 1000 GB it shows as TB with one decimal, dropping ".0".
- **Picker key:**
  - `pickerKey(widget, settings)` returns `id|w×h|` followed by `JSON.stringify` of the settings
    without `style`, with keys sorted.
  - Example: `pickerKey({id:'markets-1',w:4,h:4}, {style:'tiles', symbols:'AAPL', period:'1mo'})`
    gives `'markets-1|4×4|{"period":"1mo","symbols":"AAPL"}'`.
- **Commands:**
  - Web: `node --test "tests/web/**/*.test.js"`.
  - Agent: `dotnet test agent/ZobAgent.sln`.
  - App: `./gradlew.bat :app:testDebugUnitTest` (unchanged by this plan).

## Review Focus

1. **A PC with no GPU,** or a reading without temperature (non-admin agent): every style renders with no
   `NaN`, `undefined` or `null` in the HTML. Pinned in Task 3.
2. **An older agent** (no `cores`, `net` or `disks`): Cores, Network and Disks show "Needs a newer
   agent", and the other 6 styles are unaffected. Pinned in Task 3.
3. **A network counter reset** (an adapter reconnects, or the counter wraps) gives a rate of 0, never
   a negative one. Pinned in Task 1.
4. **Hostile names:** a PC, GPU or drive name with `<`, `&` or `"` shows literally. Pinned in Task 3.
5. **Unmount during a poll:** no write into removed DOM, and no timer survives. This is kept from
   today's widget and checked in Task 4's review.

---

### Task 1: Agent sends cores, clock, network and disks

**Files:**
- Modify: `agent/ZobAgent/Stats/StatsSampler.cs` (`StatsReading`, `Tick`, `Json`)
- Modify: `agent/ZobAgent/Stats/LhmSource.cs`
- Create: `agent/ZobAgent/Stats/NetCounter.cs`
- Create: `agent/ZobAgent/Stats/DiskReader.cs`
- Modify: `docs/agent.md` (the `stats` paragraph, ~line 116)
- Test: `agent/ZobAgent.Tests/StatsSamplerTests.cs`, `agent/ZobAgent.Tests/NetCounterTests.cs` (new)

**Interfaces:**
- `StatsReading` gains optional trailing parameters with defaults, so the existing callers and tests
  still compile: `double[]? Cores = null, double? ClockGHz = null, double? NetDown = null,
  double? NetUp = null, IReadOnlyList<DiskReading>? Disks = null`.
- `public record DiskReading(string Name, string? Label, double SizeGB, double UsedGB, double? RateMBs)`.
- `public class NetCounter(Func<DateTime> now)`, with
  `public (double? Down, double? Up) Sample(long rxBytes, long txBytes)`.
  - The first call returns `(null, null)`.
  - After that it returns MB/s (10⁶ bytes) over the elapsed time.
  - A counter that went down gives 0.
- `public static class DiskReader`, with `public static IReadOnlyList<DiskReading> Read()`: `DriveInfo`
  drives that are `Fixed` and `IsReady`, sorted by name, at most 8, and any drive that throws is
  skipped.

- [ ] **Step 1: Write the failing tests.**
  - `NetCounterTests`:
    - The first sample is null.
    - 10,000,000 bytes received over 2 s gives 5.0.
    - Counters going down give 0.
  - `StatsSamplerTests`:
    - `JsonHasNewFields`: a reading with cores `[10,20]`, clock 4.6, net 42.3/3.1 and one disk gives
      JSON with `cpu.cores`, `cpu.clockGHz`, `net.down`, `net.up` and `disks[0]` with
      `{name, label, sizeGB, usedGB, rateMBs}`, rounded to 1 decimal.
    - `JsonOmitsMissingNewFields`: the old 9-argument reading gives no `cores`, `clockGHz`, `net` or
      `disks` keys.
    - `NetHistoryCappedAtSixty`: after 61 ticks, `history.netDown` has 60 points.
- [ ] **Step 2: Run `dotnet test agent/ZobAgent.sln`.** Expected: FAIL (it does not compile).
- [ ] **Step 3: Implement.**
  - `LhmSource`:
    - Set `IsStorageEnabled = true`.
    - Cores: the CPU `SensorType.Load` sensors named `"CPU Core #n Thread #m"` when present, otherwise
      `"CPU Core #n"`, ordered by core then thread.
    - Clock: the average of the `SensorType.Clock` sensors named `"Core #n"`, ÷ 1000.
    - Network: the sum of `NetworkInterface.GetAllNetworkInterfaces()` that are `OperationalStatus.Up`,
      excluding `Loopback` and `Tunnel`, read through `GetIPv4Statistics().BytesReceived/BytesSent`,
      fed to a `NetCounter`.
    - Disks: `DiskReader.Read()` cached for 60 s.
    - Activity: each storage hardware's `SensorType.Throughput` sensors ("Read Rate" + "Write Rate",
      in bytes/s, ÷ 10⁶) matched to a drive when the hardware name contains the drive's volume or
      model, otherwise null. This is the shortcut the spec allows.
  - `StatsSampler`: add the `netDown`/`netUp` histories and write the new JSON fields only when they
    are not null.
  - `docs/agent.md`: add the fields to the `stats` line.
- [ ] **Step 4: Run `dotnet test agent/ZobAgent.sln`.** Expected: PASS. Note in the report that the
  `LhmSource` changes are not unit-tested, because they need the hardware.
- [ ] **Step 5: Commit** `feat(agent): stats send core loads, CPU clock, network throughput and disks`.

### Task 2: Shared draw helpers, PC manifest, sample data, generic picker key

**Files:**
- Create: `web/widgets/draw.js`. Move `esc`, `smooth`, `linePath`, `fitGrid`, `cells` and `boxFor`
  there from `web/widgets/markets/draw.js`, which re-exports them so that the Markets imports and
  tests still work.
- Modify: `web/widgets/pc-stats/manifest.json` (add `style` first; keep the two warn settings)
- Modify: `web/editor/sample-bridge.js` (`pcState().stats`)
- Modify: `web/editor/style-picker.js` (`pickerKey`)
- Test: `tests/web/model.test.js` (pickerKey), `tests/web/sample-bridge.test.js`, `tests/web/markets.test.js` (must still pass)

**Interfaces:**
- Produces: the `web/widgets/draw.js` exports above, the generic `pickerKey`, and sample stats with:
  - 16 cores `[38,12,64,8,22,5,71,15,30,9,18,44,6,27,11,52]`;
  - `clockGHz: 4.6`;
  - `net: {down: 42.3, up: 3.1}`, with `history.netDown/netUp` of 60 points;
  - 3 disks: C: "Samsung 990 Pro" 1000/688 GB at 12 MB/s, D: "Games" 2000/1860 GB idle, E: "Backup"
    4000/1200 GB idle.

- [ ] **Step 1: Write the failing tests.**
  - `pickerKey` example from the Global Constraints. The old Markets assertion is replaced by it.
  - The sample bridge's `pc.state` has the new fields with the values above.
- [ ] **Step 2: Run the web tests.** Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test "tests/web/**/*.test.js"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: shared draw helpers, PC stats style setting and sample data, generic picker key`.

### Task 3: The 9 PC styles and their CSS

**Files:**
- Create: `web/widgets/pc-stats/styles.js`
- Modify: `web/widgets/widgets.css`: add the `.pcs-*` style classes, ported from the prototype's CSS
  (gauges, rings, meter/seg, lanes/cols, strip). Rename the proto classes with a `pcs-` prefix, and
  keep the existing `.pcs` root rule.
- Test: `tests/web/pc-stats-styles.test.js` (new)

**Interfaces:**
- Consumes: `web/widgets/draw.js` (Task 2), and `formatTemp`/`formatGB` from `pc-stats/format.js`
  where they fit.
- Produces:
  - `export const STYLE_NAMES` (the 9 option values, in order).
  - `export const STYLES`, keyed by value, with
    `STYLES[s](stats, box, view) → {html: string, charts: ((w,h) => string)[]}`.
    - `stats` is the `pc.state` `stats` object.
    - `box` is `{w, h, u}`.
    - `view` is `{cpuWarn, gpuWarn, name}`, where `name` is the PC name.
  - Chart placeholders are `<div class="mk-chart" data-c="i">`, the same class the Markets widget
    fills.

- [ ] **Step 1: Write the failing tests** using the sample stats (Task 2's values):
  - `allSizes`: every style at
    `[[2,1],[3,2],[4,4],[3,4],[6,2],[9,2],[8,4],[12,8]]` has html and every `charts[i](200,80)` free
    of `NaN`, `undefined` and `null`.
  - `noGpu`: with `gpu: null` and no GPU history, every style at every size passes the same check.
  - `noTemp`: with `cpu.tempC: null`, the same.
  - `olderAgent`: without `cores`/`net`/`disks`, Cores, Network and Disks contain
    `Needs a newer agent`. With `disks: []`, Disks contains `No drives`.
  - `escapes`: a PC name `<b>&` and a drive label `"x"<i>` never appear raw.
  - `hotTurnsRed`: with `cpu.tempC: 90` and `cpuWarn` 85, the Gauges html contains `#ff453a`.
  - `diskColors`: a drive at 93 % used gets `#ff453a`, one at 80 % gets `#ff9f0a`. Free space
    formats as `312 GB free` and `2.8 TB free`.
  - `coresGrid`: 16 cores in `boxFor(4,4)` render 16 squares.
- [ ] **Step 2: Run** `node --test tests/web/pc-stats-styles.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Port the prototype styles, with these changes:
  - Compute `gw`/`gh` with `cells()`.
  - Read every value from `stats` and the warn thresholds from `view`.
  - Escape every name.
  - Apply the text floor.
  - Use the missing-data texts above.
- [ ] **Step 4: Run** `node --test "tests/web/**/*.test.js"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(pc-stats): nine styles that adapt to the cell`.

### Task 4: PC stats widget runtime

**Files:**
- Modify: `web/widgets/pc-stats/widget.js`: keep the 2 s `pollWhileActive`, the `pcView` states, the
  bridge-unavailable placeholder and the CPU note. Replace the fixed tiles and chart with the chosen
  style.

**Interfaces:**
- Consumes: `STYLES` (Task 3), `ctx.settings.style` (an unknown value falls back to `gauges`), and
  `cpuTempWarn`/`gpuTempWarn`.

The behaviour, the same as the Markets widget (`web/widgets/markets/widget.js`, read it):
- **Render:** `body.innerHTML = html`, then fill every `.mk-chart` with
  `<svg viewBox="0 0 W H">` at its pixel size.
- **When it renders:** on each poll result, and on a `ResizeObserver` of the cell, at most once per
  frame.
- **Size:** `u = min(innerWidth, innerHeight)/100`, and the box is the measured content box.
- **States:** the title, message and states stay as they are today. The CPU note is shown under the
  style when present.
- **Unmount:** stops the poll and the observer, with a `dead` guard after each await.

- [ ] **Step 1:** Run `node --test "tests/web/**/*.test.js"` (it must stay PASS). The controller checks
  the rendering in a browser.
- [ ] **Step 2: Commit** `feat(pc-stats): render the chosen style`.

### Task 5: Docs and device checks

**Files:**
- Modify: `docs/device-checks.md`. Add an "M9 PC stats styles" section with these checks:
  - each of the 9 styles at 4×4, 9×2 and 3×2;
  - Cores shows the PC's real number of logical cores;
  - Network moves during a download;
  - Disks lists every fixed drive with the right free space;
  - with the old agent, Cores, Network and Disks say "Needs a newer agent";
  - after reinstalling the agent, they fill in;
  - a hot CPU (or a warning lowered to 40 °C) turns red.

- [ ] **Step 1:** Write the section.
- [ ] **Step 2: Commit** `docs: M9 device checks`.

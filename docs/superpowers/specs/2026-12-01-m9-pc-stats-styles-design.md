# M9 — PC stats styles and new PC data

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/pc-stats.html` (not in git). The owner approved these 9 styles: Gauges,
Chart, Meters, Rings, Rings only, History, Cores, Network and Disks. Each is shown at 4×4, 8×4, 3×4,
6×2, 3×2 and 9×2. Hero and Details were dropped.

## Intent

This is the second widget to get styles, after Markets (M8). The owner picks a style per instance in the
editor, through the picker M8 built, and every style adapts to any cell size or shape. The owner also wants
data the PC agent does not send yet:
- the load of each CPU core and the CPU clock,
- the network throughput,
- the disks.

**Goals**
- PC stats gets a `style` setting with live thumbnails (default `gauges`), drawn by 9 pure style
  functions like Markets'.
- The Windows agent adds `cores`, `clockGHz`, `net` and `disks` to `stats`. The tablet passes them through
  unchanged.
- Cores, Network and Disks show "Needs a newer agent" when the PC's agent does not send their data yet.
  The other 6 styles work with today's data.

**Non-goals**
- GPU power, VRAM, fans and uptime. They were only for Details, which was dropped.
- A Period setting: the history stays the last 5 minutes.
- Any change to the other PC widgets.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8.
- Polling more often than today. The widget polls every 2 s while shown, and the agent samples every
  5 s and only while a tablet is asking.

## Data

**Today:** `pc.state` → `stats` is `{cpu: {load, tempC, powerW, note?}, gpu: {name, load, tempC} or null,
ram: {usedGB, totalGB}, history: {cpuLoad[], cpuTemp[], gpuLoad[], gpuTemp[]}}`. The history holds 60
points, one every 5 s.

**New fields:** each one is optional. A missing field means an older agent or no reading.

| Field | Shape | Source on the PC |
|---|---|---|
| `cpu.cores` | `number[]`, load % per logical core, in order | LibreHardwareMonitor, CPU `Load` sensors named `CPU Core #n` (and `#n Thread #m` on SMT CPUs, which give the logical-core loads) |
| `cpu.clockGHz` | number, the average of the core clocks | LHM CPU `Clock` sensors `Core #n`, in MHz ÷ 1000 |
| `net` | `{down, up}` in MB/s (1 MB = 10⁶ bytes), the sum over the network interfaces that are up and are not loopback or tunnel | .NET `NetworkInterface.GetIPv4Statistics()` byte counters, differenced between two samples |
| `history.netDown`, `history.netUp` | 60 points each, like the other histories | the sampler |
| `disks` | `[{name, label, sizeGB, usedGB, rateMBs}]`, fixed drives only, in letter order, at most 8 | `DriveInfo` for the letter (`"C:"`), volume label, size and free space. `rateMBs` (read + write in MB/s) comes from the LHM storage `Throughput` sensors when the drive maps to one, and is null otherwise |

- **Sampling:** the new readings are taken in the same 5 s sampler tick as today, and only while a
  tablet is asking (the existing 2-minute window).
- **Disk space:** `DriveInfo` is cheap, but drive space changes slowly, so it is read at most once a
  minute.
- **Failures:** an interface or drive that throws is skipped. The agent never fails the whole `/state`
  because of one of them.
- **Docs:** `docs/agent.md` documents the new fields.
- **Sample bridge:** the editor's sample bridge returns them too, with the prototype's values: 16 cores,
  4.6 GHz, Ethernet 42.3 / 3.1 MB/s with history, and drives C:, D: and E:.

## The 9 styles

The layouts follow the prototype. The code works from the cell's pixel size, using `cells({w,h,u})`
from Markets' `draw.js`. That helper moves to a shared module (see Code shape).

**Colors:** CPU is orange `#ff9f0a`, GPU green `#30d158`, memory blue `#64d2ff`, upload purple
`#bf5af2`.

**Warning thresholds:** a temperature at or above its threshold (the widget's existing `cpuTempWarn` and
`gpuTempWarn` settings) turns red `#ff453a`, both its value and its drawing. This follows the prototype:
the orange stage that `level()` gives today is not used, since orange is already the CPU's color.

| Style | Layout |
|---|---|
| **Gauges** (default) | One 240° dial per part, with a gradient arc and a white end dot. The value sits inside: °C for CPU and GPU, % for memory. The name goes under the value, but only when the dial is at least 9vmin. When tall (4+ cells), each dial gets its own caption ("23% load", "14.2 of 25.9 GB") and a 5-minute line scaled to its own range. In a strip, each dial has its caption and line beside it. In a tall narrow cell, the dials are stacked. |
| **Chart** | One row per part: name, the value in large type, the 5-minute range ("59° – 75°") when the row is roomy, and an area line on its own scale. In a strip there are 3 columns. A small cell shows the CPU only. |
| **Meters** | A segmented bar per part for its load (memory: used %). The segments brighten towards the last lit one, which glows. The CPU and GPU temperature sit as a tag next to the name. When roomy, a small 5-minute load line is added. A strip shows 3 columns. |
| **Rings** | Three nested rings (CPU load, GPU load, memory used), as big as the room left for the numbers allows. The numbers go beside the rings, or below in a tall cell when they fit. |
| **Rings only** | The same rings filling the cell, with no text. In a wide strip (width/height ≥ 2.4), one ring per part, each with its name and % in the middle. |
| **History** | Each part's load over the 5 minutes as columns, like an activity monitor. The lanes go side by side when wide or short, and are stacked otherwise. In a narrow lane, the name sits over the %. |
| **Cores** | One square per logical core, orange with an opacity that follows its load. The % shows inside when a square is at least 6vmin. The grid picks 2, 4, 8 or 16 columns to keep the squares closest to square. A header gives the total load, the temperature and the clock. In a strip, the figures sit on the left. |
| **Network** | Download (blue) above a centre line and upload (purple) below, each on its own scale, as gradient areas over the 5 minutes. The figures are "↓ 42.3 MB/s" and "↑ 3.1 MB/s". In a strip, the figures are on the left. A small cell shows the figures only. |
| **Disks** | A bar per drive for the space used, turning orange above 75 % and red above 90 %. The free space is in words ("312 GB free", and TB from 1000 GB). The volume label shows from 4 cells wide. When roomy, "688 GB of 1 TB" and the activity ("● 12 MB/s" or "idle") are added. In a strip, the drives go side by side. |

These rules hold for every style:
- **States:** the existing states (Loading, offline, "Pair a computer in Settings", the CPU note) are
  unchanged.
- **No GPU:** when `gpu` is null, the GPU's dial, row, ring or lane shows "—" and an empty track. It is
  not removed, so layouts stay stable.
- **Missing new data:** when a style needs data that is missing, it shows "Needs a newer agent" (Cores,
  Network) or "No drives" (Disks, when there is an empty array).
- **Text floor:** text never goes below 2vmin, and weights stay within 300–600, as in M8.

## Editor

- **Manifest:** `style` is a `choice` with `preview: true`. The options are gauges, chart, meters,
  rings, ringsOnly, history, cores, network and disks, labelled Gauges, Chart, Meters, Rings, Rings
  only, History, Cores, Network and Disks.
- **Picker key:** `pickerKey` covers Markets settings only today. It becomes generic:
  `id|w×h|` followed by every setting except `style`, as sorted JSON. The thumbnails then follow the
  warning thresholds too. Markets keeps working, because its key just gains fields.

## Code shape

- **Shared module:** `cells`, `boxFor`, `esc`, `smooth`, `linePath` and `fitGrid` move from
  `web/widgets/markets/draw.js` to `web/widgets/draw.js`. Markets imports them from there, and its
  tests keep passing.
- **Styles:** `web/widgets/pc-stats/styles.js` exports `STYLES` and `STYLE_NAMES`, with
  `STYLES[name](stats, {w,h,u}, view) → {html, charts}`. `view` is `{cpuWarn, gpuWarn, name}`. The styles
  are pure and tested in node like Markets' (every style at every size, no NaN or undefined, escaping of
  the PC and drive names, no GPU, a missing `cores`/`net`/`disks`).
- **Widget:** `web/widgets/pc-stats/widget.js` keeps its 2 s poll, its states and its unmount. It renders
  the chosen style the way Markets' widget does: `innerHTML` from the style, charts filled at their pixel
  size, re-rendered on resize.
- **Agent:**
  - `StatsReading` gains `Cores`, `ClockGHz`, `NetDown`, `NetUp` and `Disks`.
  - `LhmSource` reads the core loads, the clocks and the storage throughput. It turns on
    `IsStorageEnabled`.
  - A small `NetCounter` turns the interface byte counters into MB/s.
  - `StatsSampler` adds the `netDown`/`netUp` histories and the new JSON fields.
  - Tests in `StatsSamplerTests`: the JSON shape with and without the new readings, the network
    history capped at 60, the disk list order and its cap of 8, and `NetCounter` with a fake clock and
    fake counters (the first sample is null, then the rate, and a counter reset gives 0, not a negative
    rate).
- **Docs:**
  - `docs/agent.md` documents the new `stats` fields.
  - `docs/device-checks.md` gets an M9 section: each style on the tablet, Cores with the real core count,
    Network during a download, Disks with every drive, and an older agent showing "Needs a newer agent".

## Left to the builder

- The exact vmin sizes, as long as the prototype's look holds.
- How LHM sensor names map on the owner's CPU. If thread sensors are present they are used, otherwise
  the core sensors.
- Which drives count as "fixed": `DriveType.Fixed` and `IsReady`.

## Risks

- **Core sensors:** LHM's sensor names vary between Intel and AMD and between CPU generations. A wrong
  mapping gives a wrong core count. The device check covers it.
- **Network sum:** summing interfaces can double-count when a VPN wraps a physical link. Tunnel and
  loopback interfaces are excluded for that reason.
- **Agent update:** the owner has to reinstall the agent on the PC to get the new data. Until then,
  Cores, Network and Disks say so.

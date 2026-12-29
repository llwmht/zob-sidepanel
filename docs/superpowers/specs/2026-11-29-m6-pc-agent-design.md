# M6 — PC agent and connected mode: design

Date: 2026-11-29. Milestone M6 of `docs/PLAN.md`.

## Intent

The tablet sits next to the owner's PC. While working, the owner wants to glance at it and know two
things above all: **how hot the PC is** and **what the Claude Code sessions are doing** (which ones
wait for an answer or a permission, and how much of the subscription is used). The rest of M6 (what
the PC is playing, macro buttons, switching between PCs) is kept in the milestone too.

Connected mode is an extra: with the PC off or unplugged, every standalone widget keeps working and
the PC widgets say so plainly.

Done when (from the plan): stats update live, a macro button launches a program, and unplugging the
PC leaves the standalone widgets working. Added for this design: the Claude Code widget lists a
session waiting for a permission with its project name, and CPU temperature shows when the agent
runs as administrator.

The owner's PC (reference for M6): laptop, Intel i7-8750H, NVIDIA GTX 1070 Max-Q plus Intel UHD 630,
Windows 11. The .NET runtime is installed, the .NET SDK is not.

## Goals

- A Windows agent: one self-contained `.exe`, a tray icon, found on the LAN by mDNS, paired once with
  a code shown on the PC, talking to the tablet over an encrypted connection.
- **Stats widget**: CPU load and temperature, GPU load and temperature, RAM used/total, and a small
  chart of the last minutes. Each tile has a threshold (set in the editor, e.g. 85 °C) above which the
  value turns orange, then red, readable from two metres.
- **Claude Code widget** (display only): subscription usage (5-hour and weekly %, reset times), then
  one row per open session: project folder name, state (`permission: <tool>` with the start of the
  command, `waiting for you`, `working…`), time since the last change. Waiting sessions first, with a
  coloured dot. A session silent for 30 minutes drops off the list.
- **PC now playing widget**: whatever Windows' media panel shows (Chrome, Edge, Spotify, VLC, Media
  Player…): cover, title, artist, source app, progress; previous, play/pause, next; a PC volume slider.
  Looks like the Spotify widget.
- **Macros widget**: a grid of buttons (name + icon) for the macros of the selected PC, in the order
  set on the PC. Nothing to configure in the editor.
- **Computers widget**: paired PCs with online/offline; a tap selects the PC that the stats, now
  playing, macros and Claude Code widgets follow.
- Macro types (a closed list): open a program (path + fixed arguments; covers folders and scripts),
  open a URL, send a keyboard shortcut, lock, sleep, restart, shut down, turn the PC's screens off,
  toggle the microphone mute (the button shows the state, red when muted), set the default audio
  output to a named device.

## Non-goals

- Answering Claude Code permission requests or prompts from the tablet (plan decision; it stays out
  unless revisited with protections: a code per approval, the full command shown).
- Linux and macOS agents (later, per the plan). The agent code keeps Windows-only parts in their own
  files so another OS can follow, but nothing is built for it now.
- Fan control, overclocking, per-process lists, disk or network stats.
- Defining or editing macros from the tablet or the device editor.
- An installer (MSI). The `.exe` sets itself up from its tray menu.

## Anti-goals

- Anyone on the Wi-Fi can run a macro, read the PC's data, or pretend to be the PC or the tablet.
- The tablet can make the PC run anything other than a macro the owner defined on the PC.
- The agent breaks or slows Claude Code: a hook that hangs, fails loudly or blocks a session.
- The panel is useless, slow or erroring when no PC is around.
- New background drain on the tablet: nothing talks to the PC while no PC widget is on screen, at
  night, or with the screen off.

## Constraints and facts

- Windows reads CPU temperature only through a kernel driver, so it needs **administrator rights**.
  LibreHardwareMonitorLib covers CPU, NVIDIA/AMD/Intel GPUs, RAM and drives. Its old WinRing0 driver
  is on Microsoft's vulnerable-driver blocklist; recent versions moved to another driver (PawnIO).
  Which version, and whether that driver must be installed separately, is checked first (see "Left to
  the builder"). NVIDIA GPU temperature and load do not need admin.
- Windows' media panel is the "Global System Media Transport Controls" WinRT API; it gives the current
  session's metadata, thumbnail, timeline and play/pause/next/previous. Master volume and microphone
  mute are Core Audio (documented COM). Setting the default audio output has no documented API (the
  usual way is the undocumented `IPolicyConfig` interface): this is the fragile item.
- Claude Code usage: the claude-hud plugin the owner already runs can write the subscription limits to
  a local JSON file (`display.externalUsageWritePath` in its config): `{updated_at, five_hour:
  {used_percentage, resets_at}, seven_day: {…}}`. It is written only while a Claude Code session with a
  subscription is running; the agent shows the file's age when it is stale.
- Claude Code session state comes from **hooks** (commands Claude Code runs on events, with a JSON
  payload on stdin that includes `session_id`, `cwd`, and per event `tool_name`/`tool_input` or a
  notification type). They run for the CLI and the desktop app alike. Hooks are configured in the
  owner's `~/.claude/settings.json`, which already has hooks and a status line: the agent must add its
  entries without touching the others.
- Tablet side, existing code to build on: the bridge is request/reply with background handlers for
  network calls (`docs/bridge.md`); `Http`/`UrlConnectionHttp` with short timeouts; `KeystoreCipher`
  for secrets; `Pairing` (browser pairing with a 6-digit code and a lock after 5 wrong tries); native
  `SettingsActivity` (Spotify connect lives there); widgets poll the bridge while on screen and not at
  night (Spotify: 5 s, markets: 60 s). `ctx.subscribe` from the plan was never built and is not needed.
- The app has no AndroidX beyond `webkit` and no network library; keep it that way.
- Everything in the repo in English; commits by the owner, no AI attribution.

## Approaches considered

**Agent technology: C#/.NET, the one sensible way.** It is the only platform where everything needed
already exists in maintained form: LibreHardwareMonitorLib (temperatures), the WinRT media API, Core
Audio, a tray icon. Node/Bun would have to call a .NET program for temperatures anyway; Rust has no
mature sensor library and no toolchain on the owner's PC. The owner agreed. The .NET SDK gets installed
on the owner's PC (winget).

**Tablet–PC link (the owner picked A):**

- **A. Encrypted connection, PC recognised at pairing (chosen).** The owner types on the tablet the
  code shown by the PC; the tablet keeps the fingerprint of that PC's certificate and the PC gives the
  tablet a secret token. Every later connection checks both. Permission texts and "shut down" never
  travel in clear, and nothing on the LAN can pose as either side. Costs more code on both sides.
- **B. Plain connection with a token.** Simpler, but anyone on the Wi-Fi reads Claude Code commands and
  can replay a macro order, against the plan's anti-goal. Rejected.

## Design

### Overview

```
Tablet (Kotlin)                                   PC agent (.NET, tray)
 widgets ──bridge pc.*──► PcLink ──HTTPS, pinned──► :8771  /pair /state /action   (LAN, private network)
                          (cache ~1 s,              │
                           polls only on demand)    ├─ Sensors (LibreHardwareMonitorLib)
 Settings: "Computers"    NsdManager ◄─mDNS─────────┤  Media (WinRT GSMTC), Audio (Core Audio)
  (discover, pair,                                  ├─ Claude: hook events + claude-hud usage file
   forget, add by IP)                               ├─ Macros (macros.json, closed list of types)
                                                    └─ 127.0.0.1 only: settings page, hook endpoint
```

**Transport: HTTPS request/reply, not a WebSocket (builder's call; the plan said WebSocket).** The
widgets already poll the bridge while on screen; the native side forwards those polls to the agent over
HTTPS (keep-alive) and caches the answer for about one second, so several widgets share one request.
This reuses `Http`/`UrlConnectionHttp` (with a pinning trust manager), needs no WebSocket client and
no new Android dependency, and stops talking to the PC exactly when no PC widget polls (screen off,
night, other page). Two seconds of delay is fine for stats and Claude Code state. A push channel can be
added later if something needs sub-second updates.

### Agent

- **Packaging**: `agent/` in the repo (a .NET solution: the agent project and an xUnit test project).
  Published as one self-contained single-file `zob-agent.exe` (Windows x64). The release workflow
  builds it on `windows-latest` and attaches it to the same GitHub release as the APK; CI builds and
  tests it on every push.
- **Install and update** (builder-check call): run from anywhere (e.g. Downloads), the agent offers
  "Install". That one elevated step (one UAC prompt) copies the exe to
  `%ProgramFiles%\zob-sidepanel-agent\zob-agent.exe`, adds the Windows Firewall inbound rule
  for its port on private networks only, and creates the "start at logon with highest privileges"
  scheduled task (can be turned off later from the tray). The hooks and the task always point at that
  fixed path. Updating = running a newer exe and choosing "Install" again: it asks the running copy to
  quit (over the loopback endpoint), replaces the file, restarts. Without the install step the LAN
  listener may be blocked by the firewall; the tray says so.
- **Running**: it lives in the tray (no window). Tray menu: status line (paired devices, admin or not,
  installed or not), "Pair a device…", "Settings…", "Start with Windows" on/off, "Quit". One agent per
  user session (single-instance mutex).
- **CPU temperature driver** (owner's decision): if the LibreHardwareMonitorLib version in use needs
  the PawnIO driver installed separately, the owner installs it once with its official installer. The
  agent never bundles or installs a kernel driver; its settings page and the CPU tile detect a missing
  driver and say "Install PawnIO for CPU temperature" with the official link.
- **Without admin rights** everything works except CPU temperature and CPU power: the tile shows "—"
  and a note "Run the agent as administrator for CPU temperature".
- **Storage**: `%APPDATA%\zob-sidepanel-agent\`: `config.json` (PC display name, port, usage-file
  path), `macros.json`, `devices.json` (paired tablets: name, token hash, paired date), the TLS
  certificate and key (key protected with DPAPI, current user), and a small rotating log (macro runs,
  refusals, pairing attempts).
- **Certificate**: self-signed, generated on first run, long-lived; regenerating it (tray: "Reset
  pairing") forgets every paired device.
- **mDNS**: advertises `_zobsidepanel._tcp` on its port with TXT `name=<PC name>`, `id=<agent id>`,
  `v=1`. Library or a small responder is the builder's call.
- **Ports**: LAN HTTPS on 8771 (configurable). The settings page and the hook endpoint listen on
  `127.0.0.1` only, on a separate listener; both need a per-run random secret (the settings page gets
  it in the URL the tray opens; the hook command reads it from a file only the user can read).

### Pairing (tablet ↔ agent)

1. On the PC, tray → "Pair a device…" opens a window showing a code for 2 minutes, e.g. `K7QF3-MZP9T`.
   The code is the first 10 base32 characters (50 bits) of `SHA-256(cert DER ‖ nonce)`, where `nonce`
   is fresh random bytes for this pairing window.
   *Since 2026-12-29 the code has a third group of 5 random characters, shown only on the PC's screen. The
   tablet checks the first 10 in step 3 and sends all 15 in step 4.*
2. On the tablet, Settings → "Computers" lists agents found by mDNS (and has "Add by address" for a
   network where mDNS fails). The owner picks the PC and types the code.
3. The tablet connects over TLS accepting any certificate *for this one request*, calls `GET /pair`
   and gets the `nonce`; it computes the code from the certificate it actually received and the nonce
   and compares it with what the owner typed. A mismatch means the tablet is not talking to that PC:
   stop. A man in the middle would need a certificate matching 50 bits within 2 minutes.
4. The tablet then sends `POST /pair {code, deviceName}` over the same verified connection. The agent
   checks the code (and the window), creates a random 32-byte token, stores its hash with the device
   name, and returns it with the agent's id and name. 5 wrong codes close the pairing window, like
   `Pairing.kt`.
5. The tablet stores per PC: agent id, name, last address, certificate fingerprint (SHA-256 of the
   certificate), token encrypted with `KeystoreCipher`. Every later request pins the fingerprint and
   sends `Authorization: Bearer <token>`; a wrong or missing token gets 401 and nothing else.
6. Forgetting: the tablet's Settings has "Forget" per PC; the agent's settings page lists paired
   devices with "Revoke". A revoked tablet shows "Pair again (Settings)".

### Agent API (LAN, HTTPS, JSON)

- `GET /pair` → `{nonce}` while a pairing window is open, 404 otherwise. `POST /pair` as above.
- `GET /state` → one snapshot:
  `{agent: {id, name, version, admin}, stats, media, claude, macros, mic}`, where
  - `stats`: `{cpu: {load, tempC|null, powerW|null}, gpu: {name, load, tempC}|null, ram: {usedGB,
    totalGB}, history: {cpuLoad[], cpuTemp[], gpuLoad[], gpuTemp[]}}` (history: last 5 minutes, one
    point per 5 s). On a laptop with two GPUs, the discrete one. Sensors are read **only while a
    tablet has asked for state in the last 2 minutes** (builder-check call: reading the NVIDIA sensors
    around the clock would keep the laptop's GPU awake); the chart fills up from the first poll.
  - `media`: `{app, title, artist, album, playing, positionMs, durationMs, coverUrl|null, volume,
    canPrevious, canNext}` or null; cover served by the agent at `GET /media/cover?v=<hash>` (same
    auth), so the widget loads it through the native side, not directly.
  - `claude`: `{usage: {fiveHour: {percent, resetsAt}, sevenDay: {…}, updatedAt}|null, sessions:
    [{id, project, state: "permission"|"waiting"|"working", tool?, detail?, since}]}`; `detail` is the
    first 120 characters of the command or file path.
  - `macros`: `[{id, name, icon, confirm: boolean, kind}]` (no paths, URLs or keys cross the wire).
  - `mic`: `{muted}` or null when there is no microphone.
- `POST /action` with one of: `{type: "macro", id}`, `{type: "media", action:
  "play"|"pause"|"next"|"previous"}`, `{type: "volume", percent}`. Answers `{ok: true}` or `{ok:
  false, error}` with a short message to show as is.

Nothing else exists on the LAN listener. Requests bodies are capped (4 KB) and parsed strictly.

### Macros (defined on the PC only)

- Edited in the agent's settings page (127.0.0.1 only): add, edit, reorder, delete; each macro has a
  name, an icon (from a small built-in set), a type and that type's fields:
  `program {path, args}`, `url {url}` (http/https only), `keys {combo}` (e.g. `Ctrl+Shift+M`), `lock`,
  `sleep`, `restart`, `shutdown`, `screensOff`, `micToggle`, `audioOutput {deviceName}` (picked from a
  list of current outputs).
- The tablet sends only a macro id. Unknown id → refused and logged. At most one macro run per second
  (more → `Too fast`). `sleep`, `restart`, `shutdown` have `confirm: true`: the widget asks for a
  1-second press-and-hold. Every run is logged (time, macro, device).
- `program` starts the process as the logged-in user even when the agent is elevated (the builder picks
  how: e.g. via the shell/Explorer token), so a macro never gets admin rights by accident.

### Claude Code

- **Hooks**: the agent's settings page has "Install Claude Code hooks". It backs up
  `~/.claude/settings.json`, then adds entries (each marked so they can be found and removed again)
  running `"<path>\zob-agent.exe" hook` for: `SessionStart`, `UserPromptSubmit` (→ working),
  `PreToolUse` and `PostToolUse` (→ working; `PostToolUse` also ends a permission wait),
  `PermissionRequest` (→ permission, with tool name and input), `Notification` (permission prompt →
  permission; idle prompt → waiting), `Stop` (→ waiting), `SessionEnd` (→ removed). "Remove hooks"
  takes them out again. The page shows whether they are installed.
- **`zob-agent.exe hook`** reads the JSON payload from stdin, posts it to the running agent on
  `127.0.0.1` with a 1-second timeout, prints nothing and **always exits 0**, even when the agent is not
  running. It must start fast (a separate small entry point or the same exe with a fast path; builder's
  call, measured: under 200 ms).
- **Sessions**: keyed by `session_id`; project = last folder name of `cwd`; a session with no event for
  30 minutes drops off; agent restart starts with an empty list.
- **Usage** (owner's decision, after weighing a status-line wrapper and token counting): the only
  official source of the 5-hour/weekly percentages is the data Claude Code gives the status line, and
  there is one status line, the owner's claude-hud. So the agent reads the snapshot file claude-hud
  writes (path set in the agent's settings, default `%USERPROFILE%\.claude\zob-usage.json`); the
  settings page says which claude-hud setting to set (`display.externalUsageWritePath`). Stale file
  (older than 10 minutes) → the widget shows the values greyed with their age. No claude-hud (or no
  file) → no usage bars; the session list still works.
- **claude-hud is an optional dependency and is referenced as such** (owner's request):
  [jarrodwatts/claude-hud](https://github.com/jarrodwatts/claude-hud) (MIT), minimum version 0.15.2
  (the one where the usage snapshot was checked), listed in the README's requirements for the Claude
  Code widget, in the agent's settings page, and in the docs. The file format the agent expects is
  documented in the repo (`{updated_at, five_hour: {used_percentage, resets_at}, seven_day: {…}}`), so
  any other status line can write it instead. Nothing from claude-hud is copied into the repo.
- **Usage, revised 2026-11-30 (owner's decision).** claude-hud only writes while an interactive CLI
  session runs, and the owner mostly uses the Claude desktop app, so the file is usually stale. Checked
  on the owner's PC (Claude Code 2.1.322): `claude -p "ok" --output-format stream-json --verbose
  --model haiku` emits a `rate_limit_event` whose `rate_limit_info.unifiedWindows` holds
  `five_hour` and `seven_day` with `utilization` (0–1) and `resetsAt` (epoch seconds): the real
  percentages, the same numbers claude-hud shows. One such call costs a tiny Haiku request against the
  subscription. Sources, best first:
  1. **Probe**: the agent runs that command itself, hidden (no window), at most once every 30 minutes,
     only while a tablet has asked for `/state` with a Claude Code widget on screen in the last 2
     minutes (the widget says so in its poll), never at night (the tablet does not poll then), with a
     60-second timeout. It must not trigger the owner's hooks (ours included, or the probe would show
     up as a session), must not create a saved session, and must run in an empty temporary folder.
     `--bare` is not usable (it ignores the subscription login); the builder finds the flag set that
     does this (e.g. `--setting-sources` without `user`, `--no-session-persistence`) and checks it on
     the owner's PC. Runs as the logged-in user even when the agent is elevated (same rule as program
     macros). A failure (no `claude` on PATH, not logged in, timeout, no `rate_limit_event`) is logged
     once and the next source is used; the probe retries at the normal interval.
  2. **claude-hud file**, when it is newer than the last probe.
  3. **Local token count**, when neither gives a percentage: the agent sums the tokens of the
     assistant messages in `%USERPROFILE%\.claude\projects\**\*.jsonl` (written by CLI and desktop
     sessions alike) over the last 5 hours and 7 days, and the widget shows them as token counts
     ("1.2 M tokens · 5 h"), not as a percentage. Read incrementally (remember each file's size), so a
     poll never rereads gigabytes. Usage from other devices is not counted; the widget says "this PC".
  The widget shows the source's age as today; a probe result counts as fresh for 30 minutes. The
  agent's settings page gets a switch "Refresh usage with Claude Code (uses a tiny request every 30
  min while the widget is shown)", on by default, and shows the last probe time and result.

### Tablet: native side

- **`PcLink`** (Kotlin): for each paired PC, `state()` and `action()` over HTTPS with the pinned
  fingerprint and the token, through a pinning `Http` built on `UrlConnectionHttp` (connect 2 s, read
  2.5 s, below the bridge's 5 s). Answers cached ~1 s per PC. A PC that fails is "offline" and retried
  at the next poll no more than every 5 s. Address: last known; on failure, a fresh mDNS lookup by
  agent id (DHCP may move the PC).
- **Settings → Computers** (native screen, like Spotify connect): discovered and paired PCs, pair,
  forget, add by address. The selected PC is stored in the app.
- **Bridge methods** (background): `pc.list` → `[{id, name, online, selected}]`; `pc.select {id}`;
  `pc.state` → the selected PC's snapshot (or `{online: false, error}`); `pc.action {…}` as above;
  `pc.cover {v}` → the cover as a `data:` URL (small, JPEG/PNG). Documented in `docs/bridge.md`.
  The token and fingerprint never cross the bridge.

### Widgets (web)

All poll while on screen and not at night, like Spotify; all show a clear state when no PC is paired
("Pair a computer in Settings"), when the selected PC is offline ("<PC name> is offline"), and a static
placeholder in the editor preview.

- `pc-stats`: tiles CPU / GPU / RAM, a line chart (temperature and load over 5 minutes). Settings:
  `cpuTempWarn` (85), `gpuTempWarn` (80); orange from the threshold, red from threshold + 10. Poll 2 s.
- `claude-code`: usage bars and session rows as sketched with the owner; poll 2 s.
- `pc-media`: Spotify widget layout (cover, title, artist, app, progress, controls, volume). Poll 2 s,
  progress advances locally between polls.
- `macros`: button grid; `confirm` buttons need a 1 s hold (a ring fills while held); the mic toggle
  button shows muted state from `mic`; a run shows a short tick or the error. Poll 5 s.
- `computers`: list with online dots; tap selects. Poll 5 s.

### Security summary

- LAN listener: TLS with a pinned self-signed certificate, bearer token per tablet (stored hashed on
  the PC, encrypted on the tablet), 401 on anything else, small bodies, strict JSON, rate-limited
  macros, closed list of macro types, macros defined only on the PC.
- Loopback listeners (settings page, hook endpoint): bound to `127.0.0.1`, each with a random secret,
  never reachable from the LAN.
- Pairing: code shown only on the PC, bound to its certificate, 2-minute window, 5 tries.
- Windows Firewall rule limited to private networks.

## Left to the builder

- **First task, a throwaway check on the owner's PC:** which LibreHardwareMonitorLib version reads the
  i7-8750H package temperature with the current driver situation (and whether its driver needs a
  separate install), elevated and not; and that the NVIDIA GPU reads without admin. The design assumes
  "admin → CPU temperature, no admin → none"; if CPU temperature cannot be read at all, stop and come
  back to the owner.
- Second check: NsdManager discovery on the Shield K1 (Android 7) finds the agent; "Add by address" is
  the fallback either way.
- Task order and test split: xUnit for the agent's pure parts (pairing code, token checks, macro
  validation and lookup, rate limit, hook-event → session state, usage file parsing, settings.json
  hook merge/removal on sample files), JVM tests for `PcLink` (pinning, auth, caching, offline) with a
  fake `Http`, Node tests for widget formatting (thresholds, durations, usage bars).
- HTTP server on the agent (Kestrel or a smaller option), mDNS library, how the hook fast path is built,
  icon set, exact visuals (follow the existing widgets; dark, readable from two metres).
- Device checks for M6 go in `docs/device-checks.md`; the owner runs them.

## Calls made in this design (owner may override)

- HTTPS polling instead of a WebSocket (reason above).
- Colour thresholds per temperature tile, set in the editor.
- Sessions silent for 30 minutes drop off the Claude Code list.
- Claude Code, stats, now playing and macros all follow the PC selected in the Computers widget.
- Volume is a slider in the PC now playing widget, not a macro.
- 1-second hold for sleep/restart/shutdown; at most one macro per second.
- Default-audio-output switching is the last item of the plan and is dropped if it proves fragile.
- Hooks are installed from the agent's settings page by the owner's click, not silently.

## Changes during implementation

- Hooks (R6): no marker key in `settings.json` (Claude Code may reject unknown keys); our entries are recognised by their command ending in `zob-agent.exe" hook`.
- Logon task (R8): created from XML, battery-safe (runs on battery, not stopped when unplugged) with no time limit.
- Install path (R9): `%ProgramFiles%\zob-sidepanel-agent\zob-agent.exe`, not `%LOCALAPPDATA%\Programs` (an elevated logon task must not run a user-writable exe).
- Loopback secrets (R10, R7): the settings secret is checked in middleware; updates quit the running copy through `/control/quit` with a `control.secret` file.
- Discovery (R12): the tablet keeps an mDNS address map (lookups never block) and runs a short rediscovery burst at most every 5 minutes.
- The hook endpoint accepts bodies up to 16 MB (tool output in `PostToolUse`); other loopback routes 64 KB.

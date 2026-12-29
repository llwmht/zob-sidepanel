# PC agent (connected mode)

`zob-agent.exe` is a Windows tray program. It reads the PC's sensors, the media session and the Claude
Code state, runs the macros you define on the PC, and answers the tablet over HTTPS on the local network.
The tablet side is the "Computers" part of Settings and the widgets `pc-stats`, `claude-code`, `pc-media`,
`macros` and `computers`. Design: [the M6 spec](superpowers/specs/2026-11-29-m6-pc-agent-design.md).

Without a PC around, every standalone widget keeps working; the PC widgets say "Pair a computer in
Settings" or "<name> is offline".

## Install and update

Run `zob-agent.exe` from anywhere (for example Downloads). It sits in the tray. Tray menu: a status line
(paired devices, administrator or not, installed or not), **Pair a device…**, **Settings…**, **Start with
Windows**, **Install** (only while not installed), **Reset pairing…**, **Quit**.

**Install** asks for administrator rights once (UAC) and then:

- copies the exe to `%ProgramFiles%\zob-sidepanel-agent\zob-agent.exe` (only administrators can write
  there: the logon task runs elevated, so it must not run a file a normal process could replace);
- adds two Windows Firewall inbound rules named `zob-sidepanel agent`, for the agent's TCP port (8771)
  and for UDP 5353 (the agent answers the tablets' mDNS queries itself), on **private networks only**,
  for that program;
- creates the scheduled task `zob-sidepanel agent`: at logon of the current user, highest privileges,
  not stopped on battery, no time limit;
- starts the installed copy.

**Start with Windows** in the tray turns that task off or on again. To update, run the newer exe and choose
**Install** again: it asks the running copy to quit (loopback `POST /control/quit` with the secret in
`control.secret`), replaces the file, refreshes the rule and task, and restarts. Without the install step
the firewall may block the tablet; the tray says so. The tablet shows the version of each agent that answers, in
**Settings > Computers**.

## Administrator rights and PawnIO

Windows only gives CPU temperature to a kernel driver. The agent reads it through LibreHardwareMonitorLib,
which needs two things: the agent running **as administrator** (the installed logon task does this), and
the **PawnIO** driver installed once by you with its official installer: <https://pawnio.eu/>. The agent
never bundles or installs a driver.

The CPU tile says what is missing: "Run the agent as administrator for CPU temperature", or "Install
PawnIO for CPU temperature" (the settings page links the installer). GPU temperature and load, RAM and CPU
load work without either. Macros of kind `program` start the process as the logged-in user even when the
agent is elevated, so a macro never gets administrator rights.

Sensors are read only while a tablet asked for the state in the last 2 minutes, so the laptop's GPU is not
kept awake. The chart history is 60 points, one per 5 seconds, and fills from the first poll.

## Pairing

1. Tray, **Pair a device…** shows a code like `K7QF3-MZP2T-4XWBN` for 2 minutes. The first two
   groups are the first 10 base32 characters of `SHA-256(certificate DER ‖ nonce)`, with a fresh 16-byte nonce
   for the window. The last group is random, and only the PC's screen shows it.
2. On the tablet, Settings, **Computers** lists agents found by mDNS (`_zobsidepanel._tcp`, TXT `name`,
   `id`, `v=1`). Pick the PC and type the code. If mDNS fails on your network, **Pair by address**
   (`192.168.1.10` or `192.168.1.10:8771`).
3. The tablet fetches the nonce, computes the first two groups from the certificate it actually received
   and compares them with what you typed: a mismatch means it is not talking to that PC, and it stops. Then it
   sends the whole code over a connection pinned to that certificate; the agent answers with a random
   32-byte token and keeps only its SHA-256.
4. The tablet stores the PC's id, name, address, certificate fingerprint (SHA-256 of the DER) and the token
   (encrypted with the Android Keystore). Later requests pin the fingerprint and send
   `Authorization: Bearer <token>`.

The 15-character code needs both sides up to date: with an older app or agent (10 characters), update it before
pairing. Tablets already paired stay paired.

Five wrong codes close the window. **Forget** on the tablet removes the PC there; **Revoke** on the agent's
settings page removes a tablet there (it then shows "Pair again (Settings)"). Tray, **Reset pairing…** makes
a new certificate and forgets every paired tablet.

If the PC's address changes, the tablet looks the agent up again by id over mDNS (a short search, at most
every 5 minutes, while polling fails).

## Settings page

Tray, **Settings…** (or double-click the icon) opens `http://127.0.0.1:8772/settings/?s=<secret>` in the
default browser. The secret is new at every start; the page works only from this PC. Sections:

- **This PC**: the PC name shown on the tablet, plus admin, install and CPU temperature status (with the
  PawnIO link when the driver is missing).
- **Paired devices**: each tablet with **Revoke**.
- **Macros**: add, edit, reorder, delete; saved with **Save macros** (invalid entries are shown with the
  field).
- **Claude Code**: **Install Claude Code hooks** / **Remove hooks**, whether they are installed, the
  usage file path with the claude-hud setting to match, the switch **Refresh usage with Claude Code (uses a
  tiny request every 30 min while the widget is shown)** with the time and result of the last request
  (both saved with **Save PC name and usage file**).

## Macros

Defined only in the settings page, stored in `%APPDATA%\zob-sidepanel-agent\macros.json`, shown on the
tablet in the order set there. Each has a name, an icon and a kind:

| kind | fields | notes |
|---|---|---|
| `program` | `path`, `args` | covers folders and scripts; started as the logged-in user |
| `url` | `url` | http or https only |
| `keys` | `combo` | for example `Ctrl+Shift+M`: Ctrl, Shift, Alt, Win, then one key |
| `lock`, `screensOff` | – | |
| `sleep`, `restart`, `shutdown` | – | `confirm`: the widget asks for a 1 s press-and-hold |
| `micToggle` | – | the button shows the mic state, red when muted |
| `audioOutput` | `deviceName` | default output device, picked from the current outputs; fragile (Windows has no documented API) |
| `audioSwitch` | `deviceName`, `deviceName2` | flips the default output: to the second when the first is the default, else to the first |

The tablet sends only a macro id, never a path, URL or key combo. An unknown id is refused and logged; at
most one run per second (`Too fast`). Every run is logged.

## LAN API

HTTPS on port 8771 (`config.json`), the agent's self-signed certificate. Bodies are capped at 4 KB. Any
path other than `/pair`, `/state`, `/action`, `/media/cover` gets 404; a missing or wrong bearer token gets
401 with an empty body.

| request | answer |
|---|---|
| `GET /pair` | `{nonce}` while the pairing window is open, 404 otherwise |
| `POST /pair` `{code, deviceName}` | `{token, agentId, name}` |
| `GET /state` | `{agent: {id, name, version, admin}, stats, media, claude, macros, mic}`; `?claude=1` means a Claude Code widget is on screen (see Usage) |
| `POST /action` | `{type: "macro", id}`, `{type: "media", action: "play"\|"pause"\|"next"\|"previous"}` or `{type: "volume", percent}` gives `{ok: true}` or `{ok: false, error}` |
| `GET /media/cover?v=<media.coverVersion>` | the cover image |

`stats` is `{cpu: {load, tempC, powerW, note?, cores?, clockGHz?}, gpu: {name, load, tempC} or null, ram: {usedGB,
totalGB}, net?: {down, up}, disks?: [{name, label, sizeGB, usedGB, rateMBs}], history: {cpuLoad[], cpuTemp[],
gpuLoad[], gpuTemp[], netDown[], netUp[]}}`. `cores` is the load % per logical core; `net` is MB/s (10⁶ bytes)
summed over the interfaces that are up, without loopback and tunnels; `disks` lists the fixed, ready drives
by letter (at most 8, space read once a minute), and `rateMBs` (read + write) is null when unknown. `media` is `{app, title, artist, album, playing,
positionMs, durationMs, coverVersion, volume, canPrevious, canNext}` or null. `claude` is `{usage, sessions:
[{id, project, state: "permission"|"waiting"|"working", tool?, detail?, since}]}`; `usage` is
`{source: "probe"|"hud", fiveHour: {percent, resetsAt}, sevenDay, windows?, updatedAt, stale}`,
`{source: "tokens", fiveHour: {tokens}, sevenDay: {tokens}, updatedAt, stale: false}` or null. `macros` is
`[{id, name, icon, confirm, kind}]`. `mic` is `{muted}` or null. `windows` (probe only) is
`[{key, percent, resetsAt, updatedAt?, stale?}]`: every window of the `rate_limit_event`, in Claude's order
(`five_hour`, `seven_day`, and `seven_day_overage_included`, the Fable limit, when known; see Probe). Without
`windows` (the hud file), use `fiveHour` and `sevenDay`.

## Claude Code hooks

The settings page backs up `~/.claude/settings.json` (to `settings.json.zob-backup`), then adds one hook
group per event, leaving every other entry alone: `SessionStart`, `UserPromptSubmit`, `PreToolUse`,
`PostToolUse`, `PermissionRequest`, `Notification`, `Stop`, `SessionEnd`. The command is
`"C:/Program Files/zob-sidepanel-agent/zob-agent.exe" hook` with a 2 s timeout. Our entries are recognised
by that command, so **Remove hooks** takes out only them. **Install Claude Code hooks** is refused until the
agent is installed at that path. To remove the agent, choose **Remove hooks** first, then delete it:
otherwise every Claude Code event runs a missing file.

`zob-agent.exe hook` reads the payload from stdin and posts the few fields used below (never prompts or tool
output) to the running agent on `127.0.0.1:8772/hook` (secret in `hook.secret`, 1 s budget), prints nothing and
always exits 0, also when the agent is not running.

States: `UserPromptSubmit`, `PreToolUse`, `PostToolUse` mean working; `PermissionRequest` and a
`permission_prompt` notification mean permission (with the tool name and the first 120 characters of the
command or file path); `Stop` and an `idle_prompt` notification mean waiting; `SessionEnd` removes the
session. The project is the last folder name of `cwd`. A session with no event for 30 minutes drops off
(12 hours while it waits for a permission), and an agent restart starts with an empty list.

## Usage

Three sources, best first:

1. **Probe**: the agent runs Claude Code itself, hidden, and reads the 5-hour and weekly percentages from
   the `rate_limit_event` line of its output. Each run is one tiny Haiku request on your subscription
   (Fable when it is due, below).
2. **claude-hud file**, used instead when it is newer than the last probe (below).
3. **Local token count**, when neither gives a fresh percentage: the widget shows token counts for this PC
   instead of percentages.

A probe result is fresh for 45 minutes, the file for 10. When nothing is fresh and there are no token
counts, the newer stale percentage is shown greyed with its age (`stale: true`).

### Probe

```
claude.exe -p ok --output-format stream-json --verbose --model haiku --setting-sources project,local --no-session-persistence --strict-mcp-config
```

- `-p ok --output-format stream-json --verbose`: one JSON object per line, among them the
  `rate_limit_event` (stream-json needs `--verbose` with `-p`).
- `--model haiku`: the cheapest request. Fable (`--model claude-fable-5-2`) runs instead for the first
  probe after a start and when the last Fable attempt, answered or not, is 2 hours old or more; only a Fable
  request reports the Fable window (`seven_day_overage_included`).
  The last Fable window is kept and added to every other percentage reading (Haiku probe and claude-hud file; the
  hud file's `windows` are built from its two limits) with its own `updatedAt`, `stale: true` once 4 hours old or
  past its `resetsAt`, dropped after 24 hours.
- `--setting-sources project,local`: no user settings, so none of your hooks (ours included, or the probe
  would show up as a session) or plugins load.
- `--no-session-persistence`: no saved session.
- `--strict-mcp-config`: no MCP servers start.

It runs in `%TEMP%\zob-agent-probe` (empty, a fixed name so Claude Code's per-folder leftover is one
folder), with `claude.exe` from `PATH`, else `%USERPROFILE%\.local\bin\claude.exe`. It runs only when the
switch is on, a tablet has asked for `/state?claude=1` (a Claude Code widget on screen) in the last
2 minutes, no run is in flight, and the last attempt is at least 30 minutes old (1 hour after
3 failures in a row, then 2, then 4 at most, until one works or the agent restarts). The tablet does not poll
at night, so the probe does not run then. Timeout 60 s. A non-elevated agent starts it directly with no
window and kills it on timeout. An elevated agent starts it as the logged-in user through Explorer,
hidden, as `cmd.exe /c` with the output sent to `usage-probe.jsonl` in the data folder (deleted after
reading); such a run is not killed if it hangs. A failure (`claude not found`, not logged in, timeout,
no `rate_limit_event`) is logged once until the next success, and the next source is used.

### claude-hud file

The agent reads a JSON file (default `%USERPROFILE%\.claude\zob-usage.json`, changeable in the settings
page):

```json
{"updated_at": "2026-11-30T09:12:00Z",
 "five_hour": {"used_percentage": 42, "resets_at": "2026-11-30T12:00:00Z"},
 "seven_day": {"used_percentage": 17, "resets_at": "2026-12-04T08:00:00Z"}}
```

The optional [claude-hud](https://github.com/jarrodwatts/claude-hud) plugin (MIT, version 0.15.2 or later)
writes it when its `display.externalUsageWritePath` setting is the same path. Any other status line may
write the same format instead.

### Token count

The agent sums, over `%USERPROFILE%\.claude\projects\**\*.jsonl` (written by CLI and desktop app
sessions alike), the assistant lines whose `timestamp` is in the last 5 hours / 7 days:
`input_tokens + output_tokens + cache_creation_input_tokens` of `message.usage` (cache reads excluded),
each `message.id` once (a streamed reply repeats its usage, a resumed session copies earlier messages).
Each file is read from where the last read stopped (a file that shrank is read again); files not written
in 7 days are skipped. The sums are recomputed in the background, at most once a minute and only while
`/state` is polled; `/state` never waits for a count and has no token counts until the first one ends.
Usage from other devices is not counted.

## Files

`%APPDATA%\zob-sidepanel-agent\`: `config.json` (agent id, PC name, port, usage path, usage probe
switch), `macros.json`, `devices.json` (paired tablets: name, token hash, date), the certificate and its
DPAPI-protected key, `hook.secret`, `control.secret`, `usage-probe.jsonl` for a moment during a probe of an
elevated agent, and `agent.log` (macro runs, refusals, pairing attempts with the device name and address
but never the code or token, device revokes, probe failures; one old file `agent.log.1` is kept).

## Security

- LAN: TLS with a pinned certificate, a bearer token per tablet (hashed on the PC), strict small bodies,
  rate-limited macros from a closed list, defined on the PC only.
- Settings page, hook endpoint and quit endpoint listen on `127.0.0.1` only, each behind its own secret.
- Pairing: the code is bound to the PC's certificate and ends with 5 random characters shown only on the PC;
  2 minutes, 5 tries.

## Known limits

- The agent runs elevated but trusts `macros.json` and `devices.json` in `%APPDATA%\zob-sidepanel-agent\`,
  which any process of the same user can edit. Such a process could add a `keys` macro (or a device) and
  have the elevated agent send keystrokes with `SendInput`, even when that process is not elevated itself.
  Accepted for a single-user desk PC.

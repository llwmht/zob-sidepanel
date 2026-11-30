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
the firewall may block the tablet; the tray says so.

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

1. Tray, **Pair a device…** shows a code like `K7QF3-MZP9T` for 2 minutes. It is the first 10 base32
   characters of `SHA-256(certificate DER ‖ nonce)`, with a fresh 16-byte nonce for the window.
2. On the tablet, Settings, **Computers** lists agents found by mDNS (`_zobsidepanel._tcp`, TXT `name`,
   `id`, `v=1`). Pick the PC and type the code. If mDNS fails on your network, **Pair by address**
   (`192.168.1.10` or `192.168.1.10:8771`).
3. The tablet fetches the nonce, computes the code from the certificate it actually received and compares
   it with what you typed: a mismatch means it is not talking to that PC, and it stops. Then it sends the
   code; the agent answers with a random 32-byte token and keeps only its SHA-256.
4. The tablet stores the PC's id, name, address, certificate fingerprint (SHA-256 of the DER) and the token
   (encrypted with the Android Keystore). Later requests pin the fingerprint and send
   `Authorization: Bearer <token>`.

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
- **Claude Code**: **Install Claude Code hooks** / **Remove hooks**, whether they are installed, and the
  usage file path (**Save PC name and usage file**) with the claude-hud setting to match.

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
| `GET /state` | `{agent: {id, name, version, admin}, stats, media, claude, macros, mic}` |
| `POST /action` | `{type: "macro", id}`, `{type: "media", action: "play"\|"pause"\|"next"\|"previous"}` or `{type: "volume", percent}` gives `{ok: true}` or `{ok: false, error}` |
| `GET /media/cover?v=<media.coverVersion>` | the cover image |

`stats` is `{cpu: {load, tempC, powerW, note?}, gpu: {name, load, tempC} or null, ram: {usedGB, totalGB},
history: {cpuLoad[], cpuTemp[], gpuLoad[], gpuTemp[]}}`. `media` is `{app, title, artist, album, playing,
positionMs, durationMs, coverVersion, volume, canPrevious, canNext}` or null. `claude` is `{usage, sessions:
[{id, project, state: "permission"|"waiting"|"working", tool?, detail?, since}]}`. `macros` is
`[{id, name, icon, confirm, kind}]`. `mic` is `{muted}` or null.

## Claude Code hooks

The settings page backs up `~/.claude/settings.json` (to `settings.json.zob-backup`), then adds one hook
group per event, leaving every other entry alone: `SessionStart`, `UserPromptSubmit`, `PreToolUse`,
`PostToolUse`, `PermissionRequest`, `Notification`, `Stop`, `SessionEnd`. The command is
`"C:/Program Files/zob-sidepanel-agent/zob-agent.exe" hook` with a 2 s timeout. Our entries are recognised
by that command, so **Remove hooks** takes out only them. **Install Claude Code hooks** is refused until the
agent is installed at that path. To remove the agent, choose **Remove hooks** first, then delete it:
otherwise every Claude Code event runs a missing file.

`zob-agent.exe hook` reads the payload from stdin, posts it to the running agent on `127.0.0.1:8772/hook`
(secret in `hook.secret`, 1 s budget), prints nothing and always exits 0, also when the agent is not
running. Hook bodies up to 16 MB are accepted (tool output can be large).

States: `UserPromptSubmit`, `PreToolUse`, `PostToolUse` mean working; `PermissionRequest` and a
`permission_prompt` notification mean permission (with the tool name and the first 120 characters of the
command or file path); `Stop` and an `idle_prompt` notification mean waiting; `SessionEnd` removes the
session. The project is the last folder name of `cwd`. A session with no event for 30 minutes drops off,
and an agent restart starts with an empty list.

## Usage file

The 5-hour and weekly percentages are only available to a Claude Code status line. The agent reads a JSON
file (default `%USERPROFILE%\.claude\zob-usage.json`, changeable in the settings page):

```json
{"updated_at": "2026-11-30T09:12:00Z",
 "five_hour": {"used_percentage": 42, "resets_at": "2026-11-30T12:00:00Z"},
 "seven_day": {"used_percentage": 17, "resets_at": "2026-12-04T08:00:00Z"}}
```

The optional [claude-hud](https://github.com/jarrodwatts/claude-hud) plugin (MIT, version 0.15.2 or later)
writes it when its `display.externalUsageWritePath` setting is the same path. Any other status line may
write the same format instead. A file older than 10 minutes is shown greyed with its age; with no file the
widget shows no usage bars and the session list still works.

## Files

`%APPDATA%\zob-sidepanel-agent\`: `config.json` (agent id, PC name, port, usage path), `macros.json`,
`devices.json` (paired tablets: name, token hash, date), the certificate and its DPAPI-protected key,
`hook.secret`, `control.secret`, and `agent.log` (macro runs, refusals, pairing attempts with the device
name and address but never the code or token, device revokes; one old file `agent.log.1` is kept).

## Security

- LAN: TLS with a pinned certificate, a bearer token per tablet (hashed on the PC), strict small bodies,
  rate-limited macros from a closed list, defined on the PC only.
- Settings page, hook endpoint and quit endpoint listen on `127.0.0.1` only, each behind its own secret.
- Pairing: the code is shown only on the PC and bound to its certificate; 2 minutes, 5 tries.

## Known limits

- The agent runs elevated but trusts `macros.json` and `devices.json` in `%APPDATA%\zob-sidepanel-agent\`,
  which any process of the same user can edit. Such a process could add a `keys` macro (or a device) and
  have the elevated agent send keystrokes with `SendInput`. Accepted for a single-user desk PC: a process
  running as that user can already do most of this itself.

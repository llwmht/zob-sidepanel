# Device checks

Checks that can only be done on a real device. Reference device: NVIDIA Shield Tablet K1,
Android 7.0, WebView 101. Run the checks of a milestone before closing it, and record the date.

## M0

- [ ] `adb install -r app/build/outputs/apk/debug/app-debug.apk` succeeds.
- [ ] The app opens to a blank screen from its launcher icon.

## M1

Run on 2026-11-25 (Shield K1, Android 7.0, WebView 101): all passed.

1. [x] Launch from the icon: the clock ticks; the device line shows `Chromium 101` and the same battery
   level as `adb shell dumpsys battery`.
2. [x] Brightness slider at minimum and maximum changes the window brightness (`sbrt=0.0` / `1.0` in
   `dumpsys window`); "Auto" removes the override.
3. [x] "Apps" opens the drawer; Settings opens from it; Back returns to the drawer, then to the panel.
4. [x] Back on the panel opens the drawer.
5. [x] `http://127.0.0.1:8770/panel/` in Chrome on the tablet: the clock ticks and "Running outside the
   app" shows (the bridge is not injected outside the app).
6. [x] From the PC, `curl.exe -m 5 http://<tablet-ip>:8770/` does not connect (server is loopback only).
7. [x] `adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME`
   lists `com.android.launcher3/.Launcher` and `io.github.llwmht.sidepanel/.PanelActivity`.
8. [x] Port taken: `adb shell am force-stop io.github.llwmht.sidepanel`, `adb reverse tcp:8770 tcp:8770`,
   launch: "The panel server could not start: Address already in use"; "Open apps" works.
   `adb reverse --remove tcp:8770`, "Try again": the panel loads.
   Note: right after a force-stop, `adb reverse` can fail with "Address already in use" for up to a
   minute while old connections time out; retry.
9. [x] Crash path (debug build): `adb shell am start -n io.github.llwmht.sidepanel/.PanelActivity --ez crash true`;
   the process is gone within about two seconds. Launch again: "The panel did not start properly last
   time, so it was skipped." "Try again": the panel loads and stays.
   (Since "Always on" below, it takes two such starts in a row.)
10. [x] `adb logcat -d | Select-String sidepanel` shows no exception other than the one forced in check 9.

## M1 — home app (Task 8)

Run on 2026-11-25: all passed except where noted.

- [x] Way back rehearsed first: `adb shell cmd package set-home-activity com.android.launcher3/.Launcher`
  sets the stock launcher as home without the chooser (works on Android 7.0). Last resort:
  `adb uninstall io.github.llwmht.sidepanel`.
- [x] `adb shell cmd package set-home-activity io.github.llwmht.sidepanel/.PanelActivity`, then reboot:
  the tablet boots into the panel (behind the swipe lock screen; see below).
  Wait about 15 seconds before rebooting: the setting is written to disk with a delay, and an
  immediate `adb reboot` loses it.
- [x] Crash while default home (debug build: `adb shell am start -n io.github.llwmht.sidepanel/.PanelActivity --ez crash true`,
  then Home): the panel comes back, no "choose a home app" dialog, the app is still the default home.
- [x] `adb shell am force-stop io.github.llwmht.sidepanel`, then Home: the panel comes back.
- [x] Charge limiter still running after reboot (`device/shield-k1/check.sh`).
- [x] Back to stock launcher with the command above; Fully Kiosk re-enabled.

Findings to handle later:
- The swipe lock screen shows over the panel after boot (Fully Kiosk used to dismiss it). Planned for M4.
- A package disabled with `pm disable-user` and enabled again stays in the "stopped" state and gets no
  boot broadcast until it is opened once by hand.

## M2

Run on 2026-11-25 (Shield K1, Android 7.0, WebView 101) with the owner's layout pushed by
`device/push-layout.ps1`: page 1 = web-page widget with the owner's dashboard (120 s), page 2 =
clock + weather + battery (30 s).

1. [x] Page 1 shows the dashboard with live data inside the frame.
   It keeps its own settings (theme, mode) apart from Fully Kiosk's; change them by tapping it.
2. [x] After 120 s, page 2: clock ticking, weather with real values, battery equal to `dumpsys battery`.
3. [x] After 30 s, back to page 1; the dashboard was not reloaded (it kept refreshing while hidden).
4. [x] Swipe from the right edge goes to the next page.
5. [x] Panel started with Wi-Fi off: "Weather unavailable" and the WebView error page in the frame.
   Wi-Fi back on: weather recovers within the 2-minute retry, the dashboard frame reloads by itself.
6. [x] Layout `{"schema":1,"pages":[]}` pushed: default layout plus the banner
   "Layout ignored: layout has no pages. Showing the default layout."
7. [x] Back opens the drawer; no exception from the app in logcat.
8. [ ] Memory after 30 minutes of rotation: see the M2 pull request.
9. [x] Fully Kiosk disabled, panel set as home, reboot: the tablet boots into the panel showing the dashboard
   (after the swipe lock screen, until M4). Charge limiter still running.

Found on the device and fixed in M2:
- Android 7.0 does not trust ISRG Root X1, so Let's Encrypt sites (the dashboard, Open-Meteo) failed with
  `net_error -202`. The app now adds ISRG Root X1 to its own trust anchors (network security config).
- WebView does not follow connectivity on its own: the app now calls `setNetworkAvailable` from a
  network callback, so the `online` event fires and widgets can recover.

## M3

Run on 2026-11-26 (Shield K1, Android 7.0) with a browser on a PC on the same Wi-Fi.

1. [x] With LAN editing off, the PC cannot connect to `http://<tablet-ip>:8770/`.
2. [x] Drawer, "Edit from another device": the screen shows the address and a 6-digit code.
3. [x] From the PC (curl):
   - `GET /api/layout` without a session → 401; `GET /editor/` → 302 to `/editor/pair.html`; the pairing page → 200.
   - `POST /api/pair` without `X-Sidepanel: 1` → 403.
   - Five wrong codes → the code on the device changes; the old code then → 401.
   - Right code → 200 with a session cookie; `GET /api/layout` with it → 200.
   - Same cookie with `Host: evil.example:8770` → 403; `PUT /api/preview` without `X-Sidepanel` → 403;
     `PUT /api/layout` with `{"schema":2}` → 400.
4. [x] In a browser: the pairing page, then the editor with the stored layout and the real widgets (including the
   framed dashboard) at the device's aspect ratio.
5. [x] Resize (grip) and move (drag) snap to the grid; selecting a widget shows its settings from the manifest.
6. [x] "Preview on device": the device shows the edited page; `layout.json` is unchanged. "Discard preview": back to the saved layout.
7. [x] A new empty page is refused in the browser ("page … has no widgets") before any request.
8. [x] Adding a widget and "Save": `layout.json` on the device contains the change.
9. [x] LAN editing turns itself off after 15 idle minutes (pairing page unreachable 16 minutes after the last use).
10. [x] After the review fixes: through `adb forward` (requests arrive as loopback), `/panel/` with Host
    `127.0.0.1:8770` → 200, with Host `evil.example:8770` → 403, `GET /api/layout` and `PUT /api/preview` → 403.
11. [x] A 1000-byte `POST /api/pair` → 413. Five wrong codes: the screen shows `------` and "Pairing locked …",
    the old right code → 401; reopening the screen shows a new code.
12. [x] Sessions stored before the 30-day expiry (no date) are refused and dropped; pairing again stores `<token>:<date>`.
13. [x] "Stop editing": the device no longer answers on the network.
14. [x] Memory over 30 minutes (screen off by the night script): total PSS 77 MB → 104 MB.

Notes:
- While the app is being updated (`adb install -r`), Android shows the stock launcher until Home is pressed.
- The night script turns the screen off from 00:00 to 08:00, which also applies while testing.

## M4

Run on 2026-11-26 (Shield K1, Android 7.0).

1. [x] The root `night.sh` was removed from `/data/adb/service.d`; the charge limiter still runs.
2. [x] Reboot: the device shows the panel directly, no swipe lock screen (`mShowingLockscreen=false`).
3. [x] Night "dim" with a 3-minute window: dark grey clock on black at brightness 1/255; a touch shows the panel at
   system brightness; after the window the panel stays at system brightness.
4. [x] Burn-in guard (read through WebView DevTools): `translate(2px, 1px)` → `(4px, 2px)` → `(2px, 4px)` every
   2 minutes, on the panel and on the night clock.
5. [x] First run after `pm clear`: the welcome screen (home app button, three templates); "Clock and weather" stores
   that template and shows it ("Set a location" in the weather cell); first run is then marked done. The default
   home setting survived `pm clear`.
6. [x] Night "off" with the device-administrator permission (`dpm set-active-admin`), 3-minute window: screen off at
   the start ("device administration policy"), stays off, back on at the end (woken by the app) with the panel in
   front at system brightness and no lock screen. Found here: the "turn screen on" window flag woke the screen 4 s
   after the lock, when the night dimming changed the window brightness; the flag was removed. A day-time sleep
   stayed off for 100 s across charge-limiter cycles, so the limiter does not wake the screen.
7. [x] 48 hours unattended: dims at night, back in the morning, panel still responsive. Ran 58 h (26 Nov 11:53 to 28 Nov 22:00) without a crash; dimming seen by the owner. Total PSS 620-740 MB at the end with the bots page in rotation, against 185-260 MB in the first 20 minutes after a fresh start: a slow growth to look into. Cause found on 29 Nov: the bots page (zob-bot `dashboard/web/app.js`) keeps every chart it has drawn in its `charts` Map and only drops the detached ones on a window resize, which never happens on the tablet; each one-minute refresh keeps the previous page alive (+163 DOM nodes a minute, 53 detached charts after 54 minutes). The panel itself stays at 18 nodes. Fixed in zob-bot (`app.js?v=27`) the same day: on the tablet `charts` holds 1 chart, 0 detached, and the DOM node count falls back after garbage collection instead of only growing.

## M5

Debug build in place of the signed one (same port); layout backed up and restored with root.

28 Nov, found and fixed: Settings did not scroll, so Connect Spotify was off screen in landscape; the widget cut its sign-in message.

1. [x] Loopback redirect (with v0.1.0, no install): Spotify's authorize page in Chrome on the tablet lands on
   `http://127.0.0.1:8770/spotify/callback?code=…&state=…`. 27 Nov: v0.1.0 answered "not found" there, as expected.
2. [x] Editor: the Spotify section shows the redirect URI; the client id is saved into `layout.json`. 29 Nov: both seen (the URI is cut at the panel's edge).
3. [x] Settings → Connect Spotify → Chrome → sign-in → "Spotify is connected"; back to the panel; Settings shows `Connected.`
4. [x] Android 7 trusts `accounts.spotify.com`, `api.spotify.com`, `i.scdn.co` (cover shows) and
   `query1.finance.yahoo.com`: no `SSLHandshakeException` or `net_error` in logcat.
   28 Nov: Yahoo fine. 29 Nov after the sign-in: no `SSLHandshakeException` or `net_error` in logcat.
5. [x] PC off, music on the phone: cover, title and progress move; previous, play/pause and next act within about a
   second; seek by touch; volume; the device list shows the phone and a speaker; transfer moves playback. 29 Nov: owner signed in and checked the controls.
6. [x] Nothing playing: "Nothing playing"; play resumes on the last device. 29 Nov: checked by the owner.
7. [x] `adb shell am force-stop io.github.llwmht.sidepanel`, relaunch: still connected. 29 Nov: the widget showed the playing track after the restart.
8. [x] Markets with `AAPL, SPY, QQQ, BTC-USD, MC.PA, ^GSPC, NOPE123`: prices and sparklines; `NOPE123` shows its
   error in its own row; values change on their own within a few minutes (BTC-USD at any hour). 28 Nov: all as described; BTC-USD 59,213 → 59,232 in a minute.
9. [x] Polling stops on the other page, at night, with the drawer open, and with the screen turned off by the power
   button in the daytime: `adb logcat -s sidepanel` shows no `http GET` line for 2 minutes; it resumes when the panel is back.
   28 Nov: other page, Settings and drawer checked (no Yahoo request for 3.5 minutes, then it resumed); night checked 29 Nov 00:01-00:05 (none); power button checked by the owner on 29 Nov.
10. [x] Wi-Fi off: Spotify shows `Offline`, market rows `Offline`; Wi-Fi back: both recover by themselves. 29 Nov: checked by the owner.
11. [x] From the PC with LAN editing on: `curl.exe -m 5 http://<tablet-ip>:8770/spotify/callback` → 403. 28 Nov: 403, with and without `code`.

## M6

Needs the agent (`zob-agent.exe`, see `docs/agent.md`) on the Windows PC and the tablet on the same Wi-Fi.

1. [ ] Install: run the exe, tray, Install, accept the UAC prompt. The tray status says installed; `%ProgramFiles%\zob-sidepanel-agent\zob-agent.exe` exists; the scheduled task `zob-sidepanel agent` exists.
2. [ ] Windows Firewall: the two inbound rules `zob-sidepanel agent` (TCP 8771 and UDP 5353) are limited to the private profile only, for the installed exe; after a second Install there are still exactly two. Note whether Windows shows a firewall prompt when the agent first runs without Install.
3. [ ] The scheduled task survives a switch to battery: unplug the laptop; the agent keeps running and the tablet still shows stats. Sign out and in: the agent starts by itself, elevated.
4. [ ] Pairing from Settings, Computers: the PC appears (mDNS on the Shield K1, Android 7; if not, Pair by address works). Tray, Pair a device..., type the code: "Paired". A wrong code is refused; five wrong codes close the window.
5. [ ] Stats live: CPU, GPU and RAM tiles update about every 2 s and the chart fills. Set `cpuTempWarn` low in the editor: the tile turns orange, then red from the threshold + 10; readable from two metres.
6. [ ] CPU temperature and the PawnIO note: with the agent as administrator and PawnIO installed the CPU temperature shows. As a normal user the tile says "Run the agent as administrator for CPU temperature". As administrator without PawnIO it says "Install PawnIO for CPU temperature". GPU values show in every case.
7. [ ] Claude hooks: settings page, Install Claude Code hooks; `~/.claude/settings.json` keeps the other hooks and the status line, and `settings.json.zob-backup` exists. With the live Claude Code (CLI and desktop app) check that the installed hooks really fire: a session appears on the tablet within a few seconds with the project folder name; a permission request shows as "Permission: Bash" with the start of the command, then "Working..." once answered and "Waiting for you" after Stop. Claude Code is not slowed and shows no hook error, also with the agent quit. Remove hooks takes only our entries out.
8. [ ] Usage bars: set claude-hud `display.externalUsageWritePath` to the agent's usage path (default `%USERPROFILE%\.claude\zob-usage.json`); the 5-hour and weekly bars show with reset times; after 10 minutes without a Claude Code session they grey out with their age.
9. [ ] Now playing: play something in Chrome or Spotify on the PC; cover, title, artist, app and progress show; previous, play/pause and next act within about 2 s; the volume slider changes the PC volume.
10. [ ] Macros: a `program` macro for Notepad launches it. The owner runs `ProgramMacroStartsNotepadUnelevated` from an elevated terminal (`ZOB_MANUAL=1`), or the equivalent through the installed agent, to confirm Notepad is not elevated. `url` and `keys` macros work. The mic toggle button shows muted in red and flips the Windows microphone mute. `lock` and `screensOff` work.
11. [ ] Hold macros: `shutdown` (or `restart`) needs a 1 s hold (the ring fills); a short tap does nothing. `sleep`: check the PC really goes to sleep (SetSuspendState may need the shutdown privilege). A second macro within one second says "Too fast".
12. [ ] Audio output: the `audioOutput` macro switches the default output device. If it fails, revert commit e52b495's behaviour to "Not available yet".
13. [ ] Two PCs, if available: pair both; tapping the other PC in the Computers widget makes stats, now playing, macros and Claude Code follow it.
14. [ ] PC off or unplugged: standalone widgets (clock, weather, Spotify, markets) keep working; the PC widgets say "<name> is offline" and recover by themselves when the PC is back. With no PC paired they say "Pair a computer in Settings".
15. [ ] Revoke the tablet on the agent's settings page: the widgets say "Pair again (Settings)". Forget on the tablet removes the PC from the list.
16. [ ] Polling stops on another page, at night and with the screen off: `adb logcat -s sidepanel` shows no request to the PC for 2 minutes.
17. [ ] Update: run a newer exe and choose Install: the running copy quits, the file is replaced, the agent restarts and the tablet stays paired.
18. [ ] Address heal: give the PC a new IP address (renew the DHCP lease, or reconnect it to the network so it gets another one). Within a few minutes (the tablet searches by mDNS at most every 5 minutes while the PC fails) the PC widgets on the tablet are back online by themselves, without pairing again.
19. [ ] Usage without claude-hud: with claude-hud absent, the Claude Code widget shows a real % (or local token counts and `this PC`) within a minute of appearing; it stops asking when you leave the page.

## M7

Liquid Glass look. Tablet with the debug build, editor open on the PC and paired.

1. [ ] Refraction visible on the four wallpapers (Strands, Chrome, Bloom, Frames): pick each in Wallpaper; the light bends at the rim of every pane and the page control, with no black or frozen screen.
2. [ ] Text readable at two metres on every page and wallpaper, including an uploaded bright photo (the dim under the panes rises).
3. [ ] Page change smooth: swipe and let rotation turn the pages; the new page fades in with its glass, no stutter or flash of an empty pane (also on a page with a web page widget: it never shows a pane).
4. [ ] Reduce Transparency: switch it on and Save; solid panes over a dimmed wallpaper, no glass. Switch it off: the glass is back.
5. [ ] Image upload, replace and remove: Upload Image with a large phone photo; the tablet shows it by itself within a few seconds as a preview (the toolbar shows Discard), and it stays after Save. Upload another one: it replaces the first. Remove Image: the tablet goes back to the last generated wallpaper by itself.
6. [ ] Left on: the app runs 12 h (overnight, with night mode), then the glass is still drawn and the panel reacts to touch.
7. [ ] Editor preview matches the tablet: same widgets, places, wallpaper and glass on the stage as on the tablet after Save.
8. [ ] Glass sliders live on the stage: drag each of the eight sliders; the stage glass follows while dragging; a preset button sets all eight.
9. [ ] Undo, Ctrl+S, Delete: move a widget and press Ctrl+Z (it goes back); Ctrl+S saves (status "Saved"); Delete removes the selected widget, and not while a field, switch or slider has focus.

## M8

Markets styles. Tablet with the debug build, editor open on the PC and paired; Markets with a few symbols (for example `AAPL, SPY, BTC-USD, MC.PA`).

1. [ ] Each of the 8 styles (List, Focus, Tiles, Spotlight, Compare, Charts, Range, Ticker) at 4x4, 9x2 and 3x2: pick each in the editor and Save. Every style fills its cell, nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Period Month on Compare: set Period to Month. The lines for all symbols start and end at the same x positions and are aligned with each other, and the labels say Month.
3. [ ] Focus 1Y chip: tap 1D, 1W, 1M and 1Y; each chip redraws the chart and the change. Then on a symbol never shown on 1Y in the last 30 min (the 1Y rows stay cached that long), turn Wi-Fi off before tapping 1Y: "Unavailable" shows for about 3 s and the chip goes back to the previous period. Wi-Fi back on, wait about a minute (offline rows stay cached 60 s), tap 1Y again: the year chart shows.
4. [ ] Ticker smooth for 1 minute: the Ticker scrolls without stutter or jumps for a full minute, and the loop point is not visible. It stops moving while its page is not shown.
5. [ ] Reduce motion: turn on "Remove animations" in the Android settings (Developer options, animation scales off; or Accessibility where the device has it). Spotlight no longer fades between symbols and Ticker becomes a static list; turn it off and the motion is back.
6. [ ] Editor picker stays responsive: open the Markets inspector in the editor with the 8 live thumbnails; the picker opens at once, scrolling and picking a style do not lag, and the stage follows the choice.
7. [ ] Spotlight changes symbol every 5 s: it moves to the next symbol about every 5 seconds. Switch to another page, open the drawer or turn the screen off: it stops (no `http GET` line for the widget in `adb logcat -s sidepanel` and no visible change when you come back); it carries on when the page is shown again.
8. [ ] A failing symbol: add a typo such as `NOPE123` to Markets. In every one of the 8 styles a "No data for NOPE123" line shows below the widget, and the other symbols still show their values.
9. [ ] Range labels: in Range, the low, now and high labels show only on cells at least 6 wide that are not strips (3 or more cells high): 8x4 shows them, 4x4 and 9x2 do not (the bar alone remains).

## M9

PC stats styles. Tablet with the debug build, editor open on the PC and paired, agent installed on the PC. The new data (cores, network, disks) needs the agent from this milestone: reinstall it on the PC (run the new exe, tray, Install) before checks 1 to 6; check 7 needs the old agent first, so do it before reinstalling.

1. [ ] Each of the 9 styles (Gauges, Chart, Meters, Rings, Rings only, History, Cores, Network, Disks) at 4x4, 9x2 and 3x2: pick each in the editor and Save. Every style fills its cell, nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Cores shows the PC's real number of logical cores: the header says `CPU · N cores` (on a cell at least 4 wide and 2 high, or on a strip) and N, and the number of squares, equal the logical processors in Task Manager, Performance, CPU. At 3x2 there is no such header: count the squares instead. The clock (`· x.x GHz` after the temperature) shows when the agent reports it; it may need the agent run as administrator.
3. [ ] Network moves during a download: start a large download on the PC; the down figure and the area above the line rise (MB/s), and fall back when it ends. An upload (for example a cloud sync) moves the figure and area below the line. At 3x2 Network shows only the two figures (no chart): check that they move.
4. [ ] Disks lists every fixed drive with the right free space: on a cell tall enough (for example 4x4) each drive letter shows; smaller cells show the first drives and "+N more" for the rest. Each shows "<n> GB free" (or "<n.n> TB free" from 1000 GB) matching Explorer, This PC (TB to one decimal: Explorer's 3.63 TB reads 3.6 TB), and a bar for the space used (orange above 75 %, red above 90 %). Size and "<used> of <size>" show on cells at least 4 wide and tall enough. The activity line (a green dot and MB/s) only shows for drives where the agent reports a rate, and says "idle" at 0; with no rate there is no activity text. A PC with no fixed drive says "No drives". Note: with storage sensors enabled the agent reads each disk's SMART data every 5 s while a tablet is watching; if the PC has a backup HDD that normally spins down, leave the tablet on Disks for 15 minutes and check the drive still goes to sleep (if it is kept awake, report it).
5. [ ] Hot CPU turns red: lower `cpuTempWarn` to 40 in the editor and Save (red follows the temperature only, not the load). The CPU part turns red from that temperature: the dial value in Gauges, the value in Chart, the CPU line of the Rings legend, the temperature in the Cores header and the CPU lane in History. Do the same with `gpuTempWarn` for the GPU. The CPU temperature needs the agent run as administrator (and PawnIO, see M6 check 6); as a normal user the temperature shows "—".
6. [ ] Editor picker: open the PC stats inspector; the style picker shows 9 live thumbnails, opens at once, scrolling and picking do not lag, and the stage follows the choice. Change the CPU or GPU warning in the settings: the thumbnails and the stage turn red at the new threshold. Type a few digits one after another into a warning field: the 9 thumbnails rebuild on every change, and the editor stays responsive (no stuck keystrokes).
7. [ ] Old agent: with the agent from before this milestone still installed, Cores, Network and Disks say "Needs a newer agent" (the other six styles work as before). After reinstalling the agent on the PC (run the new exe, Install), the three fill in within a few seconds, without pairing again. With the new agent, right after the tablet screen turns on Network may show "—" for about 5 s, never "Needs a newer agent".

## M10

Weather styles. Tablet with the debug build, editor open on the PC and paired; a Weather widget with a place set (latitude and longitude).

1. [ ] Each of the 14 styles (Now, Hourly, Week, Rain, Sun, Details, Hero, Compact, Band, Heatmap, Clock, Wind, Yesterday, Air) at 4x4, 9x2 and 3x2: pick each in the editor and Save. Nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Rain against the real sky: on a day with showers, watch Rain for an hour. The countdown ("Rain in 20 min", "Rain stops in 10 min") and the bars match what happens outside.
3. [ ] Air with the network on, then with `air-quality-api.open-meteo.com` blocked (for example in the router, or a hosts entry on a rooted tablet): Air says "Air quality unavailable", the other styles keep working, and Details loses only its air tile.
4. [ ] Editor picker: open the Weather inspector; the 14 thumbnails show at once, scrolling and picking do not lag, and the stage follows the choice. The thumbnails make no weather request: the editor's devtools Network tab shows no `open-meteo.com` request from the thumbnail frames (`frame.html?mini`).
5. [ ] A place outside Europe (for example Tokyo, 35.68, 139.69): Rain still says something true (it falls back to the hourly data there).

## M11

Clock styles. Tablet with the debug build, editor open on the PC and paired; a Clock widget.

1. [ ] Each of the 18 styles (Digital, Analog, Words, Flip, World, Day ring, Calendar, Progress, Arcs, Binary, Timeline, Countdown, Stack, Moon, Sky, Dots, Timer, Year) at 4x4, 9x2 and 3x2: pick each in the editor and Save. Nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Seconds on time: turn on Show seconds and watch Digital, then Analog, for a minute each. The seconds and Analog's second hand move once a second, never lag behind or skip one, and the minute turns over with the seconds.
3. [ ] Timer: tap the ring to start (it counts down and says when it ends), tap to pause, tap to resume, tap the 5 min chip (it starts over at 5:00). Let it finish: the ring flashes at 0:00, and a tap brings it back to idle. Start it again, switch to another page for a minute and come back: the time left is right.
4. [ ] World against a phone's world clock: with the default cities (London, New York, Tokyo), each time and day matches the phone.
5. [ ] Sun times: set Paris's coordinates (48.86, 2.35). Digital's sunrise and sunset, and Day ring and Sky, are within 3 minutes of a weather app's.
6. [ ] Editor picker: open the Clock inspector; the style picker shows 18 live thumbnails (the Timer one shows 17:48 running), opens at once, and scrolling and picking do not lag.

## M12

Spotify styles. Tablet with the debug build, editor open on the PC and paired; a Spotify widget, signed in with Premium, music playing on a phone or computer.

1. [ ] Each of the 15 styles (Now, Cover, Ambient, Vinyl, Queue, Controls, Mini, Bars, Recent, Ring, Cassette, Poster, Mosaic, Devices, Up next) at 4x4, 9x2 and 3x2 with real music: pick each in the editor and Save. Nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Every control, each followed on the phone within 5 s: play, pause, previous, next (Now, Controls), shuffle and repeat (Controls at 6x4: shuffle green when on, repeat goes off, all, one), like (Controls, Cover: the heart fills at once and the song shows in Liked Songs; a second tap removes it), seek by tapping the bar (Now, Mini, Bars), volume by dragging (Controls at 6x4: the phone's volume follows while dragging and lands on the value let go), another device (Devices: playback moves there), a Recent track (it plays). A tap on a button never also seeks.
3. [ ] Nothing playing: Now shows "Nothing playing" and the last device; play resumes there.
4. [ ] Reconnect for the new scopes, with a sign-in from before M12: Recent says "Reconnect Spotify in Settings to see this" and the heart is missing in Controls and Cover; Settings says "Reconnect Spotify to enable Recent and Like". Reconnect Spotify in Settings: Recent lists the last tracks and the heart works. If Like (the heart missing) or Recent keep asking to reconnect after reconnecting, Spotify needs the extra library scopes its reference lists (`docs/bridge.md`): note it, do not add them here.
5. [ ] Cover colours on several albums (a colourful one, a dark one, a black and white one): Ambient, Bars, Cassette's label and Poster's band take the cover's colour, the black and white one stays grey.
6. [ ] Animations: Vinyl, Cassette's reels and Bars move while playing, stop when paused, stop when the page is swiped away and carry on moving when it comes back. With Remove animations on (Android accessibility), they never move.
7. [ ] Editor picker: open the Spotify inspector; the 15 thumbnails show at once from sample data, do not move, and scrolling and picking do not lag.

## M13

Claude Code styles and the Fable limit. Tablet with the debug build, editor open on the PC and paired; the agent running with Refresh usage with Claude Code on; a Claude Code widget; two or more Claude Code sessions open on the PC.

1. [ ] Each of the 11 styles (Overview, Gauges, Sessions, Attention, Timeline, Budget, Compact, Board, Rings, Rings only, Dials) at 4x4, 8x4, 3x4, 6x2, 3x2 and 9x2: pick each in the editor and Save. Nothing is cut or overlaps, and the text is readable at two metres.
2. [ ] Fable: within 2 hours of the widget being shown, the Fable limit appears (Overview, Gauges, Rings, Dials) and its % is within a point of the Claude app's "Fable" usage. Current session and This week match the Claude app too.
3. [ ] Attention: in a session, run a command that asks for a permission. Within 2 s the widget shows "Needs permission" with the project and the command; after answering it goes back to the next waiting session or "All clear".
4. [ ] Stale and empty: quit the agent's probe source (switch off Refresh usage) for over 30 minutes: the % turns grey with "Updated N min ago". Close every session: the session styles say "No open sessions".
5. [ ] Swipe to another page for a minute and back: the widget never goes blank, it shows the last data until the next answer.
6. [ ] Editor picker: open the Claude Code inspector; the 11 thumbnails show the sample (three limits, four sessions) at once, and scrolling and picking do not lag.
7. [ ] Budget with Budget window on This week, then on Fable, at 4x4, 2x3, 3x2 and 6x1: the % (and the reset, at 4x4 and 2x3) match the Claude app and, past the first 17 hours of the week, it says what is lost at the reset or when the limit is hit.

## M14

PC Now Playing styles. Tablet with the debug build, editor open on the PC and paired; the agent running on a paired PC; a PC Now Playing widget; Spotify playing on the PC, then a live radio in Chrome (no duration), then VLC paused on a file with no cover.

1. [ ] Each of the 13 styles (Now, Cover, Ambient, Vinyl, Controls, Mini, Bars, Ring, Cassette, Poster, Volume, Source, Strip) at 4x4, 8x3, 8x1, 3x4, 6x2, 3x2 and 9x2, with each of the three sources: pick each in the editor and Save. Nothing is cut or overlaps, the text is readable at two metres, and the accent is blue, not green.
   Source at 4x4: note whether the cover shows (the shared layout may leave it out at that size); either way nothing is cut.
2. [ ] Play, pause, previous and next from the tablet (Now, Controls, Mini, Source, Strip): the PC follows within 2 s and the widget shows it. Where the app has no previous or next (the radio), those buttons are dimmed and a tap does nothing. No shuffle, repeat or seek anywhere, and tapping a progress bar does nothing.
3. [ ] Volume by dragging the Controls slider (6x4), the Strip bar (8x1) and the Volume knob (4x4, round the dial): the % shown follows the finger, the PC's volume follows while dragging and lands on the value let go.
4. [ ] A live stream (the radio) shows "Live" where times show (Now, Bars, Ring, Poster, Source) and an empty progress line, never 0:00 / 0:00.
5. [ ] Close every player: "Nothing playing on <PC name>" with no play button. A failed action: stop the agent on the PC while the widget shows a track and tap pause at once, before the widget notices: the tap's error flashes in orange or the widget goes straight to the offline message, within one poll (2 s); the offline message then stays until the agent runs again.
6. [ ] Cover colours: Ambient, Bars, Cassette's label and Poster's band take the Spotify cover's colour; VLC without a cover stays grey. A new track changes the cover within 2 s.
7. [ ] Editor picker: open the PC Now Playing inspector; the 13 thumbnails show the sample cover at once, draw once (each asks the sample once, nothing polls afterwards) and do not move, and scrolling and picking do not lag.
8. [ ] Spotify unchanged: a Spotify widget next to it looks and behaves as in M12 (green accent, shuffle, repeat, seek), except that the device line shows a computer icon for a computer device (Spotify playing on the PC).

## M15

Shortcuts styles. Tablet with the debug build, editor open on the PC and paired; the agent running on a paired PC with about 10 macros, one of each kind (program, web page, keys, lock, screens off, mic, audio output, sleep, restart, shut down); a Shortcuts widget. Never run a macro while testing: screenshots only, except the owner's checks 2 and 3.

1. [ ] Each of the 8 styles (Grid, Deck, Keycaps, List, Sections, Mic, Dock, Pills) at 4x4, 8x4, 3x4, 6x2, 3x2, 9x2 and 2x1: pick each in the editor and Save. Nothing is cut or overlaps, the text is readable, the hold macros (sleep, restart, shut down and any confirm macro) show their mark at rest (ring, outline, "Hold" or red dot), and "+N" counts the keys that do not fit. Grid shows "Shortcuts" and the PC name from 3x3.
2. [ ] Owner only: on Sleep, press and release before 1 s, then press and slide the finger off the key before 1 s: the ring fills while pressed and empties, nothing runs on the PC. Never hold the full 1 s while testing.
3. [ ] Owner only: toggle the mic on the PC (its own shortcut or the Windows mic setting): within 5 s the mic key turns red "Muted" (green "Mic on" in Mic, red in every style that shows the mic key), and back.
4. [ ] States: stop the agent: "Computer is offline" or "PC unavailable" within 5 s, the keys come back when it restarts. A PC with no macros: "No macros on this computer".
5. [ ] Editor picker: open the Shortcuts inspector; the 8 thumbnails show the sample macros at once, draw once (each asks the sample once, nothing polls afterwards), do not move, and scrolling and picking do not lag.

## M16

Battery styles. Tablet with the debug build, editor open on the PC and paired; the tablet unplugged, then on the charger.

1. [ ] Each of the 8 styles (Ring, Cell, Big, Gauge, History, Details, Segments, Strip): pick each in the editor and Save. Text never clips from 2x1 to 12x8, the level and the state words are right.
2. [ ] Plugged in under the charge limiter: within 15 min of the limiter stopping the charge, and as long as the level stays flat or falls, the state reads "Plugged in · Held" (no bolt, no "Full in").
3. [ ] When the limiter lets the tablet charge: "Charging" with a bolt while the level rises. "Full in" shows only once the climb has risen 2 points over at least 10 min; on the limiter's short 55 to 60 % climb it may show only near the top, or not at all.
4. [ ] History fills over a few hours (one band per charging stretch) and survives an app restart.
5. [ ] Bridge unavailable: open the panel outside the app, in a browser (a desktop browser, or `http://127.0.0.1:8770/panel/` in Chrome on the tablet as in M1 check 5): the Battery widget reads "Battery unavailable".

## M17

Computers styles. Tablet with the debug build, editor open on the PC and paired; the agent running on two paired PCs, one playing music; a Computers widget, a Now Playing widget and a PC stats widget on the same page.

1. [ ] Each of the 8 styles (List, Cards, Tiles, Status, Switcher, Focus, Dots, Strip) at 4x4, 8x4, 3x4, 6x2, 3x2, 6x1, 3x1 and 9x1: pick each in the editor and Save. Text never clips, every PC is drawn or counted in "+N", the selected PC stands out, and the load and music show only for a PC that answers.
2. [ ] In each style, tap the PC that is not selected: it shows selected at once, and within 5 s Now Playing and PC stats show that PC. Tap the selected PC: nothing happens. Tap the first PC again to switch back.
3. [ ] Switch one PC off (or stop its agent): a PC that answered before reads "Offline · 1 min ago" at once (1-minute floor, then n min ago); the selected PC shows offline within about 5 s, another PC within about 30 s (background probe); its load and music go. It comes back "Online" when the agent restarts.
4. [ ] Editor picker: open the Computers inspector; the 8 thumbnails show the 3 sample computers at once, draw once (each asks the sample once, nothing polls afterwards), and a tap on a thumbnail picks the style without selecting a PC.
5. [ ] Bridge unavailable: open the panel outside the app, in a browser (as in M16 check 5): the Computers widget reads "Computers show on the tablet".

## M18

Web page frames. Tablet with the debug build, editor open on the PC and paired; a Web page widget with an https page that allows being framed (a desktop-sized page, e.g. a wiki article), and a second Web page widget for the other addresses.

1. [ ] Each of the 4 frames (Bare, Card, Browser, Caption) at 4x4, 8x4, 3x4, 6x2, 3x2, 6x1, 3x1 and 9x1: pick each in the editor and Save. Bare fills the cell edge to edge with no glass; Card, Browser and Caption sit on glass with the page in a rounded card; the Browser bar (globe, host, reload button) and the Caption line (title or host) show from 2 cells high, Card below. Resizing the widget in the editor never reloads the page.
2. [ ] Zoom 50 on the desktop page: the page is laid out twice as wide and tall and scaled down to fit, nothing cut; 150 enlarges it; an empty zoom acts as 100, 30 as 50, 200 as 150.
3. [ ] Dark: a light page shows dark with its hues kept (photos invert too), with no white edge around the page.
4. [ ] Locked: the page no longer scrolls or follows links and a swipe across it turns the panel page; in Browser the lock shows in the bar and the reload button still works.
5. [ ] A site that refuses framing (e.g. a big search engine's home page): "Can't show <host>" with the blocked-circle icon, and "The site doesn't allow being framed" under it when there is room (one line at 6x1); the Browser bar and the Caption line stay.
6. [ ] An http address: "Only https pages can be shown", no empty frame. An empty or non-web address: "Set an https address in the editor".
7. [ ] Browser at 8x4: "Loaded HH:MM" shows after the first load; tap the reload button: the page reloads and the time updates. With "Reload every" at 1 min the time moves each minute; turn Wi-Fi off and on: the page reloads about 5 s after the network is back.
8. [ ] Editor: switch the frame from Bare to Card: the glass pane comes back behind the widget at once; Card to Bare: it goes. Save, and the panel shows the same.

## Charge limit (PLAN M8)

Tablet with the debug build, rooted, charger plugged in, battery below 95 %. On the Shield K1, `device/shield-k1/charge-limit.sh` removed from `/data/adb/service.d/` first. Switch path below: the one the Settings page shows. Run on the K1 on 2026-12-03 over adb, on a weak USB charger (Magisk granted by hand, see device/README.md).

1. [x] Settings → Charge limit → Find the charger switch; accept the root prompt once. After about a minute per switch tried: "Found: TI bq2419x (Shield K1)" on the K1, and "Switch: …" shows its path. On a device without root: "Root not available".
2. [x] Stop at = the current level, Resume at = 5 below, tick Limit charging: within a minute the switch reads its off value (`su -c cat <path>`) and "Now: held (charger off)"; `current_now` moves toward discharging.
3. [x] Unplug and replug the charger while held: it stays held. (2026-12-03 with the owner: the K1 driver turns charging back on at replug, the app turns it off again 13 s later.)
4. [x] Stop at above the level: charging resumes within a minute ("Now: charging"). Resume at 58 with Stop at 60: refused, the old values come back.
5. [x] Untick Limit charging: the switch reads its on value at once, "Limit off".
6. [x] With the limit on and held, force-stop the app: it comes back as the home app and the switch is still off (2026-12-03: off again 5 s after the restart). Restart the tablet: it charges until the app starts, then the limit holds again (2026-12-03: off again about 7 s after boot completed).
7. [x] One root grant: the Magisk log shows one `su` request for the app, not one per minute.

## M19 — Calendar

Needs the owner's calendar links: Google (Settings → the calendar → "Secret address in iCal format"), iCloud (share the calendar as "Public Calendar"; on a calendar shared with you, its owner may have to turn that on), Outlook (Settings → Calendar → Shared calendars → Publish a calendar, "Can view titles and locations", the ICS link). Tablet with the debug build, editor open on the PC and paired.

1. [ ] Paste the three links in the editor (Calendar 1 to 3, a name each) and Save: the week shows within a minute, in three colours.
2. [ ] Compare one week with each provider's own week view, event by event, including a recurring event and an all-day event: same titles, days and times.
3. [ ] Add an event in Google and see it on the tablet after the provider's lag. Note how long it took here: ______ (Google caches the secret address for up to several hours; Outlook's feed lags too).
4. [ ] Wi-Fi off: the last week stays on screen, and after an hour it shows its age. Wi-Fi back: it refreshes by itself.
5. [ ] A wrong link (change one character): `<name>: Link not found (404)` appears and the other calendars still show.
6. [ ] Each style (Today, Columns, Agenda, Grid) at its size on the K1: readable from two metres.
7. [ ] `adb logcat -s sidepanel` shows no link path (no host path or token of any calendar link).
8. [ ] Legend: the calendar names appear with their colours in the styles that have room for it (Today, Agenda).
9. [ ] First show with no cache (new widget or cleared data): "Loading calendars…" shows until the first week arrives.
10. [ ] Record the Outlook feed size (it must stay under 8 MB): ______. Above 8 MB the calendar shows `<name>: Too large`.
11. [ ] An unnamed calendar shows its host or "Calendar N" in the legend and notes, never its link.

## M20 — News

Needs the owner's Feedly OPML (feedly.com/i/opml, from the web app). Tablet with the debug build, editor open on the PC and paired.

1. [ ] In the editor, News widget, Feeds: Import OPML with the Feedly file: a folder choice appears (All feeds, then each folder); pick one and that folder's feeds are added as chips; after Save the articles show within a minute.
2. [ ] One News widget per theme (a feed folder each): each shows only its own feeds.
3. [ ] Each of the 8 styles (List, Cards, Hero, Ticker, Mosaic, Headlines, Photo, By source) at its default size: readable from two metres.
4. [ ] Open an article from a feed that carries the full text: the whole article shows in the reader.
5. [ ] Open an article from a summary-only feed: the summary and "Read on the site" show.
6. [ ] "Read on the site" opens the browser; coming back (Home) returns to the panel.
7. [ ] A feed that refuses automated readers shows its name with `Refuses automated readers (403)`, and the other feeds still show.
8. [ ] The reader closes by itself at night (screen off / night mode).
9. [ ] `adb logcat -s sidepanel` shows no errors and no article text.
10. [ ] An `http://` feed in the OPML loads (upgraded to https): its articles show.
11. [ ] While the reader is open the pages do not rotate; after Close the rotation resumes.
12. [ ] The reader left untouched closes by itself after 5 minutes, and the rotation resumes.

## Page templates

Tablet with the debug build, editor open on the PC. Do not Save: use Preview, then Discard.

1. [ ] Add Page opens a sheet: Blank page first, then 13 templates, each with a miniature of its page.
2. [ ] Add Page → Home, then Add Page → Kitchen: two pages named after them, each selected when added.
3. [ ] Preview on Tablet: both pages show on the K1; the calendars ask for a link, the weather is Paris, the news widgets load articles.
4. [ ] Discard: the tablet goes back to its saved layout (same md5 as before the check).

## Conditional pages

Tablet with the debug build, editor open on the PC, at least three pages, a paired PC running the agent. Use Preview, then Discard.

1. [ ] Page 2, Show → At set hours, a window that excludes the current time, Preview: rotation goes from page 1 straight to page 3 with a smooth slide (no stall on its first frames); a swipe still reaches page 2, and the dots still count it.
2. [ ] Change the window so that it includes the current time, Preview: page 2 is back in the rotation.
3. [ ] A page of PC widgets, Show → PC is on, Preview: with the agent running the page rotates; quit the agent and within about a minute rotation skips the page; start the agent again and the page comes back.
4. [ ] Select another paired computer that is off (Computers widget): the page is skipped; select the running one: it comes back.
5. [ ] Every page set to a rule that fails: all the pages rotate as before.
6. [ ] Memory after 30 minutes of rotation with a skipped page: no higher than without the rule (three pages are kept painted for 5 seconds before a skip, instead of two).

## Duplicate and move to page

Editor open on the PC, at least two pages. Do not Save.

1. [ ] Select a widget with settings (a Calendar with its link, or Markets with symbols) and press Ctrl+D: a copy appears at the first free place, selected, with the same style and settings; Ctrl+Z removes it. The browser's bookmark dialog does not open, and nothing is duplicated while a field, switch, slider or button has focus.
2. [ ] The widget's **Duplicate** button does the same. On a page with no room left for the copy, the status says "No room on this page for a copy" and Undo has no new step.
3. [ ] **Move to page**: pick another page; the editor shows that page with the widget selected, at the same place when it was free there, with its settings; the first page no longer has it; Ctrl+Z puts it back. A page with no room refuses ("No room on that page") and the choice goes back to "Choose".
4. [ ] On a page with a wallpaper of its own, **Duplicate Page**: the copy comes right after it in the sidebar, selected, named after it with a 2, with the same widgets, duration and wallpaper; Ctrl+Z removes it.

## JSON Value

Tablet with the debug build, editor open on the PC and paired. The first widget to use `net.fetch`.

1. [ ] Add a JSON Value widget with `https://api.github.com/repos/llwmht/zob-sidepanel`, path `stargazers_count`, label "Stars", and Save: the number shows within 5 s.
2. [ ] An API that refuses browsers (no CORS): the editor's stage reads "Check it on the tablet", and after Save the tablet shows the number.
3. [ ] Each of the 3 styles (Big, Chart, Line) at 2x1, 4x1, 2x2, 4x2, 4x4 and 12x8: the number never clips and reads from two metres. In Chart the curve gains a point about every 5 minutes.
4. [ ] "Blue at or below" and "Orange at or above" around the number: it turns blue with "Low", orange with "High"; both emptied, it is white again.
5. [ ] A wrong path: "Nothing at this path". An address that does not exist on the site: "HTTP 404". An `http://` address: "Only https". `https://192.168.1.1/`: "Private address".
6. [ ] Wi-Fi off for more than 5 minutes: the last number stays, dimmed, with "Offline" under it (beside the label in Line, from 4 cells wide). Wi-Fi back: it refreshes within about 2 minutes.
7. [ ] `adb logcat -s sidepanel` names the site on an error, never the path of the address.

## Always on

Tablet with the debug build. For checks 2 and 3, the device-administrator permission and night mode "off" with a window around the current time.

1. [ ] Force-stop the app, run M0 check 9 once and launch again: the panel loads. Force-stop, run check 9 twice in a row and launch again: "The panel did not start properly the last two times, so it was skipped." "Try again": the panel loads and stays.
2. [ ] During the night window, screen off: press the power button and touch nothing. The dimmed clock shows, and the screen goes off again after about a minute. Press it again and touch the screen: the panel shows, then the screen goes off after about a minute.
3. [ ] At the start of the window the screen still goes off, and at its end it still comes back on.
4. [ ] Save a change in the editor and cut the power at once (a tablet without a working battery): the layout is still there after the restart.
5. [ ] During the night window, wake the tablet, touch the panel, open the drawer and stay there two minutes: the screen stays on. Back on the panel, touch nothing: it goes off after about a minute.

## Limits between the panel, the network and the PC agent

Tablet with the new app, PC with the new agent.

1. [ ] The panel loads with its own layout, and Spotify, quotes and PC widgets answer.
2. [ ] The editor opened from the PC shows its preview, and "Stop editing" brings the panel back.
3. [ ] The cover image of what the PC plays still shows.
4. [ ] The Claude Code widget follows a session: working, permission (with the command), waiting.
5. [ ] Settings > Computers shows "online · agent" and the version of the release for a PC that answers, within 3 seconds; a PC that is off shows "offline" without a version.

## Widget self-test

1. [ ] Settings, "Check every widget style": the styles go by one after another, then the report shows how many failed or were slow. Note both numbers and the time here.
2. [ ] "Back to the panel": the panel is back on its own layout and turns its pages. Left on the report, it comes back by itself after 10 minutes.
3. [ ] The same button with another app opened between the panel and Settings, and with the panel as the home app: the check starts, not the ordinary panel.
4. [ ] With the panel as the home app (Android 7), after "Back to the panel": `adb shell "dumpsys activity activities | grep PanelActivity"` names one `ActivityRecord` for the panel, not two. The same after a Spotify sign-in from Settings, and at the end of a night "off" window with another app in front.

## Small faults

1. [ ] A Web page with "Reload every" 1 min, on a page that takes turns with others, Browser style: "Loaded" shows the time of the current turn, not a minute counted while the page was hidden, and the page does not flash white when it comes in.
2. [ ] JSON Value with an address that has a `|` or a space in its query: the number shows, as in the browser.
3. [ ] After an update, night mode still starts and ends at its hours.

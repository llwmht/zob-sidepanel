# zob-sidepanel

Turn an old Android phone or tablet into an always-on widget panel next to your computer.

zob-sidepanel replaces the Android home screen with pages of widgets: a clock, the weather, any web
page, your music. It works on its own with just Wi-Fi and a charger. Later it will also pair with a
small agent on your PC for hardware stats, what is playing, Claude Code sessions and macro buttons.

**Status: early development.** Nothing is usable yet. The design and roadmap are in
[docs/PLAN.md](docs/PLAN.md).

- Android 7.0 or newer, no root needed (root unlocks extras such as a charge limit).
- Widgets are plain HTML and JavaScript.
- Layouts are edited from a browser on another device.

## Install a release

Download `zob-sidepanel-vX.Y.Z.apk` from the [releases](https://github.com/llwmht/zob-sidepanel/releases),
allow installing apps from your browser or file manager, and open it. The first run asks you to make it the
home screen and to pick a starting layout. Android 7.0 or newer.

## Try it (developers)

Needs JDK 17+ and the Android SDK. Build and install the debug APK on a device with USB debugging:

```powershell
.\gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Make it the home app, and go back to the stock launcher:

```powershell
adb shell cmd package set-home-activity io.github.llwmht.sidepanel/.PanelActivity
adb shell cmd package set-home-activity com.android.launcher3/.Launcher
```

The second command uses the stock launcher of the reference device; use your launcher's component
(`adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME`).
On the device: Settings, Apps, gear icon, Home app. Uninstalling the app also restores the previous home.

## Layouts

The panel shows pages of widgets on a 12 x 8 grid, described by a JSON layout (format in
[docs/PLAN.md](docs/PLAN.md), section 5, and the default in `web/panel/default-layout.json`).
Edit it from a browser on the same Wi-Fi: on the device, press Back to open the app drawer, then
**Edit from another device**. Open the address it shows on your computer and enter the code. The editor
shows your pages with the real widgets; drag to move, drag the corner to resize, select a widget to change
its settings, then **Preview on Tablet** or **Save** (Ctrl+S; Ctrl+Z undoes, Delete removes the selected widget). **Add Page** offers a blank page or a ready-made template (Home, My day, Weather, News, Markets, Crypto, World, Bedside, Kitchen, Photo frame, PC, Gaming setup, Spotify), which you then edit like any page. Editing turns itself off after 15 idle minutes;
a paired browser stays paired for 30 days. Five wrong codes lock pairing until you reopen the screen.

Plain HTTP is used on the local network, so only edit on a network you trust.

For scripted setups, a layout file can also be pushed to a debug build:

```powershell
.\device\push-layout.ps1 path\to\layout.json
```

Built-in widgets: `clock`, `battery`, `weather` (Open-Meteo, set `latitude`/`longitude`),
`web-page` (a web page in a frame, with zoom, dark and locked options).

`calendar` shows your week from up to four calendar links (Google, iCloud, Outlook) in four styles. Where to find a link:

- Google: Settings, the calendar, "Secret address in iCal format".
- iCloud: share the calendar as "Public Calendar" (on a shared calendar, its owner may have to turn it on).
- Outlook: Settings, Calendar, Shared calendars, Publish a calendar ("Can view titles and locations"), the ICS link.

The links are private: anyone holding one can read that calendar. They stay on the tablet, and a paired editor can
see them too (it edits them). A new event can take hours to appear: the provider's feed lags behind its own app.

`news` shows the latest articles from your RSS feeds in eight styles: List, Cards, Hero, Ticker, Mosaic, Headlines,
Photo and By source. Add feeds by pasting a link, or with **Import OPML**: Feedly exports one at
feedly.com/i/opml (from the web app). `docs/feeds/suggested.opml` holds 25 suggested feeds in 5 folders; import it
the same way. Feeds are fetched over https (an `http://` link is upgraded). Tap an article to read it: the full
article when the feed carries it, otherwise the summary and **Read on the site**, which opens the browser. Three
honest notes: some sites refuse automated readers (403) and show as failing; a feed served only over http shows as
failing too; paywalled sites show only the start of their articles.

## The look

Every widget sits on a pane of clear glass over a wallpaper; the light bends at the rim of each pane. In the
editor, under **Tablet**:

- **Wallpaper**: four generated wallpapers (Strands, Chrome, Bloom and Frames); **Shuffle** draws a new variant of
  the current one. **Upload Image** sends your own picture: the editor scales it to cover the tablet's
  screen and sends it as a JPEG (at most 3 MiB; a busy photo is encoded again at a lower quality first).
  The tablet shows it at once as a preview (**Discard** drops it), and it stays after a Save. **Remove Image**
  goes back to the last generated wallpaper, also at once.
- **Reduce Transparency** (in Wallpaper): solid panes over a dimmed wallpaper, no glass. The panel also
  falls back to it by itself when the device has no working WebGL.
- **Glass**: presets **Clear**, **Frosted** and **Subtle**, and eight sliders (Refraction, Edge width,
  Color fringe, Edge highlight, Blur, Saturation, Dim behind text, Shadow). The stage shows each change
  live; Save sends it to the tablet. Over a bright photo the panel raises the dim under each pane by
  itself so white text stays readable.

The glass is drawn once per change (page, wallpaper, settings), never on a timer, so it costs nothing
while the panel sits still. Needs a WebView based on Chromium 88 or newer.

## Connected mode (Windows PC)

An optional agent, `zob-agent.exe`, runs in the Windows tray and talks to the panel over HTTPS on your
local network. Everything else keeps working when the PC is off. Widgets: `pc-stats` (CPU, GPU, RAM, with
colour thresholds), `claude-code` (usage and sessions waiting for you), `pc-media` (what the PC plays, with
volume), `macros` (buttons defined on the PC) and `computers` (switch between paired PCs). Install,
pairing, macros and the API are in [docs/agent.md](docs/agent.md).

Pair from the panel's Settings, **Computers**, with the code shown by the agent's tray menu, **Pair a
device...**.

Optional requirements:

- [claude-hud](https://github.com/jarrodwatts/claude-hud) (MIT, version 0.15.2 or later) as an extra
  source for the usage bars of the Claude Code widget. It is not needed: the agent gets the percentages
  from a tiny hidden Claude Code request, or else counts this PC's tokens. Any status line can write the
  file instead (format in [docs/agent.md](docs/agent.md)).
- [PawnIO](https://pawnio.eu/) for the CPU temperature, installed by you with its official installer; the
  agent must also run as administrator (the installed logon task does).

## Credits

Inspired by [phonebox](https://github.com/ersinkoc/phonebox) by Ersin Koç (MIT license), which turns
an old phone into a desk panel driven by a PC agent. zob-sidepanel takes the widget-panel idea and
makes standalone use the default.

The panel and editor are set in [Inter](https://rsms.me/inter/) by Rasmus Andersson (SIL Open Font
License 1.1, see `web/shared/fonts/OFL.txt`).

## License

[MIT](LICENSE)

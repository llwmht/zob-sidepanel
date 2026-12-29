<p align="center">
  <img src="docs/images/home.jpg" alt="The Home page on a tablet: a day-ring clock, the moon, the battery, the year in dots and today's calendar, on clear glass panes over a red wallpaper" width="100%">
</p>

<h1 align="center">zob-sidepanel</h1>

<p align="center">
  <b>Turn an old Android tablet or phone into an always-on widget panel next to your computer.</b><br>
  Clocks, weather, calendars, markets, news, music and your PC, on panes of liquid glass.
</p>

<p align="center">
  <a href="https://github.com/llwmht/zob-sidepanel/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/llwmht/zob-sidepanel?label=download"></a>
  <img alt="Android 7.0 or newer" src="https://img.shields.io/badge/Android-7.0%2B-3ddc84">
  <img alt="No root needed" src="https://img.shields.io/badge/root-not%20needed-555">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="https://llwmht.github.io/zob-sidepanel/">Every style, live</a> ·
  <a href="#the-editor">Editor</a> ·
  <a href="#install-a-release">Install</a> ·
  <a href="#connected-mode-windows-pc">PC agent</a> ·
  <a href="#contributing">Contributing</a>
</p>

zob-sidepanel replaces the Android home screen with pages of widgets that turn by themselves. It runs on its own
with Wi-Fi and a charger: no account, no cloud, no PC needed. Pair it with the small Windows agent and it also
shows your PC's stats, what it plays, your Claude Code sessions and buttons for your shortcuts.

## Features

- **14 widgets, about 130 styles.** Clock (18 styles, from a flip clock to the moon and a world clock), weather,
  calendar, markets, news, Spotify, battery, web page, a number from any public JSON API, and five PC widgets.
- **Works on its own.** Weather from Open-Meteo, quotes from Yahoo Finance, news from any RSS feed, your iCloud,
  Google or Outlook calendars, any web page that allows framing, Spotify with your own account.
- **Liquid glass.** Each widget sits on a pane of clear glass that bends the light at its rim, over 18
  generated wallpapers (some animated) or your own photo. Frosted and subtle presets, or tune it with sliders.
- **Edit from any browser** on your Wi-Fi: drag, resize, pick a style with a live preview, then preview it on
  the tablet or save. **Add Page** starts from a blank page or one of 13 templates.
- **Read the news** on the tablet: touch an article and it opens in a reader, with the full text when the feed
  carries it.
- **Made to stay on.** Pages slide from one to the next, a night schedule dims to a clock, a burn-in guard moves
  the panel a few pixels, and with root a charge limit keeps the battery healthy.
- **Connected mode.** The Windows agent adds CPU, GPU and RAM gauges, now playing with volume, Claude Code usage
  and sessions, shortcut buttons, and switching between several PCs.
- **Old hardware welcome.** Android 7.0 with a Chromium 88+ WebView is enough. Built and tested on an NVIDIA
  Shield Tablet K1 (2 GB of RAM). **Check every widget style**, in the panel's Settings, draws them all on your device
  and lists what fails or is slow.

## Screenshots

Rendered from the app's page templates with its sample data, at the tablet's 1920 × 1200. See
[every widget style in your browser](https://llwmht.github.io/zob-sidepanel/), drawn live.

<table>
  <tr>
    <td width="50%"><img src="docs/images/my-day.jpg" alt="My day: a large clock, the hourly weather, today's agenda and headlines"><br><b>My day</b>: the time, the hours ahead, your agenda and the headlines.</td>
    <td width="50%"><img src="docs/images/markets.jpg" alt="Markets: a ticker, a spotlight on one index, a 30-day comparison and the day's range"><br><b>Markets</b>: a ticker, a spotlight, 30 days compared, the day's range.</td>
  </tr>
  <tr>
    <td><img src="docs/images/news.jpg" alt="News: a ticker, a hero article and lists of headlines from several feeds"><br><b>News</b>: one widget per topic, eight styles.</td>
    <td><img src="docs/images/weather.jpg" alt="Weather: a seven-day band, a week heatmap and a weather clock"><br><b>Weather</b>: the week, hour by hour, and a weather clock.</td>
  </tr>
  <tr>
    <td><img src="docs/images/bedside.jpg" alt="Bedside: a big flip clock, the moon phase, the coming days and the battery"><br><b>Bedside</b>: readable from across the room.</td>
    <td><img src="docs/images/kitchen.jpg" alt="Kitchen: a focus timer, a countdown, the weather, today's calendar and a news photo"><br><b>Kitchen</b>: a timer, a countdown, the weather and the day.</td>
  </tr>
  <tr>
    <td><img src="docs/images/gaming.jpg" alt="Gaming setup: PC gauges, the cover of what plays, shortcut keys and a PC switcher"><br><b>Gaming setup</b>: your PC at a glance (needs the agent).</td>
    <td><img src="docs/images/spotify.jpg" alt="Spotify: the queue, a spectrum, the playing track in a ring and recently played"><br><b>Spotify</b>: what plays, what comes next, what played.</td>
  </tr>
  <tr>
    <td><img src="docs/images/crypto.jpg" alt="Crypto: a ticker, coin tiles, a bitcoin chart and crypto news"><br><b>Crypto</b>: the main coins and their news.</td>
    <td><img src="docs/images/world.jpg" alt="World: clocks in several cities, a day timeline and world indices"><br><b>World</b>: clocks around the world and market opens.</td>
  </tr>
</table>

## The editor

Open the editor from any browser on the same Wi-Fi. It shows your pages with the real widgets: drag to move, drag
a corner to resize, pick a style from live previews, then **Preview on Tablet** or **Save**.

<p align="center"><img src="docs/images/editor.jpg" alt="The editor: the list of pages on the left, the tablet's page in the middle, the page's settings on the right" width="100%"></p>

**Add Page** offers a blank page or a ready-made template, each shown as a live miniature.

<p align="center"><img src="docs/images/editor-add-page.jpg" alt="The Add Page sheet: Blank page and thirteen page templates with live miniatures" width="100%"></p>

## Install a release

Download `zob-sidepanel-vX.Y.Z.apk` from the [releases](https://github.com/llwmht/zob-sidepanel/releases),
allow installing apps from your browser or file manager, and open it. The first run asks you to make it the
home screen and to pick a starting layout. Android 7.0 or newer.

## Layouts

The panel shows pages of widgets on a 12 x 8 grid, described by a JSON layout (format in
[docs/PLAN.md](docs/PLAN.md), section 5, and the default in `web/panel/default-layout.json`).
Edit it from a browser on the same Wi-Fi: on the device, press Back to open the app drawer, then
**Edit from another device**. Open the address it shows on your computer and enter the code. The editor
shows your pages with the real widgets; drag to move, drag the corner to resize, select a widget to change
its settings, then **Preview on Tablet** or **Save** (Ctrl+S; Ctrl+Z undoes, Ctrl+D duplicates the selected widget, Delete removes it). A widget's panel also moves it to another page, and a page's panel duplicates the page. **Add Page** offers a blank page or a ready-made template (Home, My day, Weather, News, Markets, Crypto, World, Bedside, Kitchen, Photo frame, PC, Gaming setup, Spotify), which you then edit like any page. A page's **Show** setting keeps it out of the rotation outside set hours, or while your PC does not answer; a swipe still reaches it. Editing turns itself off after 15 idle minutes;
a paired browser stays paired for 30 days. Five wrong codes lock pairing until you reopen the screen.

Plain HTTP is used on the local network, so only edit on a network you trust.

For scripted setups, a layout file can also be pushed to a debug build:

```powershell
.\device\push-layout.ps1 path\to\layout.json
```

Built-in widgets: `clock`, `battery`, `weather` (Open-Meteo, pick a city), `web-page` (a web page in a frame,
with zoom, dark and locked options), `markets` (Yahoo Finance quotes: indices, stocks, crypto, currencies) and
`spotify` (Spotify Premium; bring your own Spotify developer client id, set in the editor, then **Connect Spotify**
in the panel's Settings).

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

`json-value` shows one number from a public https address that answers in JSON, as a big figure, with a curve, or on
one line. Give the address and the dotted path to the number: `data.0.value` reads `40` in
`{"data":[{"value":"40"}]}`; an empty path takes the whole answer. Optional: a label, a unit, the decimals, and two
thresholds that turn the number blue (low) or orange (high). It asks at most every 5 minutes, once for all the
widgets on the same address, and the curve holds the last 288 answers since the panel loaded (it starts again with the app
and after a Save or a Preview), read only while the page is on screen. The address is stored in the layout,
which a paired editor can read over plain HTTP: do not put a key or a token in it. Addresses on your own network are
refused. The editor cannot read an API that refuses browsers and says "Check it on the tablet".

## The look

Every widget sits on a pane of clear glass over a wallpaper; the light bends at the rim of each pane. In the
editor, under **Tablet**:

- **Wallpaper**: 18 generated wallpapers, some animated, or a slideshow of them; **Shuffle** draws a new variant
  of the current one. **Upload Image** sends your own picture: the editor scales it to cover the tablet's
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
colour thresholds), `claude-code` (usage, its pace over 5 hours or the week, and sessions waiting for you),
`pc-media` (what the PC plays, with volume), `macros` (buttons defined on the PC) and `computers` (switch
between paired PCs). Install, pairing, macros and the API are in [docs/agent.md](docs/agent.md).

Pair from the panel's Settings, **Computers**, with the code shown by the agent's tray menu, **Pair a
device...**.

Optional requirements:

- [claude-hud](https://github.com/jarrodwatts/claude-hud) (MIT, version 0.15.2 or later) as an extra
  source for the usage bars of the Claude Code widget. It is not needed: the agent gets the percentages
  from a tiny hidden Claude Code request, or else counts this PC's tokens. Any status line can write the
  file instead (format in [docs/agent.md](docs/agent.md)).
- [PawnIO](https://pawnio.eu/) for the CPU temperature, installed by you with its official installer; the
  agent must also run as administrator (the installed logon task does).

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

## Contributing

Widgets are folders of plain JavaScript: copy the starter in [docs/widget-template/](docs/widget-template/), preview it
in your browser without a tablet, and send a pull request. Widgets that need data from any public site can ask the app
to fetch it (`net.fetch`). Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/widgets.md](docs/widgets.md);
Android pull requests are welcome too.

## Credits

Inspired by [phonebox](https://github.com/ersinkoc/phonebox) by Ersin Koç (MIT license), which turns
an old phone into a desk panel driven by a PC agent. zob-sidepanel takes the widget-panel idea and
makes standalone use the default.

The panel and editor are set in [Inter](https://rsms.me/inter/) by Rasmus Andersson (SIL Open Font
License 1.1, see `web/shared/fonts/OFL.txt`).

## License

[MIT](LICENSE)

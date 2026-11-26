# M5 — Spotify and markets: design

Date: 2026-11-26. Milestone M5 of `docs/PLAN.md`; ends with release v1.0.

## Intent

The owner's tablet is a wall panel that runs on its own (no PC needed). M5 adds the two widgets that
make it worth keeping on all day:

- **Spotify**: see what is playing and control it from the panel, on whatever device is playing
  (phone, connected speaker, PC), and move playback to another device, like the Spotify app does.
  The owner has Premium. The PC may be switched off.
- **Markets**: a watchlist of US stocks and ETFs (the owner's main interest), and anything else
  that is easy to add (crypto, indices, European shares): price, daily change, a small chart of the day.

Done when (from the plan): the owner controls Spotify from the tablet with the PC switched off,
and a watchlist with at least one crypto pair and one stock updates on its own. Then release v1.0.

## Goals

- Spotify now-playing widget: cover, title, artist, progress bar (touch to seek), previous,
  play/pause, next, volume of the active device, and a device picker that moves playback.
  With nothing playing: "Nothing playing" and a play button that resumes on the last device.
- One-time Spotify sign-in on the tablet; afterwards it stays signed in (token refreshed by the app).
- Markets widget: a list of symbols set in the editor; for each, price, daily change (absolute and %),
  and a sparkline of the day. Updates itself while visible.
- Both work on Android 7.0 (the owner's Shield K1, WebView/Chrome 101) and newer.

## Non-goals

- Search, playlists, library (likes), queue browsing. Spotify narrowed these in February 2026, and
  a wall panel is for control, not for browsing.
- Playing music on the tablet itself through our app. (If the Spotify Android app is installed on
  the tablet, it shows up as one more device in the picker; nothing special is built for it.)
- Paid or keyed market data. No buy/sell, alerts or portfolio values.
- A Claude Code activity widget. Asked by the owner on 2026-11-26; it needs PC data, so it belongs to
  M6 (PC agent). Decided then: display only (usage, sessions waiting, permission requests pending);
  answering permission requests from the tablet stays out unless the owner revisits it with
  protections (code per approval, full command shown). Add it to the M6 section of `docs/PLAN.md`.

## Anti-goals

- The Spotify token must never be readable by web code (panel, editor, framed pages) or leave the app.
- No generic web proxy: the native side fetches only the market endpoint, only for symbols, never an
  arbitrary URL from the web layer.
- No new background drain: nothing polls while the widget is not on screen, at night (dimmed or off),
  or with the screen off.

## Constraints and facts checked on 2026-11-26

- Spotify Development Mode (since February 2026): the app owner needs Premium; at most 5 users per
  app. The player endpoints needed here remain available: `GET /me/player`,
  `GET /me/player/devices`, `PUT /me/player/play|pause|seek|volume`, `POST /me/player/next|previous`,
  `PUT /me/player` (transfer). `GET /me` no longer returns `product`, so the app cannot check Premium;
  a 403 from a player call is shown as "Spotify Premium is needed to control playback".
- Redirect URIs: loopback must be an explicit IP literal (`http://127.0.0.1:PORT/...`); `localhost`
  is refused. Our redirect: `http://127.0.0.1:8770/spotify/callback`. This was never tried on the
  device; it is the first thing M5 verifies (risk listed in `docs/PLAN.md`).
- Each user brings their own Spotify client id (developer dashboard). It is not secret (PKCE, no
  client secret).
- Yahoo Finance chart endpoint, tested from the PC without a key on 2026-11-26:
  `https://query1.finance.yahoo.com/v8/finance/chart/<SYMBOL>?range=1d&interval=5m` returned price,
  previous close, currency and the intraday series for `AAPL`, `SPY`, `MC.PA` and `BTC-USD`. It sends
  no CORS header, so web code cannot call it; the native side does. It is unofficial and may change
  or rate-limit: keep it behind one small native module so another provider (Twelve Data, Finnhub,
  both need a user key) can replace it without touching the widget.
- Existing architecture to build on: widgets are ES modules `web/widgets/<type>/` with a
  `manifest.json` (settings of type string, number, boolean) and `mount(el, ctx)`; the bridge
  (`docs/bridge.md`) is request/reply with a 5 s timeout, handled synchronously today; the panel
  server (NanoHTTPD on 8770) with `AccessPolicy` (loopback must use Host `127.0.0.1:8770` and cannot
  reach `/api/`); layout `settings` already holds `night` and `burnInGuard`; release builds are not
  debuggable, so layouts are restored with root (`run-as` is gone).

## Approaches considered

- **A. Native side owns accounts and network (chosen by the owner).** Sign-in opens Spotify's page in
  the device browser (Chrome); Spotify redirects to the app's own server on `127.0.0.1`; the app
  keeps the refresh token encrypted in app storage, refreshes it, and makes every Spotify and Yahoo
  call. Widgets ask through the bridge. Token never reaches web code; sign-in happens in a real
  browser, which is what Spotify expects. Costs more Kotlin and tests.
- **B. Everything in the web widget except market fetches.** PKCE in the panel page, token in page
  storage. Less code, but the token lives in the most exposed layer, sign-in inside a WebView is
  increasingly refused, and clearing web data signs the user out. Rejected.
- **C. Through the PC.** Ruled out: Spotify must work with the PC off.

## Design (approach A)

### Spotify sign-in

1. The owner creates an app on Spotify's developer dashboard, registers the redirect URI
   `http://127.0.0.1:8770/spotify/callback`, and pastes the client id into the editor (new
   "Spotify" section under the night settings; stored as `settings.spotify.clientId` in the layout;
   the section shows the redirect URI to register and a link to the dashboard).
2. On the tablet: Settings → "Connect Spotify" (new button; disabled with an explanation while no
   client id is set). The app creates a PKCE verifier and a random `state`, then opens Spotify's
   authorize URL in the default browser (plain `ACTION_VIEW`; no new dependency). Scopes:
   `user-read-playback-state user-modify-playback-state`.
3. Spotify redirects Chrome to `/spotify/callback?code=…&state=…`. The panel server accepts this one
   path from loopback (it is not under `/api/`), checks `state` (single use, expires after 10
   minutes), exchanges the code for tokens over HTTPS, stores them, answers a short "Spotify is
   connected, you can go back" page, and brings the panel to the front.
4. Settings shows "Connected" (and a "Disconnect" button that deletes the tokens) or the last error.

Tokens: refresh token encrypted with an AES-GCM key from the Android Keystore (API 23+, so fine on
minSdk 24), kept in app-private SharedPreferences; the access token only in memory; refreshed on
expiry or on a 401, once per call. A refresh that fails with `invalid_grant` disconnects and the
widget says "Sign in again on the device (Settings)".

### Spotify control

Bridge methods (all asynchronous, see "Bridge"): `spotify.state` → `{connected, playing,
track: {title, artists, album, imageUrl, durationMs} | null, progressMs, device: {id, name, type,
volumePercent, supportsVolume} | null, error?}`; `spotify.devices` → list; `spotify.play`,
`spotify.pause`, `spotify.next`, `spotify.previous`, `spotify.seek {positionMs}`,
`spotify.volume {percent}`, `spotify.transfer {deviceId, play}`. Errors come back as short messages
the widget shows as they are (no premium, no active device, rate limited, offline).

Widget behaviour: polls `spotify.state` every 5 s while on screen and not at night; between polls,
the progress bar advances locally; a control refreshes the state right after it acts. Cover images
load directly from Spotify's image CDN (public URLs, no token). "Nothing playing" offers play, which
resumes on the last known device (`transfer` with `play: true`) and otherwise opens the picker.
Layout from the owner-approved sketch: cover left, title/artist/progress right, controls row,
device line at the bottom that opens the device list. It scales with the cell like other widgets
(`fit.js`). In the editor preview (desktop browser, no bridge) it shows a static placeholder.

### Markets

Widget setting `symbols` (string, comma or space separated, e.g. `AAPL, SPY, QQQ, BTC-USD, ^GSPC`).
Bridge method `markets.quotes {symbols}` → per symbol `{symbol, name?, price, previousClose,
change, changePercent, currency, marketState?, series: [numbers], error?}`. The native module checks
each symbol against a strict pattern (letters, digits, `.`, `-`, `^`, `=`; at most 20 characters;
at most 20 symbols per call) before building the Yahoo URL; nothing else from the web layer reaches
the URL. Results are cached per symbol for 60 s so several widgets or reloads do not multiply
requests. The widget refreshes every 60 s while on screen and not at night, and shows each row:
symbol, price with currency, change coloured up/down, sparkline of the day. A symbol that fails shows
its error in its own row; the others still show.

### Bridge

Today handlers are synchronous. Network calls must not run on the main thread, and a Spotify call
can take more than a second. Add asynchronous handlers: the dispatcher runs them on a small
background executor and posts the reply when done; the reply format does not change. The bridge's
5 s timeout stays; native calls use timeouts below it (connect and read 4 s). Document the new
methods in `docs/bridge.md`.

### Panel server and security

- New loopback-only route `/spotify/callback` (GET). From LAN it is refused like any other loopback
  route. It never echoes the code or tokens.
- `state` check prevents another app on the device from injecting a code; a missing or reused
  `state` gets an error page and changes nothing.
- No route exposes tokens; `/api/` from the LAN gets nothing new except the client id inside the
  layout (not secret).

### Device testing and builds

Debug and release builds share the port 8770, so they cannot run side by side. During M5 device
tests the debug build replaces the signed one (layout backed up and restored with root); the signed
v1.0 goes back at the end. Device checks M5 go in `docs/device-checks.md`. The weekend 48-hour run of
v0.1.0 must end before any install on the tablet (Saturday 2026-11-28 around 12:00).

## Left to the builder

- Task order, test split (JVM tests for PKCE, state handling, token store logic with a fake cipher,
  symbol validation, Yahoo JSON parsing from a saved sample, Spotify JSON mapping; Node tests for
  widget formatting), exact file names.
- Exact visual sizing, colours (follow the existing widgets), wording of messages.
- How the async bridge is wired, as long as the wire format and timeout behaviour stay as documented.
- The first task should be a throwaway check of the loopback redirect on the tablet (Chrome 101 →
  `127.0.0.1:8770/spotify/callback`) before building on it.

## Calls made after the builder check (owner may override)

- **Redirect check needs no install.** The running v0.1.0 already listens on `127.0.0.1:8770`; opening
  the authorize URL in Chrome on the tablet and landing on `/spotify/callback?code=…&state=…` (a 404
  page is fine) proves the redirect. It needs the owner's Spotify developer app (redirect URI
  registered, owner's account allowed) and the owner signing in on the tablet. Done whenever the owner
  is at the tablet; it only briefly puts Chrome in front, so it does not spoil the 48-hour run.
  Kotlin work that does not depend on the result (async bridge, markets, token store) starts at once.
- **Fallback if the loopback redirect fails:** a custom-scheme redirect
  (`io.github.llwmht.sidepanel://spotify-callback`) caught by a non-exported-to-others activity with
  an intent filter, same PKCE and `state` checks; the `/spotify/callback` server route is then dropped.
  Spotify stays in v1.0 either way.
- **Market data:** Yahoo only, behind a one-function native interface (`quotes(symbols)`). No second
  provider is built in M5. If Yahoo refuses the tablet or rate-limits in practice, a provider with a
  user-supplied key (Twelve Data, which covers US, ETFs, Europe and crypto) is added then, with a key
  field in the editor; that would lift the "no keyed data" non-goal, which only means "not built now".
  This supersedes the older M5 note in `docs/PLAN.md` (crypto from an exchange, stocks with a key).
- **TLS on Android 7:** the bundled ISRG Root X1 anchor stays; reaching `accounts.spotify.com`,
  `api.spotify.com`, `i.scdn.co` and `query1.finance.yahoo.com` from the device is checked in the
  first device task, and any missing root is bundled the same way.

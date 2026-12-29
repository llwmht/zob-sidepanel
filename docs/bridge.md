# Native bridge

Web code in the panel talks to the Android shell through a message channel injected by
`WebViewCompat.addWebMessageListener` under the name `sidepanelNative`. It is injected only for the
panel's own origin (`http://127.0.0.1:8770`) and answers only the main frame, so pages shown inside a
widget can never reach it. Use it through `web/shared/bridge.js`:

```js
import { bridge } from '../shared/bridge.js';
const info = await bridge.call('info');
```

Outside the app (a desktop browser) every call rejects with `bridge unavailable`.

## Wire format

Request, as a JSON string:

```json
{"id": 1, "method": "setBrightness", "params": {"level": 128}}
```

`params` is optional and defaults to `{}`. Reply:

```json
{"id": 1, "result": null}
{"id": 1, "error": "unknown method: zzz"}
```

A message that is not JSON or has no `id` or `method` gets `{"id": null, "error": "invalid message"}`.
`bridge.js` rejects a call with no reply after 5 seconds (`bridge timeout: <method>`).

Methods marked "background" make network calls: the app answers them from a background thread, so
replies may arrive in a different order than the calls. The `pc.*` methods have their own threads, so a
computer that stops answering does not delay the others. The 5-second timeout still applies; the app's
own network timeouts are shorter. A background call that waited 5 seconds in the app's queue
is dropped with `Too busy`, so an action does not run after the page reported a failure.

## The wallpaper

The panel reads the wallpaper image with a plain `GET /wallpaper` (not a bridge method); 404 means none is set and the panel draws a generated one. Only a paired editor on the LAN may `PUT` a JPEG (at most 3 MiB, answers 204, 415 for other content, 413 for too large) or `DELETE` it; the loopback panel may only `GET`.

The editor scales an upload to the screen from `GET /api/device` (paired editor only): `{"width", "height"}` in CSS px (dp) and `density`, so the real pixels are `width × density` by `height × density`.

The editor's Markets settings search symbols with `POST /api/symbols` (paired editor only), body `{"q": "lvmh"}` (trimmed, 1–40 characters, else 400). The app asks Yahoo's search endpoint (no key; Yahoo sends no CORS headers, so the editor cannot call it itself) and answers up to 8 matches `[{symbol, name, exchange, type}]`, for example `{"symbol": "MC.PA", "name": "LVMH Moët Hennessy …", "exchange": "Paris", "type": "Equity"}`. A network or Yahoo error answers 502 `{"error": "Symbol search unavailable"}`.

## Methods

| method | params | result |
|---|---|---|
| `info` | – | `{appVersion: string, webviewMajor: number, sdk: number}` |
| `battery` | – | `{level: number 0–100, charging: boolean, status: "charging"\|"full"\|"discharging"\|"unknown", plugged: "ac"\|"usb"\|"wireless" or null, temperature: °C with one decimal or null, health: "good"\|"overheat"\|"dead"\|"overvoltage"\|"cold"\|"failure"\|"unknown", history: [{t, level, plugged}]}`; `status` is Android's as is ("not charging" → "discharging"); `history`: `t` in epoch ms, oldest first, the last 24 h, one point per 5 min or sooner when the level or `plugged` changed, recorded while the app runs and kept in `files/battery-history.json` |
| `setBrightness` | `{level: number}` (−1 = system default, 0–255) | null |
| `setKeepAwake` | `{on: boolean}` | null |
| `listApps` | – | `[{label: string, package: string}]`, sorted by label, this app excluded |
| `launchApp` | `{package: string}` | boolean (false when the package has no launch intent) |
| `openUrl` | `{url: string}` (http or https only) | boolean (`true` when the link was handed to the browser; `false` for another scheme or when no app can open it) |
| `openDrawer` | – | null |
| `setNight` | `{enabled: boolean, from: "HH:MM", to: "HH:MM", mode: "dim" or "off"}` | null; the app keeps the schedule and, in "off" mode, turns the screen off and on |
| `nightScreenOff` | – | null; in "off" night mode, during the night and with the owner's permission, turns the screen off |
| `getLayout` | – | string: the unsaved preview from the editor if there is one, else `layout.json` from app storage; null when there is none |
| `spotify.state` (background) | – | `{connected, playing, shuffle, repeat: "off"\|"context"\|"track", track: {id, uri, title, artists, album, imageUrl, durationMs} or null, progressMs, device: {id, name, type, volumePercent, supportsVolume} or null, error?}`; never an error reply: problems come in `error`. Not signed in: `{connected: false, error?}` |
| `spotify.devices` (background) | – | `[{id, name, type, active, volumePercent, supportsVolume}]` |
| `spotify.play`, `spotify.pause`, `spotify.next`, `spotify.previous` (background) | – | null |
| `spotify.seek` (background) | `{positionMs: number}` | null |
| `spotify.volume` (background) | `{percent: number}` (clamped to 0–100) | null |
| `spotify.transfer` (background) | `{deviceId: string, play: boolean}` | null; moves playback to that device |
| `spotify.shuffle` (background) | `{on: boolean}` | null |
| `spotify.repeat` (background) | `{mode: "off"\|"context"\|"track"}` | null |
| `spotify.addToQueue` (background) | `{uri: string}` (`spotify:track:<id>` or `spotify:episode:<id>`) | null; adds that item to the queue on the active device: it plays after the current track and any tracks queued before it, the rest of the queue unchanged |
| `spotify.queue` (background) | – | the next items, at most 10, in order: `[{id, uri, title, artists, album, imageUrl, durationMs}]` (an episode's show stands in for artists and album; `id` and `uri` are null for local files). Fails with `reconnect` |
| `spotify.recent` (background) | – | the last tracks played, at most 10, newest first: `[{id, uri, title, artists, album, imageUrl, playedAt}]` (`playedAt`: Spotify's ISO 8601 time; `id` and `uri` are null for local files). Fails with `reconnect` |
| `spotify.liked` (background) | `{id: string}` (track id) | boolean: the track is in the owner's library. Fails with `reconnect` |
| `spotify.like` (background) | `{id: string, on: boolean}` | null; saves the track to the library or removes it. Fails with `reconnect` |
| `markets.quotes` (background) | `{symbols: string[], range?: "1d"\|"5d"\|"1mo"\|"1y"\|"24h"\|"7d"\|"30d"\|"365d"}` (at most 20 symbols; letters, digits, `. - ^ =`, up to 20 characters each) | one row per symbol, in order: `{symbol, name?, price, previousClose, change, changePercent, currency, series: number[], times: number[]}`, or `{symbol, error}` for a symbol that failed. `previousClose`, `change` and `changePercent` are null when unknown. Data from Yahoo's chart endpoint (no key), cached per symbol and range (one minute for 1d). For other ranges, previousClose/change/changePercent cover the whole range; series has at most 300 points. `times` gives each series point's unix seconds (empty if Yahoo sends none). The rolling windows `24h`, `7d`, `30d` and `365d` (the Compare style) keep only the points of the last 24 hours, 7, 30 or 365 days, from Yahoo's 5d/15m, 1mo/60m, 3mo/1d and 1y/1d charts, cached like 1d, 5d, 1mo and 1y; their previousClose is the first point in the window (null, with change and changePercent, when there is none). A market closed in the window simply has no points there |
| `pc.list` (background) | – | `[{id, name, online, selected, version?, cpu?, ram?, playing?, seenAt?, error?}]`, the paired computers; `online` is the latest answer from that computer; `version` (of its agent), `cpu` and `ram` (rounded %) and `playing` (`{title, artist}`) come from it while online; `seenAt` (epoch ms) is its last answer since the app started; `error` is why it is offline when that was not a network failure; a computer not asked for 30 seconds is probed in the background (`GET /state`), the call itself makes no network request |
| `pc.select` (background) | `{id: string}` | null; the computer `pc.state`, `pc.action` and `pc.cover` talk to (an unknown id is ignored) |
| `pc.state` (background) | `{claude?: boolean}` | the selected computer's snapshot (spec "Agent API": `{agent, stats, media, claude, macros, mic}`) plus `online: true` and `name`; otherwise `{online: false, error}`. Never an error reply. Cached one second per computer; one request at a time per computer, and a call made while one is in flight gets the last answer at once (`{online: false, error: "Connecting to <name>"}` before the first); a computer that failed is asked again at most every 5 seconds. `claude: true` (the Claude Code widget) makes every `/state` request for the next 10 seconds carry `?claude=1`, which tells the agent to read usage |
| `pc.action` (background) | `{type: "macro", id}`, `{type: "media", action: "play"\|"pause"\|"next"\|"previous"}` or `{type: "volume", percent}` | `{ok: true}` or `{ok: false, error}`. Only `type`, `id`, `action` (strings) and `percent` (number) are sent on |
| `pc.cover` (background) | `{v: string}` (`media.coverVersion`, lowercase hex, at most 64 characters) | the cover as a `data:image/...;base64,` URL, or null when the computer has none for that version; an error reply when it is offline (`<name> is offline`), has revoked this tablet or changed certificate (`Pair again (Settings)`), answers oddly (`Unexpected answer from the computer`), or `v` is not a valid version (`Bad cover version`) |
| `web.framing` (background) | `{url: string, fresh?: boolean}` | `{framing: "allowed"\|"refused"\|"unknown"}`: whether the https page may be framed in the panel (`X-Frame-Options`, or `frame-ancestors` in `Content-Security-Policy` when present); one cookie-less `GET`, headers only, up to 3 redirects, 4 s in all, else `unknown`; `allowed` and `refused` are cached 10 minutes, `fresh` skips the cache; an error reply (`Only https pages can be shown`) for any other URL |
| `calendar.events` (background) | `{feeds: string[], from: number, to: number}` (at most 4 https or webcal links; `from`/`to` epoch ms, a window of at most 31 days) | one row per feed, in order: `{events: [{start, end, allDay, title, location?}], fetchedAt, skipped}`, `{loading: true}`, or `{error, fetchedAt?, events?, skipped?}` (a link with another scheme gets the row `{error: "Only https or webcal links"}`, not an error reply; a feed over 8 MB gets `{error: "Too large"}`); answers at once from the cache; a link missing or older than 15 min is fetched in the background (one at a time per link, a failure retried after 2 min); `skipped`: events of that feed that may be missing (a repeat rule or time zone the app cannot read); an error reply for more than 4 feeds (`At most 4 calendars`) or a bad window (`Bad window`) |
| `news.items` (background) | `{feeds: string[]}` (at most 40 http, https or feed links; all fetched over https, `http://` and `feed://` upgraded) | one row per feed, in order: `{title, items: [{id, title, link, published?, summary, image?, hasContent}], fetchedAt}`, `{loading: true}`, or `{error, title?, items?, fetchedAt?}` (a link with another scheme gets the row `{error: "Only http or https feeds"}`; a site that refuses the app gets `Refuses automated readers (403)`, a feed over 4 MB `Too large`, a feed redirecting to http `http-only feed (not supported)`); answers at once from the cache; a feed missing or older than 15 min is fetched in the background (one at a time per link, a failure retried after 5 min); `hasContent`: the feed carries the full article (bodies over 200 KB, or beyond 10 million characters in all, are dropped, oldest feeds first); a `published` in the future is the fetch time; an error reply for more than 40 feeds (`At most 40 feeds`) |
| `news.article` (background) | `{feed: string, id: string, link?: string}` (a feed link, and an item's `id` and `link` from `news.items`; the item is matched by id, else by link) | `{title, link, published?, source, html, image?}`; `html` is sanitized (no script, style, event handlers or unsafe links); an item without a full body gets its summary as one paragraph; an error reply `Article no longer available` when the feed or item is not in the cache |
| `net.fetch` (background) | `{url: string}` (https) | `{status, contentType, text}` for any final HTTP status (a widget handles its own 404). For widgets that need a site the browser cannot read (CORS): GET only, https only (redirects too, at most 3), every address of every host must be public (no loopback, private, link-local, CGNAT or unique-local), at most 2 MiB, one deadline of 4.5 s for the whole call (redirects and a slow body included), no cookies or cache, User-Agent `zob-sidepanel (widget)`. Hosts in ASCII (an international name in punycode); spaces and the characters ``"<>^`{|}`` are escaped, as browsers do. Error replies: `Only https`, `Bad address` (https, but not a valid address), `Private address`, `Too large`, `Too slow`, `Too many redirects`, `Offline`. Logs name the host only |

Spotify methods need the owner signed in (Settings → Connect Spotify) and Spotify Premium. Their error
messages are meant to be shown as they are: `Spotify Premium is needed to control playback`,
`No active device. Pick one from the list.`, `Spotify is busy, try again in a moment`, `Offline`,
`Sign in again on the device (Settings)`, `Spotify error <status>`. The access token never crosses the bridge.
`spotify.queue`, `spotify.recent`, `spotify.liked` and `spotify.like` need scopes added in M12: they fail with
`reconnect` when the sign-in did not grant them (signed in before M12) or Spotify answers 401/403; Settings then
shows "Reconnect Spotify to enable Recent and Like".
Spotify's reference lists extra scopes on the library endpoints (`user-follow-*`, `playlist-*`) for artists, users
and playlists; tracks need only `user-library-read` and `user-library-modify` (to be confirmed on the device).

Computer methods need a computer paired in Settings → Computers. Their error messages are meant to be shown
as they are: `Pair a computer in Settings`, `<name> is offline`, `Pair again (Settings)` (the computer
revoked this tablet or its certificate changed), `Unexpected answer from the computer`, and the agent's own
`pc.action` errors. The device token and the certificate fingerprint never cross the bridge.

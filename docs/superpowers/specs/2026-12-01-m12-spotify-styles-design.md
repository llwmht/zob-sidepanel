# M12 — Spotify styles and more Spotify data

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/spotify.html` (not in git). The owner kept all 15 styles: Now, Cover, Ambient,
Vinyl, Queue, Controls, Mini, Bars, Recent, Ring, Cassette, Poster, Mosaic, Devices and Up next, each shown at 4×4,
8×4, 3×4, 6×2, 3×2 and 9×2. `?still` stops the animations; its tracks and covers are made up.

## Intent

Spotify is the fifth widget to get styles, after Markets, PC stats, Weather and Clock. The owner picks a style per
instance in the editor (the M8 picker), and every style adapts to any cell size or shape. The widget also gains the
queue, recently played tracks, shuffle and repeat, liking the current track, and colours taken from the cover.

**Goals**
- Spotify gets a `style` setting with live thumbnails (default `now`), drawn by 15 pure style functions as in the
  other styled widgets.
- The app (`SpotifyPlayer`) adds what the styles need: shuffle and repeat state and toggles, the queue, recently
  played tracks, playing a given track, and whether the current track is liked, with a like/unlike call.
- Every control the prototype draws works: play/pause, previous, next, seek (where a progress bar is drawn and is at
  least 3vmin tall to touch), shuffle, repeat, like, volume (Controls), device switch (Devices; Now's device line is a label),
  tapping a Recent track to play it.

**Non-goals**
- Lyrics, audio analysis (deprecated for new Spotify apps; Bars stays decorative), search, playlists.
- Any change to other widgets.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8 (`textW` fit, as in M9).
- More polling than today: state every 5 s while shown (as today); the queue only for Queue, Mosaic and Up next, and
  recent tracks only for Recent and Mosaic, each at most every 30 s and when the track changes.
- A broken widget for an owner who has not reconnected Spotify after the scope change.

## App and bridge (Kotlin)

- **Scopes:** `SpotifyAuth.SCOPES` gains `user-read-currently-playing user-read-recently-played user-library-read
  user-library-modify`. Tokens granted before keep working for everything else; calls that need a new scope return
  `{error: "reconnect"}` (Spotify answers 401/403 with an insufficient-scope message), and the widget shows "Reconnect
  Spotify in Settings to see this" in the styles that need it. Settings' Spotify section shows the same hint when the
  stored token lacks a scope.
- **`spotify.state`** gains `shuffle` (boolean), `repeat` (`"off"|"context"|"track"`), and `track.id`, `track.uri`.
- **New bridge methods** (documented in `docs/bridge.md`, background like the others):
  - `spotify.shuffle {on}` and `spotify.repeat {mode}` → null.
  - `spotify.queue` → `[{title, artists, album, imageUrl, durationMs, uri}]`, at most 10 (GET `/me/player/queue`).
  - `spotify.recent` → `[{title, artists, album, imageUrl, uri, playedAt}]`, at most 10 (GET `/me/player/recently-played`).
  - `spotify.playUri {uri}` → null (PUT `/me/player/play` with `uris`).
  - `spotify.liked {id}` → boolean, and `spotify.like {id, on}` → null (the library endpoints; the builder checks
    Spotify's current Web API reference for the exact paths, since they changed in 2025).
- **Sample bridge** (editor): returns made-up data for every new method, matching the prototype (six tracks, the
  cover colours as data URLs or gradients, devices Desk speakers / BLADE-GODHEIM / SHIELD Tablet / Living room TV).

## Calls made after the builder check

- **Knowing the scopes:** the app stores the `scope` string Spotify returns with each token (sign-in and refresh). A
  stored token without it (signed in before M12) counts as having only the old two scopes. Settings shows "Reconnect
  Spotify to enable Recent and Like" when a needed scope is missing.
- **Errors:** only the new calls (`queue`, `recent`, `playUri`, `liked`, `like`) can need a reconnect. When their
  scope is missing (from the stored string) or Spotify answers 401/403 to them, the bridge call fails with the error
  message `reconnect` (a rejected call, not a value). Existing calls keep today's messages, including 403 → Premium.
- **Liked:** asked once per track change; a tap toggles it at once on screen and sends `like`; taps are ignored while
  one is in flight.
- **Queue states:** `null` while loading (the styles show the current track only), `[]` → "Queue is empty",
  `reconnect` → the hint. Recent likewise.
- **Volume:** the slider shows only when `device.supportsVolume`; it sends at most every 300 ms while dragging and once
  on release.
- **Cover colours:** read in the WebView (Spotify's image CDN sends CORS headers); grey fallback otherwise.
- **Sample data:** generated SVG data-URL covers and made-up names, as in the prototype, which is the layout reference.

## Cover colours

The widget draws the cover into a small canvas (`crossOrigin = "anonymous"`) and picks three colours (the most
common vivid hue, a darker one, a light accent) for Ambient, Bars, Cassette's label, Poster's band and the artist
line. If the image cannot be read (no CORS, offline), the colours fall back to a neutral grey gradient. Computed once
per cover URL and cached.

## The 15 styles

Layouts follow the prototype. Accent green `#1ed760` (Spotify's) for active states (shuffle, repeat, liked, active
device, progress in Mini and Ring).

| Style | Layout |
|---|---|
| **Now** (default) | Cover, title and artist (album when wide), progress with times, controls (shuffle/repeat when ≥ 6 wide), device line when tall. Strip: one row. |
| **Cover** | The cover fills the cell, a dark fade at the bottom, titles and a thin progress over it; controls and like when ≥ 3×3. |
| **Ambient** | The cell tinted by the cover colours; small cover, large titles, progress, controls. |
| **Vinyl** | A record turning while playing (CSS; still under reduced motion), the cover as its label; titles, progress, controls beside or under it. |
| **Queue** | Now playing with progress, then "Next up" rows (cover, title, artist, duration) as many as fit; strip: Now/Next/Then. Rows are not tappable (Spotify cannot jump into the queue without dropping it). |
| **Controls** | Big buttons (shuffle, previous, play/pause, next, repeat), like and device when roomy, volume slider when tall. |
| **Mini** | One line: cover, title, artist, play/pause (previous/next when wide), a thin green progress. |
| **Bars** | Equaliser bars in the cover colours dancing while playing (decorative, still under reduced motion), the played part brighter, titles and times. |
| **Recent** | Recently played rows with "N min ago"; strip: covers side by side. Tap to play. |
| **Ring** | A round cover in a green progress ring, play/pause in the middle; titles and times beside or under. |
| **Cassette** | A tape with the title on a cover-coloured label; the left reel empties and the right one fills with progress; reels turn while playing. |
| **Poster** | The title huge, word per line when tall, the artist in the cover's light colour, a cover-coloured band on the edge, the elapsed time. |
| **Mosaic** | The current cover large, the queue and recent covers as a grid beside it; title and play/pause under it when tall. |
| **Devices** | The track with play/pause, then "Play on": devices with the active one in green and its volume; tap to transfer. Strip: device chips. |
| **Up next** | The current track large with progress (controls when wide), and a card "Up next · in m:ss" for the next queued track. |

Rules for every style:
- **States:** not signed in ("Connect Spotify in Settings"), nothing playing ("Nothing playing" with the last device),
  errors as today (the `error` line), "Spotify shows on the tablet" in a desktop browser without a bridge.
- **Missing data:** no queue → Queue, Mosaic and Up next show the current track only and "Queue is empty"; no recent
  (or reconnect needed) → Recent shows the hint; no cover → a neutral square with a music note drawn in SVG.
- **Text:** ≥ 2vmin, weights 300–600; titles and artists escaped; the made-up prototype names are not shipped.
- **Touch:** every control target is at least 4.4vmin; a tap on a control does not also start a seek.
- **Animations** (Vinyl, Cassette reels, Bars) run only while playing, the page is active and motion is allowed.

## Editor

`style` is a `choice` with `preview: true`, default `now`. Options in order: `now` Now, `cover` Cover, `ambient`
Ambient, `vinyl` Vinyl, `queue` Queue, `controls` Controls, `mini` Mini, `bars` Bars, `recent` Recent, `ring` Ring,
`cassette` Cassette, `poster` Poster, `mosaic` Mosaic, `devices` Devices, `upNext` Up next. Thumbnails use the sample
bridge (no Spotify calls) and do not animate. Description: "Now playing on Spotify, in 15 styles, with controls".

## Code shape

- Kotlin: `SpotifyPlayer` (new calls, state fields), `SpotifyAuth.SCOPES`, `App.kt` bridge table, Settings hint;
  JVM tests like the existing `SpotifyPlayer` ones (fake HTTP): state mapping with shuffle/repeat/ids, queue and recent
  mapping and caps, insufficient-scope → `reconnect`, like/liked paths.
- Web: `web/widgets/spotify/styles.js` (`STYLES`, `STYLE_NAMES`, pure `(state, box, view) → {html, charts}` with
  `view = {queue, recent, devices, liked, colours, reduceMotion, idPrefix, error}`), `web/widgets/spotify/colours.js`
  (`pickColours(imageData) → [c0, c1, c2]`, pure, tested on synthetic pixels), `widget.js` (polling per the
  anti-goals, taps on `[data-sp]` actions, progress ticking locally between polls as today, cleanup).
- Tests in node: every style at every size clean (no NaN/undefined), escaping, missing queue/recent/cover/device,
  `pickColours`, manifest order.
- `docs/device-checks.md` M12: each style at 4×4/9×2/3×2 with real music; every control; reconnect flow for the new
  scopes; cover colours on several albums; animations stop when paused or the page is hidden; the 15-thumbnail picker.

## Left to the builder

- Exact vmin sizes as long as the prototype's look holds; the colour-picking heuristic; the music-note placeholder.

## Risks

- **Spotify API changes:** library endpoints moved in 2025; the builder confirms current paths. Spotify development
  mode limits apps to allow-listed users, which already holds for the owner.
- **Cover CORS:** if Spotify's image CDN stops sending CORS headers, colours fall back to grey; the device check covers
  it.
- **Reconnecting:** the owner must sign in to Spotify again once for Recent and Like; until then those show the hint.

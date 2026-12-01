# M12 Spotify Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Spotify widget gets 15 selectable styles, fed by new Spotify data (shuffle/repeat, queue, recent,
liked) from the app and colours taken from the cover.

**Architecture:** Kotlin `SpotifyPlayer`/`SpotifyAuth` gain calls, state fields and scope tracking, exposed through
the bridge table in `App.kt`; the web side adds pure `colours.js` and `styles.js` (pattern of `web/widgets/weather/`
and `web/widgets/clock/`), and `widget.js` polls, renders and handles taps.

**Tech Stack:** Kotlin (JVM unit tests with fakes, as `SpotifyPlayerTest`), vanilla ES modules with `node --test`, no
new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-m12-spotify-styles-design.md` (read "Calls made after the builder
check").

**Visual reference:** `C:\Projects\zob-sidepanel\protos\liquid-glass\spotify.html` (outside git, approved): styles Now
… Up next, helpers `coverArt`, `controls`, `progress`, `titles`, the icons. `?still` stops animations. Read the source.

## Global Constraints

- English everywhere. Commits in the owner's name, no Co-Authored-By, no AI signature. Keep line endings.
- No new npm, Gradle or NuGet dependency.
- **Text:** ≥ 2vmin, weights 300–600, nothing clips/overlaps 2×1–12×8 (`textW` from `web/widgets/draw.js`).
- **Escaping:** track titles, artists, albums, device names via `esc`.
- **Style setting:** `style` choice, `preview: true`, default `now`; options in order `now` Now, `cover` Cover,
  `ambient` Ambient, `vinyl` Vinyl, `queue` Queue, `controls` Controls, `mini` Mini, `bars` Bars, `recent` Recent,
  `ring` Ring, `cassette` Cassette, `poster` Poster, `mosaic` Mosaic, `devices` Devices, `upNext` Up next.
  Description: "Now playing on Spotify, in 15 styles, with controls".
- **Accent:** `#1ed760` for active states.
- **Polling:** state every 5 s while active (as today); queue (Queue, Mosaic, Up next) and recent (Recent, Mosaic) at
  most every 30 s and on track change; liked once per track change; none in editor thumbnails (sample bridge).
- **Touch targets** ≥ 4.4vmin; animations only while playing, active, and motion allowed.
- **Reconnect:** new calls fail with error message `reconnect` when their scope is missing; styles needing them show
  "Reconnect Spotify in Settings to see this".

## Review Focus

1. **Old token without stored scope** → new calls fail `reconnect`, old calls unchanged (403 still "Premium"). Pinned in
   Task 1.
2. **Nothing playing / no device / not signed in** in every style: no NaN, sensible text. Pinned in Tasks 3–4.
3. **Long titles and artists, non-Latin text** (e.g. Japanese): ellipsis, no overflow. Pinned in Tasks 3–4.
4. **Tainted cover image** → grey fallback, no exception. Pinned in Task 2 and Task 5.
5. **Tap on a control inside a progress bar area** does not seek. Pinned in Task 5.

---

### Task 1: App — scopes, state fields and new bridge calls

**Files:** Modify `app/src/main/kotlin/io/github/llwmht/sidepanel/{SpotifyAuth,SpotifyPlayer,App,SettingsActivity}.kt`,
`docs/bridge.md`; Test `app/src/test/kotlin/io/github/llwmht/sidepanel/{SpotifyAuthTest,SpotifyPlayerTest}.kt`.

**Produces:**
- `SpotifyAuth.SCOPES` = `"user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played user-library-read user-library-modify"`;
  the granted `scope` string from every token response stored (encrypted store like the refresh token, key
  `spotify_scope`); `fun hasScope(s: String): Boolean` (no stored scope → only the two old scopes).
- `spotify.state` adds `shuffle`, `repeat` (`off|context|track`), `track.id`, `track.uri`.
- Bridge: `spotify.shuffle {on}`, `spotify.repeat {mode}`, `spotify.queue` (≤10 `{title, artists, album, imageUrl,
  durationMs, uri}`), `spotify.recent` (≤10 `{title, artists, album, imageUrl, uri, playedAt}`), `spotify.playUri
  {uri}`, `spotify.liked {id}` → boolean, `spotify.like {id, on}`. The new read/library calls throw an exception whose
  message is `reconnect` when `hasScope` is false or Spotify answers 401/403 to them.
- Settings: "Reconnect Spotify to enable Recent and Like" under the Spotify section when a new scope is missing.

- [ ] **Step 1: Failing JVM tests** (extend the existing fakes): state maps `shuffle_state`, `repeat_state`, `id`, `uri`;
  queue mapping caps at 10 and keeps order; recent maps `played_at` and caps; `playUri` sends `{"uris":[uri]}`;
  `liked`/`like` hit Spotify's current library endpoints (check the Web API reference and write the paths you find into
  the test); missing stored scope → `queue()` throws `reconnect` and `play()` still works; a 403 on `play()` is still the
  Premium message; token response with `scope` is stored and read back.
- [ ] **Step 2:** `./gradlew.bat testDebugUnitTest` (or the module's unit test task used by CI) → FAIL.
- [ ] **Step 3:** Implement; wire the bridge methods in `App.kt` (background like the others); document them in
  `docs/bridge.md` (same table style).
- [ ] **Step 4:** unit tests PASS; `./gradlew.bat assembleDebug` builds.
- [ ] **Step 5: Commit** `feat(spotify): shuffle, repeat, queue, recent and liked from the app, scope tracking`.

### Task 2: Web — cover colours and sample bridge

**Files:** Create `web/widgets/spotify/colours.js`; modify `web/editor/sample-bridge.js`; Test
`tests/web/spotify-colours.test.js`, extend `tests/web/sample-bridge.test.js`.

**Produces:** `pickColours(rgba: Uint8ClampedArray) → [c0, c1, c2]` hex strings (vivid main, darker second, light
accent), `GREY = ['#3a3a3c', '#1c1c1e', '#d1d1d6']` for empty/greyscale input; `coverColours(url) → Promise<[...]>`
(canvas 24×24, `crossOrigin='anonymous'`, cached per URL, resolves `GREY` on any error). Sample bridge: every new
method answers with made-up data matching the prototype (six tracks with generated SVG data-URL covers, the four
devices, shuffle on, repeat `context`).

- [ ] **Step 1: Failing tests:** pure red pixels → c0 reddish (`/^#(e|f)/i` on red channel); all grey → `GREY`; empty
  array → `GREY`; sample bridge `spotify.queue` returns ≥ 5 items with `uri`, `spotify.recent` has `playedAt`,
  `spotify.state` has `shuffle` and `repeat`.
- [ ] **Step 2:** FAIL. **Step 3:** implement (`coverColours` is not unit-tested: it needs a DOM). **Step 4:** PASS + full
  `node --test tests/web/*.test.js`. **Step 5: Commit** `feat(spotify): cover colours and sample data for the styles`.

### Task 3: Styles Now, Cover, Ambient, Vinyl, Queue, Controls, Mini, Bars and Recent

**Files:** Create `web/widgets/spotify/styles.js`; Test `tests/web/spotify-styles.test.js`.

**Produces:** `STYLES[name](state, {w,h,u}, view) → {html, charts}`; `STYLE_NAMES = Object.keys(STYLES)` (manifest
order); `view = {queue: array|null|'reconnect', recent: array|null|'reconnect', devices: array, liked: boolean|null,
colours: [c0,c1,c2], reduceMotion, idPrefix, error}`. Controls carry `data-sp="play|pause|next|previous|shuffle|repeat|
like|seek|volume|device:<id>|recent:<uri>"`; progress bars that can seek carry `data-sp="seek"` and are ≥ 3vmin tall.

- [ ] **Step 1: Failing tests:** every style of this task at sizes `[[2,1],[5,1],[2,2],[3,2],[6,2],[9,2],[2,3],[4,3],[12,3],
  [3,4],[4,4],[8,4],[4,5],[3,6],[5,7],[2,8],[12,8]]` with (a) a playing sample, (b) nothing playing (`track: null`), (c)
  queue/recent `null`, `[]` and `'reconnect'`, (d) a 120-character Japanese title — no `NaN|undefined|null` in HTML or
  charts; titles escaped (`<b>x`); Recent shows "Reconnect Spotify in Settings to see this" for `'reconnect'`; Queue shows
  "Queue is empty" for `[]`.
- [ ] **Step 2:** FAIL. **Step 3:** port the 9 styles (Now, Cover, Ambient, Vinyl, Queue, Controls, Mini, Bars, Recent)
  from the prototype onto `state`/`view`; covers are `<img>` with the real `imageUrl` (or the SVG music-note placeholder);
  animations as CSS classes (`sp-spin`, `sp-eq`) only when `state.playing && !view.reduceMotion`. Visual check at the
  sizes above with a throwaway page (sample bridge data), not committed.
- [ ] **Step 4:** PASS + full suite. **Step 5: Commit** `feat(spotify): Now, Cover, Ambient, Vinyl, Queue, Controls, Mini, Bars and Recent styles`.

### Task 4: Styles Ring … Up next and the manifest

**Files:** Modify `web/widgets/spotify/styles.js`, `web/widgets/spotify/manifest.json`; Test
`tests/web/spotify-styles.test.js`.

- [ ] **Step 1: Failing tests:** the same size/state matrix for Ring, Cassette, Poster, Mosaic, Devices, Up next;
  `STYLE_NAMES` equals the manifest options in order, default `now`; Devices marks the active device and carries
  `data-sp="device:<id>"` on the others; Up next with an empty queue shows the current track only.
- [ ] **Step 2:** FAIL. **Step 3:** implement; write the manifest per Global Constraints. **Step 4:** PASS + full suite +
  visual check. **Step 5: Commit** `feat(spotify): Ring, Cassette, Poster, Mosaic, Devices and Up next styles`.

### Task 5: Widget, CSS and docs

**Files:** Rewrite `web/widgets/spotify/widget.js` (keep `format.js` helpers still used: `formatMs`, `progressNow`);
modify `web/widgets/widgets.css`, `docs/device-checks.md`; Test `tests/web/spotify.test.js` (existing) stays green.

- [ ] **Step 1:** Widget per Global Constraints and the Weather/Clock widgets' render path (innerHTML from the style,
  charts measured then filled, ResizeObserver once per frame while active, `dead` guard, per-mount `idPrefix`):
  polling rules; local progress ticking between polls (as today) — re-render once a second only for styles that show
  time or progress; delegated `click` on `[data-sp]` → the bridge call, optimistic UI (play/pause, shuffle, repeat,
  like), then a state refresh; `seek` from the tap position on the bar; volume per the spec (300 ms throttle, send on
  release, only when `supportsVolume`); `device:<id>` → `spotify.transfer {deviceId, play: true}`; `recent:<uri>` →
  `spotify.playUri`; `liked` refetched on track change; `coverColours` for the current cover; `ctx.mini` → sample data,
  no polling, no taps, no animation. Errors: `reconnect` → that view field `'reconnect'`; other errors → `view.error`.
- [ ] **Step 2: CSS:** a positioned body (Cover/Ambient full-bleed), `sp-spin`/`sp-eq` keyframes with a
  `prefers-reduced-motion` guard, paused when the widget root has `sp-paused`; drop CSS selectors no longer used
  (`grep -rn "sp-" web/`).
- [ ] **Step 3: Docs:** M12 section in `docs/device-checks.md` (CRLF): each style at 4×4/9×2/3×2 with real music; every
  control; reconnect for the new scopes (Recent and Like before and after); cover colours on several albums; animations
  stop when paused or hidden; the 15-thumbnail picker.
- [ ] **Step 4:** `node --test tests/web/*.test.js` all pass; editor stub shows 15 thumbnails from sample data.
- [ ] **Step 5: Commit** `feat(spotify): widget renders the chosen style with every control`.

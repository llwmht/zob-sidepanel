# M14 — PC Now Playing styles

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/pc-media.html` (not in git). The owner kept all 13 styles: the ten Spotify styles
that only need the current track (Now, Cover, Ambient, Vinyl, Controls, Mini, Bars, Ring, Cassette, Poster) fed by the
PC, plus Volume, Source and Strip. Each page shows 4×4, 8×3, 8×1, 3×4, 6×2, 3×2 and 9×2, with three sources (Spotify
playing, a live radio in Chrome with no duration, VLC paused with no cover).

## Intent

PC Now Playing is the seventh widget to get styles. The owner picks a style per instance in the editor (M8 picker) and
every style adapts to any cell, like Spotify (M12). The widget shows what Windows' media panel shows for the selected
computer, with play/pause, previous, next and volume.

**Goals**
- `style` setting with live thumbnails (default `now`), 13 styles.
- The ten Spotify styles are the same code as the Spotify widget, not a copy: a fix to one fixes both.
- Volume, Source and Strip as in the prototype.

**Non-goals**
- New agent data: shuffle, repeat and seeking are not sent by the agent today and stay out (owner may ask later).
- Choosing which app's session to show: the agent's current session, as today.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8.
- A control that looks tappable and does nothing (shuffle, repeat, seek, a disabled previous/next).
- Any change to how the Spotify widget looks or behaves.

## Data (unchanged)

`pc.state` → `media: {app, title, artist, album, playing, positionMs, durationMs, canPrevious, canNext, volume,
coverVersion}` or no `media`; `pc.cover {v}` → data URL or null; `pc.action` with `{type: "media", action}` and
`{type: "volume", percent}` (docs/bridge.md). `durationMs` is 0 for live streams.

## Approaches

1. **Reuse the Spotify style functions with a few view options (chosen).** The PC widget turns `media` into the
   Spotify state shape (`track` from title/artist/album/cover/duration, `device.name` = the app, `device.volumePercent`
   = volume) and calls `spotify/styles.js`. The styles gain options that default to today's Spotify behaviour. One
   source of truth; the cost is a few optional branches in the Spotify styles.
2. Copy the ten styles into `pc-media/styles.js`. No risk to Spotify, but ~400 duplicated lines that drift.
3. Move the styles into a neutral `player/` module used by both. Cleanest naming, but a large move of M12 code for no
   behaviour gain.

## Changes to the Spotify styles (`web/widgets/spotify/styles.js`)

New optional `view` fields, absent for Spotify so it renders exactly as today:
- `view.accent` (colour, default Spotify green `#1ed760`): every place that uses the green (device line, shuffle and
  repeat on, liked, "Now" heads, Ring, device chips) uses it. PC Now Playing passes blue `#64d2ff`.
- `view.seek === false`: progress lines and Bars' equaliser are drawn without `data-sp="seek"` (not tappable).
- Shuffle and repeat buttons are drawn only when the state has `shuffle`/`repeat` (Spotify always sends them).
- `state.canPrevious === false` / `state.canNext === false`: that button is drawn dimmed and without `data-sp`
  (Spotify never sends these fields).
- No duration (`durationMs` 0 or missing): where times show, "Live" instead of "0:00 / 0:00"; the progress line is
  empty; nothing divides by zero.

## PC styles (new, in `web/widgets/pc-media/styles.js`)

Same signature as the Spotify styles: `STYLES[name](state, box, view) → {html, charts}` on the Spotify-shaped state.

| Style | Layout |
|---|---|
| **Volume** | A 270° volume knob in the accent with the % inside ("Volume" under it when ≥ 16vmin), the title and app beside it (wide) or under it, the controls when there is room. One high: small knob, title, app, controls when 6 wide. Dragging round the knob sets the volume (angle → %, 0 at 135°, 100 at 405°), sent like the Controls slider. |
| **Source** | "Playing on the PC" / "Paused on the PC" in the accent, the app name large (sized to fit the width and the height left), the cover (4 high and up), title, artist · album, the progress with times or "Live" and the volume %, the controls. One high: app, title, controls. |
| **Strip** | One line for bands: cover (4 wide and up), title, app · artist, controls, a volume bar (6 wide and up); the progress as a hairline under it when 2 high. Taller cells centre the line. |

## Widget (`web/widgets/pc-media/widget.js`)

- Renders the chosen style like Spotify's widget does (body, charts measured then drawn, ResizeObserver redraw once
  per frame while active, per-mount `idPrefix`, dead guard, redraw each second while playing for the timed styles).
- 2 s `pc.state` poll while active (`pollWhileActive`), `ctx.mini` → one poll and no taps or animation.
- Cover: `pc.cover` once per `coverVersion`, as today; the colour styles (Ambient, Bars, Cassette, Poster) take their
  colours from it with `coverColours`, grey without a cover.
- Taps (`data-sp`): play, pause, next, previous → `pc.action {type: "media"}`; volume drag → `{type: "volume"}`
  throttled to one call per 200 ms plus one on release, as today; the shown volume follows the finger meanwhile.
  A failed action shows its error for 5 s; the next poll follows at once after any action.
- States as today, through the styles' idle view: not on the tablet ("PC Now Playing shows on the tablet"), no PC /
  offline / pair again (`pcView` message), nothing playing ("Nothing playing on <PC name>").

## Editor

`style` choice with `preview: true`, default `now`; options in order: `now` Now, `cover` Cover, `ambient` Ambient,
`vinyl` Vinyl, `controls` Controls, `mini` Mini, `bars` Bars, `ring` Ring, `cassette` Cassette, `poster` Poster,
`volume` Volume, `source` Source, `strip` Strip. Description: "What your PC is playing, with controls, in 13 styles".
The sample bridge's `pc.cover` returns a generated cover (as the Spotify samples) so thumbnails show art.

## Tests (Node)

- Every PC Now Playing style × sizes 2×1 … 12×8 (the M13 list) × {playing with cover, live without duration, paused
  without cover and without previous/next} — no NaN/undefined/null, title and app escaped.
- Spotify styles with the PC options: no `data-sp="seek"` with `seek: false`; no shuffle/repeat without the fields;
  disabled previous/next carry no `data-sp`; "Live" without a duration; the accent replaces the green.
- Spotify styles without the options render exactly as before (existing Spotify tests unchanged and passing).
- Volume knob angle → percent mapping (ends and middle, clamped).

## Docs

`docs/device-checks.md` M14 (CRLF): each style; play/pause/next from the tablet; volume from Controls and Volume
matches the PC; a live stream shows "Live"; Spotify widget unchanged.

## Calls made after the builder check (owner may override)

- **Adapter:** `connected: true` whenever `pcView` is ok; `track` from `media`; `device: {name: app, type:
  "Computer", volumePercent, supportsVolume}` with `supportsVolume` only when `media.volume` is a number.
- **Idle and errors:** offline / pair again → `connected: false` with `error` = the `pcView` message; nothing playing
  → `connected: true`, no track, `error` "Nothing playing on <PC name>". A new `view.idleControls === false` hides the
  play button the idle view draws (nothing to resume on the PC). Failed actions go in `view.error` (5 s flash), idle
  messages stay in `state.error`.
- **Accent:** `view.accent` replaces the green only where the 13 styles use it (controls, like, device line, Mini,
  Ring); Queue and Devices keep their green. `#64d2ff`, the blue PC stats already uses.
- **Device line:** shows only where Spotify shows it today (Now when wide and 4 high, Controls 4×3 and up), with the
  computer icon. Other styles show no app; Source shows it large.
- **Shuffle, repeat, previous, next:** gated at the top of `controls()` before its width fitting; Mini's own
  previous/next dimmed the same way. Disabled buttons are dimmed and carry no `data-sp`.
- **Live:** "Live" wherever times or elapsed show (progress times, Bars, Ring, Poster).
- **Widget:** a rewrite on the Spotify widget's render path; the tap and volume-drag plumbing is copied from
  `spotify/widget.js` (not extracted, so Spotify's behaviour does not move), plus the knob's angle drag. The old
  `.pm-app` and `.pm .sp-btn:disabled` rules in `widgets.css` go.
- **Manifest:** `pc-media/manifest.json` gains the `style` setting in the same format as Spotify's; the sample
  bridge's `pc.cover` already returns a cover, so only test fixtures add the live and paused cases.

## Left to the builder

- Exact vmin sizes as long as the prototype's look holds; the accent's exact value if PC stats uses another blue.

## Risks

- **Spotify regressions:** the shared code changes; mitigated by defaults equal to today and the existing tests.
- **Knob on touch:** a circular drag is less precise than a slider; the % shown updates under the finger.

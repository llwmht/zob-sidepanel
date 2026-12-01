# M14 PC Now Playing Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 13 selectable PC Now Playing styles: the ten single-track Spotify styles fed by the PC, plus Volume, Source
and Strip.

**Architecture:** the Spotify style functions gain optional `view`/state switches that default to today's Spotify
behaviour; `pc-media` adapts `media` to the Spotify state shape, adds three styles and renders like the Spotify widget.

**Tech Stack:** vanilla ES modules, Node's test runner (`node --test tests/web/`). No agent change.

**Spec:** `docs/superpowers/specs/2026-12-01-m14-pc-media-styles-design.md` (read "Calls made after the builder
check": they bind). **Prototype:** `C:\Projects\zob-sidepanel\protos\liquid-glass\pc-media.html` (outside git; its
`PC` object holds the Volume, Source and Strip drawings and the knob).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- Text ≥ 2vmin, weights 300–600, nothing clips 2×1–12×8 (`textW` from `web/widgets/draw.js`); title, artist, album
  and app escaped.
- Spotify renders exactly as today when the new options are absent: existing Spotify tests pass unchanged.
- Accent for PC Now Playing `#64d2ff`; Spotify keeps `#1ed760`.
- `style` choice, `preview: true`, default `now`; options in order `now` Now, `cover` Cover, `ambient` Ambient, `vinyl`
  Vinyl, `controls` Controls, `mini` Mini, `bars` Bars, `ring` Ring, `cassette` Cassette, `poster` Poster, `volume`
  Volume, `source` Source, `strip` Strip. Description "What your PC is playing, with controls, in 13 styles".
- No tappable-looking control that does nothing: no seek on the PC, no shuffle/repeat, disabled previous/next dimmed
  without `data-sp`, no play button on the PC's idle view.

## Review Focus

- A live stream (`durationMs` 0) in every style: "Live", no "0:00 / 0:00", no "−0:00", no NaN width.
- `media.volume` missing: no slider, no knob drag, no "undefined%" (knob shows "–").
- Track change while a cover loads: an old `pc.cover` answer never replaces the new cover (version check, as today).
- Volume drag while a poll answers: the shown volume stays under the finger until release.
- Thumbnails (`ctx.mini`): one poll, no taps, no timers left running after unmount.

## Tasks

### Task 1: Spotify styles — PC options
Files: `web/widgets/spotify/styles.js`; test `tests/web/spotify-styles.test.js` (add cases, change none).
- `view.accent` (default `#1ed760`) used at the green sites the 13 styles reach: controls (shuffle/repeat on), like,
  device line, Mini, Ring. Queue and Devices untouched.
- `view.seek === false`: `progress()` and Bars' equaliser drawn without `data-sp="seek"` and without `cursor:pointer`.
- `controls()`: shuffle/repeat only when `'shuffle' in s` / `'repeat' in s` (checked before the width fitting);
  `s.canPrevious === false` / `s.canNext === false` → that button dimmed (opacity .3), no `data-sp`, `disabled`.
  Mini's own previous/next the same.
- No duration (`!dur(s.track)`): "Live" instead of times in `progress()`, Bars, Ring and Poster; empty progress line.
- `view.idleControls === false`: `idle()` draws no play button.
- `deviceLine` uses `ic('computer')` when `s.device.type === 'Computer'` (Spotify's computer devices too — acceptable,
  it is the right icon).
- Tests: each option on and off at sizes [[2,1],[4,2],[6,4],[12,8]] for the ten reused styles: the `data-sp="seek"`,
  `data-sp="shuffle"`, `data-sp="previous"` counts; "Live" present and "0:00 / 0:00" absent; `#64d2ff` present and
  `#1ed760` absent with the accent; idle without play button. Existing matrix unchanged.
- Commit `feat(spotify): accent, live, seek and control switches for other players`.

### Task 2: PC styles, adapter and manifest
Files: create `web/widgets/pc-media/format.js`, `web/widgets/pc-media/styles.js`; modify
`web/widgets/pc-media/manifest.json`; test `tests/web/pc-media-styles.test.js`.
- `format.js`: `asSpotify(state, now?) → spotifyState|null` per the spec's adapter call (connected/track/device,
  `canPrevious`, `canNext`, offline → `{connected: false, error}`, nothing playing → `{connected: true, track: null,
  error: "Nothing playing on <name>"}`, `null` state → `null`); `knobPercent(dx, dy) → 0..100` (angle from the knob
  centre, 0 at 135°, 100 at 405°, the 90° gap below snaps to the nearer end); `PC_VIEW = {accent: '#64d2ff', seek:
  false, idleControls: false}`.
- `styles.js`: `STYLES` = the ten Spotify styles by the same keys plus `volume`, `source`, `strip` (prototype `PC`
  drawings, signature `(s, box, view) → {html, charts}`, the knob element `data-sp="knob"`, accent from `view.accent`);
  `STYLE_NAMES` in the manifest order.
- Manifest per Global Constraints; `defaultSize` unchanged.
- Tests: every style × the M13 size list × {playing with cover, live without duration, paused without cover and with
  `canPrevious/canNext` false, nothing playing, offline} × volume {64, missing} — no NaN/undefined/null; escaping of
  title/app; `knobPercent` at 135° → 0, 270° → 50, 405° → 100, 90° → 0 or 100 by nearer end; manifest order and
  description; `asSpotify` mappings incl. live and missing volume.
- Commit `feat(pc-media): Volume, Source and Strip styles, the Spotify styles fed by the PC`.

### Task 3: Widget, CSS, docs
Files: rewrite `web/widgets/pc-media/widget.js`; `web/widgets/widgets.css` (drop `.pm-app`, `.pm .sp-btn:disabled`);
`docs/device-checks.md` M14 section (CRLF); `docs/bridge.md` only if something there no longer holds.
- Render path, polling, cover loading, colours, taps and volume drag per the spec's "Widget" section, copying the
  Spotify widget's plumbing (not importing its internals); the knob drag uses `knobPercent` from the pointer position
  relative to the knob centre, sent like the slider (200 ms throttle, once on release).
- Taps: `play`/`pause`/`next`/`previous` → `pc.action {type: 'media', action}`; ignore any other `data-sp`.
- States: desktop browser → "PC Now Playing shows on the tablet"; others through `asSpotify` and the idle view.
- Export a pure `actionFor(sp) → pc.action params | null` (the tap mapping) and test it in
  `tests/web/pc-media-widget.test.js`, like `clock-widget.test.js` tests the Clock widget's pure exports (no DOM
  stubs in this repo): play/pause/next/previous mapped, `seek`, `shuffle`, `knob`, unknown → null.
  Mini (one poll, no timers after unmount) is checked on the tablet, listed in device-checks.
- Commit `feat(pc-media): widget renders the chosen style`.

# M7 — Liquid Glass look for the panel and the editor: design

Date: 2026-11-30. Validated by the owner through clickable prototypes (`protos/liquid-glass/`, kept out of git)
and screenshots on the Shield tablet.

## Intent

The panel works; it does not look like anything yet. The owner wants it to look like an iPad Home Screen in
Apple's Liquid Glass style: a wallpaper behind, widgets as panes of clear glass that bend the wallpaper at
their edges. The editor on the PC gets the same treatment, and both get a cleanup pass ("unslop"): wording,
icons, small layout faults.

Apple's own rule is that Liquid Glass belongs to the floating functional layer, not to content. Home Screen
widgets in the **Clear** appearance are Apple's exception: the system draws them in Liquid Glass over the
wallpaper (`widgets.md › Appearances`). The tablet is a wall-mounted Home Screen, so that is the model.

Done when: every page of the tablet shows its widgets as clear glass over a wallpaper, with visible
refraction at the edges, at the tablet's normal smoothness; the owner picks a generated wallpaper or uploads
an image, and tunes the glass, from the PC editor; the editor itself follows the same look.

## Goals

- **Glass.** One renderer draws the wallpaper and every widget's glass pane, with refraction growing toward
  the rim, a slight colour fringe at the rim, a thin edge highlight, a soft shadow and a light dim behind the
  text. Mostly transparent (the owner's reference: little blur, light refraction, faint rim).
- **Glass settings are global**, set once in the editor, never per widget: refraction, edge width, colour
  fringe, edge highlight, blur, saturation, dim behind text, shadow. Three presets: Clear (default), Frosted,
  Subtle. Changes show live in the editor's preview.
- **Wallpapers.** Generated on the device in four styles taken from the owner's references, all dark with
  one luminous subject: `strands` (fan of thin cyan-to-blue lines), `chrome` (glossy iridescent tube),
  `bloom` (two red glossy petals), `frames` (lit rounded frames with spectral highlights). A variant
  button changes the seed. Or **the owner's own image**, uploaded from the editor.
- **Reduce Transparency**: a switch that draws solid dark panes instead of glass, for readability. The same
  solid look is the automatic fallback when WebGL is missing or fails.
- **Type**: Inter, bundled (OFL), replacing the system font on the panel and in the editor.
- **Widgets restyled** to one visual language (below), with the content changes the owner approved.
- **Editor redesigned** like a macOS app: floating sidebar, toolbar and inspector in standard (frosted)
  material over a dimmed copy of the wallpaper; the stage shows the real panel with the real glass.
- **Unslop**: wording, icons and the known small faults listed below.

## Non-goals

- Glass that moves (wobble, tilt, drag morphing). The panel is static; nothing animates in the glass.
- Glass per widget, tinted glass, light appearance. The panel stays dark.
- A native Android renderer (AndroidLiquidGlass needs Android 13; the panel is a WebView on Android 7).
- Wallpapers downloaded from the internet. Generated or uploaded only.
- A calendar. The owner may want one later (it would bring back the clock's "next event" line); not in M7.

## Anti-goals

- Text that cannot be read from two metres. Legibility wins over effect: dim + text shadow by default, solid
  panes one switch away.
- The panel stuttering on the Shield. Rendering is once per change, never per frame.
- A build step or a library that needs one.

## Constraints

- ES2019 modules, no build step. The WebView floor rises from Chromium 80 to **88** (`WebViewCheck.MIN_CHROMIUM`)
  so the panel may use flexbox `gap` (84), `inset` (87) and `aspect-ratio` (88). Still forbidden in shipped code:
  `??`, `?.`, top-level await, private fields, `container-type` and container units. The prototypes use some of
  these; ports must not. The Shield runs Chrome 101 as its WebView.
- Shield K1: 1920×1200, Tegra K1 (OpenGL ES 3.2), device pixel ratio 2. WebGL 1 only is assumed.
- The layout document stays under 1 MiB (`LayoutStore.MAX_BYTES`); an uploaded image must not go into it.
- Everything in English. Apple terms are translated to plain web terms in code.

## Approaches considered

1. **Own WebGL renderer over the known wallpaper — chosen.** The wallpaper is a static image the panel
   draws itself, so the glass never needs to photograph the page: one WebGL canvas behind the widgets draws
   the wallpaper and all panes in one pass, once per change. About 200 lines, no dependency. Proven on the
   Shield in the prototypes.
2. **liquidglass (ybouane) or liquidGL (naughtyduk).** Both rasterise the page behind the glass
   (html-to-image or their own rasteriser) and keep one WebGL context per pane; liquidglass is installed
   from npm. Heavy for 10 panes on a 2014 GPU, and they solve a problem we do not have (arbitrary content
   behind the glass). Their shader ideas are reused, their code is not.
3. **CSS `backdrop-filter` only.** Blur and tint, but no refraction; the owner explicitly wants refraction.
   Kept for the editor's sidebar, toolbar and inspector, where Apple uses a standard material.
4. **AndroidLiquidGlass (Kyant0).** Native Compose; needs Android 13 RuntimeShader. Not applicable.

## Design

### Visual language (tokens)

- Text: primary `#ffffff`; secondary `rgba(235,235,245,.66)`; tertiary `rgba(235,235,245,.42)`. Every text
  on glass carries `text-shadow: 0 1px 3px rgba(0,0,0,.45), 0 0 12px rgba(0,0,0,.25)`.
- Signals only (Apple dark system colours): green `#30d158`, orange `#ff9f0a`, red `#ff453a`, blue
  `#0a84ff`, cyan `#64d2ff`. Colour never carries meaning alone (a value or label goes with it).
- Fills inside a widget (rows, keys): `rgba(255,255,255,.08–.14)`; never glass on glass.
- Type: Inter (variable woff2, weights 300–700), tabular figures for numbers. Panel sizes in `vmin` as
  today: widget title 2.3vmin semibold secondary; body 2.2vmin; big values set per widget.
- Pane: radius 3.4vmin, padding 2.6vmin, gap between panes 2vmin; the page keeps 2.6× gap at the bottom
  for the page control. Editor spacing on a 4 px grid.
- Weights 300 (large numerals only), 400, 500, 600. No 700 and above.
- **Legibility floor.** No text on the panel below 2vmin (12 CSS px, 24 device px on the Shield); tertiary
  colour only for non-essential text (reset times, units). **Auto dim:** for each pane the renderer takes the
  90th-percentile luminance `L` of the blurred wallpaper under it (from a 1/8 downscaled copy, on the CPU,
  once per wallpaper and layout) and uses `dim = min(0.7, max(setting, 1 − 0.18 / L))`, so white text keeps
  at least 4.5:1 against the brightest common part of the pane before its text shadow. This matters for
  uploaded photos; the generated wallpapers are mostly dark.
- Icons: one inline-SVG line set (1.9 stroke, round caps), monochrome `currentColor`. Emoji are gone from
  the UI. Macro icon names map to it.
- Page control: a small glass capsule centred at the bottom with one dot per page (current dot white).

### Glass renderer (`web/shared/glass.js`)

- `new Glass(canvas, options)`; `setWallpaper(source)`; `setOptions(partial)`; `draw(panes)` where a pane is
  `{x, y, w, h, r}` in CSS px relative to the canvas. Throws on construction when WebGL is missing.
- Fragment shader per pixel: rounded-rect SDF per pane (max 24 panes); bend computed on a rounder copy of
  the shape (radius ≥ edge width) so corners do not crease; offset `-normal × t^1.6 × refraction × edge`
  plus a 4 % lens magnification; red and blue sampled at `offset × (1 ± fringe)`; light lift toward the rim;
  edge highlight in the outer 1.6 px lit from the top left; dim; contact shadow below the pane.
- Two textures: the wallpaper and a copy blurred with canvas `filter: blur() saturate()`; blur and
  saturation changes rebuild only the second texture.
- Draws on: wallpaper change, options change, page change, resize, burn-in shift (the canvas moves with
  `#pages`), and `webglcontextrestored`. Never on a timer.
- Default options (Clear): refraction 0.75, edge 32 px, fringe 0.10, highlight 0.12, blur 0.8 px,
  saturation 1.1, dim 0.16, shadow 0.28. Frosted: 0.8 / 30 / 0.08 / 0.45 / 14 / 1.4 / 0.30 / 0.25.
  Subtle: 0.5 / 24 / 0.04 / 0.2 / 4 / 1.15 / 0.22 / 0.20.

### Wallpapers (`web/shared/wallpapers.js`)

- `makeWallpaper(name, width, height, seed)` returns a canvas; the four generators from the prototype,
  made deterministic for a given seed (the grain too). Drawn at the screen's device resolution.
- Uploaded image: the editor scales it to cover the device's screen (from `/api/device`), encodes it as
  JPEG quality 0.92 and sends the raw bytes to `PUT /wallpaper` (`Content-Type: image/jpeg`). This route is
  served by `PanelServer` itself, outside `/api/` and its 1 MiB text body, with its own 3 MiB cap (a 1920×1200 JPEG at quality 0.92 weighs about 0.5 to 1.5 MB; more pixels than the screen add nothing); the file
  lives next to the layout (`WallpaperStore`). Access: `GET /wallpaper` for the panel (loopback, same origin,
  so WebGL can read it) and for the paired editor; `PUT` and `DELETE` only from the paired editor over the LAN
  with `X-Sidepanel: 1`, never from loopback (other apps on the device can reach loopback). A body that is not
  a JPEG (magic bytes `FF D8 FF`) is refused. No bridge call is needed.

### Layout settings

`settings.look` in the layout document (schema stays 1; missing or malformed values fall back to defaults,
like the other settings):

```json
{ "wallpaper": { "kind": "generated", "name": "strands", "seed": 7 },
  "glass": { "preset": "clear", "refraction": 0.75, "edge": 32, "fringe": 0.1, "highlight": 0.12,
             "blur": 0.8, "saturation": 1.1, "dim": 0.16, "shadow": 0.28 },
  "solid": false }
```

`wallpaper.kind` is `generated` or `image`; an `image` without a stored file falls back to `strands`.
Every number is clamped to its slider range (refraction 0–3, edge 8–80, fringe 0–0.6, highlight 0–1,
blur 0–20, saturation 0.8–1.8, dim 0–0.7, shadow 0–0.6).

### Panel

- Order: wallpaper + glass canvas, then pages, then the page control, then the night overlay. Night keeps
  the black dim clock (the wallpaper is hidden at night).
- Each widget cell is a pane. A widget may opt out (`"glass": false` in its manifest) when it fills its
  cell with its own content: `web-page`.
- Solid mode (switch or fallback): wallpaper as a CSS background dimmed to 35 %, panes `#1c1c1e`, no canvas.
- Page change: the incoming page fades in over 0.3 s while the glass redraws once for its panes.

### Widgets

All widgets use the tokens, the icon set and title case for their titles. Content changes:

- **Clock**: date above, large light time, optional seconds, and an optional battery line ("Battery 59 %
  · charging", from the bridge). The prototype's "Next: Stand-up" line is dropped: there is no calendar
  source on the device, and showing it would be invented data.
- **Weather**: place as title, large temperature, condition and high/low, then the next days with a
  temperature range bar.
- **Markets**: compact rows (symbol, price, change in green/red). A symbol that fails is not a row any more:
  one muted line at the bottom lists the symbols that failed.
- **Spotify**: when not connected, a small centred message with a link-style hint ("Connect Spotify in
  Settings on the tablet"), not a heading.
- **Battery**: a ring or bar with the percentage and charging state, centred.
- **PC stats**: computer name as title, three tiles (CPU, GPU, Memory) with unit in small type, the chart
  and its legend.
- **Claude Code**: usage meters (5-hour, week) with reset times, then session rows; a session waiting for a
  permission is tinted orange and listed first.
- **PC now playing**: artwork, title, artist, source; progress; controls.
- **Macros**: shown as **Shortcuts** (title only; the type id stays `macros`); keys with icon and name; the
  mic key turns red when muted; hold keys show a ring.
- **Computers**: rows with a status dot, name and state.
- **Web page**: unchanged content, no glass, rounded corners.

### Editor

- Background: the current wallpaper, blurred and dimmed. Floating, rounded, frosted (`backdrop-filter`)
  sidebar, toolbar and inspector, as in `protos/liquid-glass/editor.html`.
- **Sidebar**: Pages (list, current highlighted, Add Page); Tablet: Wallpaper, Glass, Rotation & Night,
  Spotify.
- **Toolbar**: Add Widget, Undo, connection and save status, Preview on Tablet, Save (the one blue button).
- **Inspector**: the selected widget's settings as inset grouped rows built from its manifest, Remove
  Widget; or the panel chosen in the sidebar. Glass: presets and eight sliders, live. Wallpaper: four
  generated thumbnails, a Shuffle button, Upload Image, Remove Image, Reduce Transparency.
- **Stage**: the tablet's panel (same widgets, same glass) inside a device frame, with the move/resize
  overlay on top; grid guides appear while dragging. Widgets that need the app (PC widgets, Spotify, battery)
  cannot reach it from a desktop browser, so the editor gives them a **sample bridge**
  (`web/editor/sample-bridge.js`) that answers their calls with fixed, plausible data, and the preview looks
  like the tablet. Network widgets (weather, markets) fetch for real, as today.
- **Add Widget** opens a gallery sheet with every widget type: a live miniature of the widget rendered with
  the sample bridge (owner's request: previews wherever possible), its name and one line of description.
- Undo: the last 50 layout states in memory; Ctrl+Z, Ctrl+S, Delete work on the stage.
- The pairing page uses the same look.

### Unslop and known faults

Direction (unslop skill):

- Product: a wall-mounted glance screen for one person's desk: time, weather, music, and the PC and Claude
  Code sessions next to it.
- Character: calm, legible from across the room, a little luminous.
- World: a dark desk at night; light comes from the wallpaper's one subject and the screens around.
- Moments: the wallpaper seen through the glass; the album artwork; the PC temperature chart.
- Signature: the light bending at the rim of every pane.

Rules applied to both panel and editor: one neutral (graphite) ramp and three text roles; one accent (blue)
used only for the primary action and the selection; signal colours only for meaning; no gradients, glows or
colour washes on chrome (the wallpaper is the only rich colour); one icon set, one size and stroke per
context; no emoji; tabular figures and one number format; nested radii (inner = outer − padding); no
exclamation marks; no trailing period on short strings; no looping or bouncy motion.

- Wording: **title case for buttons, menu items and window or panel titles** (Apple's rule: "Add Page",
  "Preview on Tablet", "Remove Widget"); sentence case for labels, captions and descriptions. Short labels,
  no "(seconds)" style suffixes when a unit can sit in the field, consistent names across editor and panel.
- Emoji glyphs replaced by the icon set everywhere.
- Markets: the failing-symbol row (`NOPE123 No data found…`) leaves the list (see Widgets).
- Spotify: the oversized "Connect Spotify" heading (see Widgets).
- Battery: the lonely line of text (see Widgets).
- Cell errors: shown as a muted pane with the message, not red-on-brown.
- `prefers-reduced-motion`: the page fade is turned off.

## Testing

- Pure functions get node tests in `tests/web/`: settings parsing and clamping, preset values, wallpaper
  seed determinism (same seed → same pixel hash on a fake canvas is not possible in node; test the RNG and
  parameter derivation instead), icon lookup, markets error grouping.
- The Kotlin wallpaper store and routes get JVM tests like `EditorApi`'s.
- The shader cannot be tested in node: the prototypes are the reference, and device checks cover it.
- Device checks (added to `docs/device-checks.md` M7): refraction visible on the four wallpapers; text
  readable at two metres; page changes stay smooth; Reduce Transparency; image upload; WebGL context loss
  (`about:gpu` crash simulation is not available, so check after leaving the app for a long time).

## Left to the builder

File split inside `web/shared/` and `web/editor/`; the exact SVG paths; how the editor's preview and the
panel share the glass code; Inter's packaging (variable woff2 plus its OFL licence file).

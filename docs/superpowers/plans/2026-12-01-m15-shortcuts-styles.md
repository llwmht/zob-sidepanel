# M15 Shortcuts Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 8 selectable Shortcuts (Macros) styles with the 1 s hold kept on power macros in every style.

**Architecture:** pure `web/widgets/macros/styles.js` (`STYLES[name](state, box, view) → {html, charts}`) on
`{macros, mic}`; the widget renders the chosen style like Claude Code's and drives taps and holds through one
delegated handler on `data-mac` / `data-hold` keys.

**Tech Stack:** vanilla ES modules, Node's test runner (`node --test tests/web/`). No agent change.

**Spec:** `docs/superpowers/specs/2026-12-01-m15-shortcuts-styles-design.md` ("Calls made after the builder check"
bind). **Prototype:** `C:\Projects\zob-sidepanel\protos\liquid-glass\macros.html` (outside git; its `STYLES`
object is the owner-approved look).

## Global Constraints

- English everywhere; commits in the owner's name, no Co-Authored-By, no AI signature; keep line endings; no new deps.
- Text ≥ 2vmin, weights 300–600, nothing clips 2×1–12×8 with 1–24 macros (`textW` from `web/widgets/draw.js`);
  macro names escaped (`esc`).
- Kinds (group, colour, words): program Apps `#64d2ff` Program; url Apps `#bf5af2` Web page; keys Apps `#5e5ce6`
  Keys; micToggle Audio `#30d158` (muted `#ff453a`) Mic on / Muted; audioOutput Audio `#30d158` Audio output;
  screensOff System `#ff9f0a` Screens; lock System `#ff9f0a` Lock; sleep/restart/shutdown Power `#ff453a` Hold to
  run; unknown Apps `#8e8e93` (no words). Group order Apps, Audio, System, Power.
- `hold = m.confirm || kind in {sleep, restart, shutdown}`; every hold key carries `data-hold` and draws its progress
  from the CSS variable `--p` (0..1); every tappable key carries `data-mac="<escaped id>"`.
- `style` choice, `preview: true`, default `grid`; options in order `grid` Grid, `deck` Deck, `keycaps` Keycaps,
  `list` List, `sections` Sections, `mic` Mic, `dock` Dock, `pills` Pills. Description "Shortcut keys that run
  macros on your PC, in 8 styles".
- Never run a macro while testing on the tablet: screenshots only.

## Review Focus

- A hold in progress when a poll or resize arrives: the hold continues to 1 s and fires once (redraw deferred).
- A finger sliding off a hold key, or lifting before 1 s: nothing runs.
- 24 macros in a 2×1 or 3×2 cell: nothing overflows, "+N" counts the hidden ones.
- No mic macro in the Mic style: it falls back to the Grid look; mic muted shows red everywhere the mic key is.
- A macro whose name or id contains `<`, `"` or `&`: escaped in text and in `data-mac`.

## Tasks

### Task 1: Kinds, fitting and four styles
Files: create `web/widgets/macros/styles.js`; test `tests/web/macros-styles.test.js`.
- Exports: `KINDS` (the Global Constraints table), `kindOf(m) → {group, colour, words}`, `isHold(m) → boolean`,
  `fitGrid(n, W, H, gap, min, ratio?) → {cols, rows, tileW, tileH, shown, more}` (the largest tiles; when tiles
  would be smaller than `min`, fewer shown plus a "+N" slot; see the prototype's `grid()`), and `STYLES` with
  `grid`, `deck`, `keycaps`, `list` ported from the prototype. Icons via `icon(macroIcon(m.icon))`; move
  `macroIcon` and its aliases from `widget.js` into this file and re-export it from `widget.js` so
  `tests/web/macros.test.js` keeps passing.
- `view = {idPrefix, note: {text, bad} | null, pcName}`; `state = {macros, mic}`. The shared note line is the
  widget's (Task 3), not the styles'.
- Tests: the four styles × sizes `[[2,1],[3,1],[5,1],[2,2],[3,2],[6,2],[9,2],[2,3],[4,3],[12,3],[3,4],[4,4],[8,4],
  [4,5],[3,6],[5,7],[2,8],[12,8]]` (`boxFor`) × {1, 4, 12, 24 macros, mic muted, no mic} — no NaN/undefined/null;
  shown keys + "+N" = macro count; every hold macro's key has `data-hold`; an id/name with `<"&` escaped;
  `fitGrid` cases (n 12 in 40×30 gives 3+ cols; n 24 in 10×5 gives more > 0); `isHold` for confirm-only and
  kind-only macros.
- Commit `feat(macros): kinds, grid fitting and the Grid, Deck, Keycaps and List styles`.

### Task 2: Sections, Mic, Dock, Pills, manifest and samples
Files: `web/widgets/macros/styles.js`; `web/widgets/macros/manifest.json`; `web/editor/sample-bridge.js` (about 10
macros, one per kind, each with `kind` and `confirm` as the agent sends them; `mic: {muted: false}`); tests in
`tests/web/macros-styles.test.js`.
- The four styles from the prototype with the spec's rules: Sections shrinks chips to icon-only, then "+N" per
  group; Mic falls back to Grid without a mic macro and shows only the mic when keys do not fit; Dock two rows from
  4 high, names only when they fit; Pills "+N" when full. `STYLE_NAMES` in manifest order.
- Tests: the same matrix for all 8 styles; manifest order, default and description; Mic without a mic macro has no
  "Mic on"/"Muted"; mic muted → `#ff453a` present in Mic, Grid and Deck.
- Commit `feat(macros): Sections, Mic, Dock and Pills styles, the style setting`.

### Task 3: Widget, CSS, docs
Files: rewrite `web/widgets/macros/widget.js`; `web/widgets/widgets.css` (drop the `.mac-*` and `.w-key*` rules
and their header comments; add what the styles' markup needs, e.g. the `--p` hold ring); `docs/device-checks.md`
M15 section (CRLF).
- Render path as `web/widgets/claude-code/widget.js` (box `{w, h, u}`, ResizeObserver once per frame while
  active, idPrefix, dead guard, `ctx.mini` → one poll, no taps); 5 s `pc.state` poll while active; redraw when the
  macros list or `mic.muted` changes, deferred while a hold runs; the shared note line under the style ("Done"
  green / error orange, 3 s).
- One delegated handler on the body: `closest('[data-mac]')`; no `data-hold` → click runs it; `data-hold` → today's
  hold (pointer + touch fallback, release capture, slide-off via `pointInRect` on the held element, Enter/Space),
  `--p` set on the held element each frame, fires once at `holdState(...).fire`.
- Keep `holdState`, `pointInRect`, `macroIcon` exports; add and test a pure `keyOf(state) → string` (macros list +
  muted) used to decide redraws.
- States as today: loading, `pcView` messages, "No macros on this computer", "Shortcuts show on the tablet".
- Device checks: each style; a hold on Sleep released or slid off before 1 s runs nothing (owner only); the mic
  state follows the PC within 5 s; thumbnails draw once.
- Commit `feat(macros): widget renders the chosen style`.

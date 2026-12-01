# M15 — Shortcuts (Macros) styles

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/macros.html` (not in git). The owner kept all 8 styles: Grid, Deck, Keycaps, List,
Sections, Mic, Dock and Pills, each shown at 4×4, 8×4, 3×4, 6×2, 3×2 and 9×2 with 12, 6 or 4 macros. `?muted` (or a
tap, or the `m` key) shows the microphone muted.

## Intent

Shortcuts is the eighth widget to get styles. The owner picks a style per instance in the editor (M8 picker) and every
style adapts to any cell and to any number of macros. Running a macro works as today in every style: a tap runs it,
and the power macros (sleep, restart, shut down) need a 1 s hold that draws its progress.

**Goals**
- `style` setting with live thumbnails (default `grid`), 8 pure style functions like the other styled widgets.
- A colour per kind of macro in the styles that use colour.
- The microphone's state (on / muted) visible wherever the mic macro shows.

**Non-goals**
- New agent data or new macro kinds; editing macros from the tablet.
- Showing key combos, paths or URLs: they stay on the PC (`MacroStore.WireList`).

**Anti-goals**
- A power macro that runs on a tap: the 1 s hold stays in every style, and a finger sliding off cancels it.
- Text that clips or overlaps from 2×1 to 12×8 with 1 to 24 macros (`textW` fit; "+N" when they do not fit).
- A poll that cancels a hold in progress (today's rule: rebuild only when the list changes).

## Data (unchanged)

`pc.state` → `macros: [{id, name, icon, kind, confirm}]` and `mic: {muted}`; `pc.action {type: "macro", id}` →
`{ok}` or `{ok: false, error}` (docs/bridge.md). Kinds: program, url, keys, lock, sleep, restart, shutdown,
screensOff, micToggle, audioOutput. Icons through today's `macroIcon` (aliases, keyboard for unknown names).

## Kinds: group, colour, words

| Kind | Group | Colour | Words (List) |
|---|---|---|---|
| program | Apps | `#64d2ff` | Program |
| url | Apps | `#bf5af2` | Web page |
| keys | Apps | `#5e5ce6` | Keys |
| micToggle | Audio | `#30d158` (muted: `#ff453a`) | Mic on / Muted |
| audioOutput | Audio | `#30d158` | Audio output |
| screensOff, lock | System | `#ff9f0a` | Screens / Lock |
| sleep, restart, shutdown | Power | `#ff453a` | Hold to run |
| unknown | Apps | `#8e8e93` | — |

Groups in that order: Apps, Audio, System, Power (empty groups not shown).

## The 8 styles

| Style | Layout |
|---|---|
| **Grid** (default) | Today's keys: icon over name in a glass key, laid out as the largest grid that fits; the key turns sideways (icon left of name) when much wider than tall; "Shortcuts" and the PC name on top when 3×3 and up; the muted mic key red. |
| **Deck** | Square tiles tinted by kind (gradient of its colour), big icon, name under it inside the tile when ≥ 10vmin, centred as a block. |
| **Keycaps** | Keyboard keycaps in relief (a darker base under a lighter face): name top-left, icon bottom-right; power keys with a red legend. |
| **List** | A row per macro: the icon in a tinted square, the name, the words above in small grey, a "›" (or "Hold" for power); 2 or 3 columns when wide; "+N more" when cut. |
| **Sections** | Grouped under Apps / Audio / System / Power in their colour, macros as chips (icon + name); groups side by side when wide, stacked otherwise; chips shrink to icon-only, then "+N" per group, so nothing overflows. |
| **Mic** | The mic large in a round button, green "Mic on" or red "Muted", the other macros as small keys beside (wide) or under it; only the mic when there is no room for keys; without a mic macro it looks like Grid. |
| **Dock** | Round buttons tinted by kind in one row (two from 4 high), the name under each when it fits, "+N" when they do not. |
| **Pills** | Chips that wrap, tinted by kind: icon and name, a red dot on power macros; "+N" when the cell is full. |

Rules for every style:
- **Hold:** power macros draw their hold progress around the key (a ring or the key's outline, white or the style's
  legend colour), filled over 1 s while pressed; release or sliding off cancels; "Hold" or a dot marks them at rest.
- **Feedback:** "Done" (green) or the error (orange) for 3 s after a run, as today, where the style has a line for
  it (otherwise the key flashes).
- **States:** loading, agent offline / no PC (`pcView` message), "No macros on this computer", desktop browser
  ("Shortcuts show on the tablet") as today.
- **Text** ≥ 2vmin, weights 300–600, macro names escaped.

## Code shape

- `web/widgets/macros/styles.js`: `STYLES[name](state, box, view) → {html, charts}` on `{macros, mic}` with
  `view = {idPrefix, flash, holding: {id, progress} | null}`; each tappable key carries `data-mac="<id>"` and
  `data-hold` for power macros.
- `web/widgets/macros/widget.js`: renders the chosen style like Weather/Clock (ResizeObserver, dead guard); keeps
  `holdState`, `pointInRect` and `macroIcon`; one delegated pointer handler on the body: tap → run; `data-hold` →
  the 1 s hold driven by requestAnimationFrame, redrawing only the held key's progress (not the whole body) so a
  hold is never cut by a redraw; polls `pc.state` every 5 s while active (`ctx.mini` → one poll, no taps).
- Manifest: `style` choice with `preview: true`, default `grid`; options `grid` Grid, `deck` Deck, `keycaps`
  Keycaps, `list` List, `sections` Sections, `mic` Mic, `dock` Dock, `pills` Pills; description "Shortcut keys that
  run macros on your PC, in 8 styles". The sample bridge's macros grow to about 10 (one of each kind).
- CSS: drop the `.mac-*` and `.w-key` rules the styles no longer use (no other widget uses them).
- Node tests: every style × sizes 2×1 … 12×8 × {1, 4, 12, 24 macros, no mic, mic muted} clean (no NaN/undefined),
  names escaped, every macro reachable or counted in "+N", power macros carry `data-hold` in every style.
- `docs/device-checks.md` M15 (CRLF): each style looks right; a hold on Sleep released or slid off before 1 s
  runs nothing (the owner does this check; the full 1 s hold is not run in testing);
  the mic state follows the PC within 5 s.

## Calls made after the builder check (owner may override)

- **Power macro:** `hold = m.confirm || kind in {sleep, restart, shutdown}`; an existing `confirm` is never weakened.
  Hold, colour red and the "Hold"/dot marks all follow `hold`.
- **Hold drawing:** the styles emit each hold key with `data-hold` and its ring/outline driven by a `--p` CSS
  variable (0..1), as today; the widget sets `--p` on the held element each frame. While a hold runs, redraws
  (poll, resize) are deferred and done when it ends.
- **Redraws:** a poll redraws when the macros list or `mic.muted` changes (the styles draw the mic state).
- **Feedback:** one shared line under the style for every style ("Done" green / error orange, 3 s), not per key.
- **Render path:** the Claude Code widget's pattern (`box = {w, h, u}`, ResizeObserver once per frame, idPrefix,
  dead guard, `ctx.mini` one poll); `fitText` and the `.w-title` header go, Grid draws its own header.
- **Taps:** one delegated handler on the body via `closest('[data-mac]')` for pointer, touch, click and keyboard
  (Enter/Space on the focused key); the slide-off check reads the held element's rect, as today.
- **Grid** computes its rows and columns from the box (not CSS auto-fill), with the prototype as the reference.
- **CSS:** no other widget uses `.w-key` or `.mac-*`, so the rules the new markup does not use go.
- **Samples:** the sample bridge gets about 10 macros, one per kind, each with `kind` and `confirm` as the agent
  sends them.

## Left to the builder

- Exact vmin sizes and the grid-fitting rule, as long as the prototype's look holds.

## Risks

- **Taps on the wrong key:** smaller keys in Dock/Pills; the hold on power macros limits the harm.
- **Redraws during a hold:** handled by updating only the held key's progress.

# Page slide

Status: draft for the owner, 2026-12-03. Size: a small change (panel only).

## Intent

The owner wants the pages to **slide** from one to the next instead of the 0.3 s fade, like a phone's home screen:
the page that leaves goes out one side while the next comes in from the other.

**Goals**
- Every page change slides: automatic rotation and the edge swipe.
- Widgets and their glass panes move together; the wallpaper stays still behind them.

**Non-goals**
- The page following the finger while it drags (option B, not chosen). Vertical slides. A setting to choose the
  effect.

**Anti-goals**
- A glass pane that lags behind its widget or shows where the widget is not.
- A slide that stutters on the K1 so badly it looks worse than today's fade.
- Any extra work while no page is changing.

## Approaches

- **A. Slide on change — chosen by the owner.** 0.4 s, both pages move together.
- B. The page follows the finger. Livelier, but the swipe would have to start anywhere on screen, which would fight the
  widgets you touch (Spotify, macros, web page); today only the 32 px edges swipe. Not chosen.
- C. Keep the fade. No work, not what the owner asked.

## Behaviour

- **Direction:** next page (rotation, or a swipe from the right edge) → the old page leaves to the left and the new one
  enters from the right; previous page (swipe from the left edge) → the opposite. Wrapping from the last page to the
  first still slides "next".
- **Timing:** about 0.4 s, eased out (fast start, soft landing). Both pages move by a full screen width.
- **Widgets:** the new page counts as shown from the start of the slide (`ctx.active()` true, `onShow` fired), so a
  Ticker already runs while it slides in. The page dots switch at the start.
- **Wallpaper:** stays still. A page with its own wallpaper keeps today's fade of the wallpaper, unchanged.
- **Glass:** redrawn every animation frame during the slide, from the cells of both pages at their moving positions.
  The per-frame draw reuses each pane's brightness measured at its resting place (no luminance sort per frame). One
  normal redraw at the end.
- **A change during a slide** (a fast double swipe, or rotation at that moment): the running slide jumps to its end,
  then the new one starts.
- **No slide** when the system asks for reduced motion, at night (the panel is dimmed) or with the screen off: the page
  just switches, as the fade does today with reduced motion.

## Calls made (owner may override)

- 0.4 s, ease-out; full-width travel; no setting.
- **K1 fallback:** if a slide cannot keep about 30 frames per second on the K1 (measured on the device), the glass panes
  fade out at the start of the slide and are drawn once at the end, while the widgets still slide. The builder measures
  and picks.

## Testing

- Node: the direction for next, previous and wrap-around; a change during a slide ends the first slide.
- On the K1: a dozen rotations and swipes on the owner's layout (web page, markets, calendar, Spotify pages): no pane out
  of place, no flash, frame rate logged during a slide.

## Left to the builder

- The exact easing curve and duration between 0.35 and 0.45 s.
- How the glass layer exposes the per-frame draw that skips the luminance work.

# Page Slide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pages slide horizontally from one to the next (0.4 s, ease-out) instead of fading, with the glass panes following their widgets.

**Architecture:** A pure module computes the two pages' offsets for a slide progress. `panel.js` runs one slide at a time with `requestAnimationFrame`, moving both page elements with `transform` and redrawing the glass each frame through a cheap path of the glass layer that reuses each pane's brightness. Everything else (rotation, warm, onShow, wallpaper fade) is unchanged.

**Tech Stack:** ES2019 modules, no build step; `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-03-page-slide-design.md`

## Global Constraints

- ES2019, no build step, no dependency. Chrome 101 WebView on the Shield K1 (Tegra K1, 1920×1200).
- No work while no page is changing: no rAF loop, no timer added outside a slide.
- No slide with `prefers-reduced-motion: reduce`, while dimmed (night) or with `document.visibilityState !== 'visible'`: the page switches at once.
- Commits by the configured git user, **no AI attribution lines** (docs/PLAN.md §3).

## Review Focus

1. **A change during a slide** (double swipe, rotation at that moment) → the running slide ends at once (old page hidden, transforms cleared), then the new one starts. Test in Task 1 (`slideRun` state) and checked in Task 3.
2. **Wrap-around** (last page → first by rotation or swipe-right-edge) slides as "next" (leaves to the left). Test in Task 1.
3. **Glass panes off-screen** during a slide (x < 0 or x > width) must not throw or draw garbage. Test in Task 2.
4. **A widget with `data-glass="off"`** (web page frames) has no pane during the slide either. Test in Task 2.
5. **A page with its own wallpaper**: the wallpaper fade still runs, the slide does not wait for it. Checked on the K1 (Task 3).

---

### Task 1: Slide maths

**Files:**
- Create: `web/panel/slide.js`
- Test: `tests/web/slide.test.js`

**Interfaces:**
- Produces:
  ```js
  export const SLIDE_MS = 400;
  export function ease(t)                // ease-out on [0, 1]: ease(0) = 0, ease(1) = 1, increasing, ease(0.5) > 0.5
  export function offsets(t, dir)        // {out, in}: percent of screen width for the leaving and arriving page;
                                         // dir = 1 for next (out goes 0 → -100, in goes 100 → 0), -1 for previous
  export function dirOf(cause)           // 'next' | 'rotation' → 1, 'prev' → -1
  ```

- [ ] **Step 1: Failing tests:** `ease` endpoints and monotony on 11 points, `ease(0.5) > 0.5`; `offsets(0, 1)` → `{out: 0, in: 100}`, `offsets(1, 1)` → `{out: -100, in: 0}`, `offsets(1, -1)` → `{out: 100, in: 0}`, `offsets(0.5, 1).out` = `-100 * ease(0.5)`; `dirOf('rotation') === 1`, `dirOf('prev') === -1`; clamping: `offsets(1.3, 1)` equals `offsets(1, 1)`.
- [ ] **Step 2:** `node --test tests/web/slide.test.js` → FAIL.
- [ ] **Step 3: Implement** (cubic ease-out `1 - (1 - t)^3`, `t` clamped to [0, 1]).
- [ ] **Step 4:** → PASS. **Step 5: Commit** `feat(panel): the maths of a page slide`.

### Task 2: Glass redraw for moving panes

**Files:**
- Modify: `web/shared/glass-layer.js` (`redraw`)
- Test: `tests/web/glass-layer.test.js`

**Interfaces:**
- Produces: `redraw(cellEls, opts)`; `opts.moving === true` reuses each element's last measured brightness (a `WeakMap` element → dim, filled by every normal redraw and by `measure(cellEls)`); an element never measured gets `paneDim` once. Also `measure(cellEls)`: fills the map for cells at their resting place without drawing (used for the arriving page before its slide).

- [ ] **Step 1: Failing tests** (with the file's fakes): after a normal `redraw([a])`, a `redraw([a moved by 500 px], {moving: true})` does not recompute the luminance (spy on the luminance path: count `getImageData` calls or expose a counter in the test fake) and draws one pane; a cell at x = -800 (fully off-screen) is drawn without throwing; a cell with `dataset.glass = 'off'` gives no pane in moving mode; `measure([b])` then `redraw([b], {moving: true})` computes nothing new.
- [ ] **Step 2:** → FAIL. **Step 3: Implement.** **Step 4:** full web suite → PASS. **Step 5: Commit** `perf(glass): moving panes reuse their brightness`.

### Task 3: The slide in the panel, then the K1

**Files:**
- Modify: `web/panel/panel.js` (`show`, `wireSwipes`, the rotation interval), `web/panel/panel.css` (`.page` rules)

**Interfaces:**
- Consumes: `SLIDE_MS, ease, offsets, dirOf` (Task 1); `glassLayer.redraw(cells, {moving: true})`, `glassLayer.measure(cells)` (Task 2).
- Produces: `show(pageEls, index, cause)` with `cause` in `'rotation' | 'next' | 'prev' | 'start'` (`'start'`: no slide).

- [ ] **Step 1: Implement.** In `show`: if a slide runs, finish it at once; set `currentIndex`, dots, wallpaper and call `shown()` as today (the new page is active from the start); then, unless `cause === 'start'`, reduced motion, dimmed or hidden: mark both pages `.sliding` (visible, no opacity transition), `measure()` the arriving page's cells, and run a rAF loop for `SLIDE_MS` setting `transform: translateX(<offset>%)` on both and `glassLayer.redraw(<cells of both>, {moving: true})` each frame; at the end clear transforms and `.sliding`, hide the old page and do one normal `redrawGlass()`. CSS: drop the 0.3 s opacity transition of `.page.current` (keep `.page.current` visible/opaque), add `.page.sliding { visibility: visible; opacity: 1; will-change: transform; }`. Callers pass `'rotation'` (interval), `'next'`/`'prev'` (swipe) and `'start'`.
- [ ] **Step 2:** `node --test "tests/web/**/*.test.js"` → PASS (no panel DOM test exists; Tasks 1-2 carry the logic).
- [ ] **Step 3: K1 check** (debug build over the installed app, owner's layout kept — see memory `tablet-layout-v3`): count rAF frames per slide with a temporary `console.log` (read through `adb logcat chromium:I`), a dozen rotations and edge swipes over the web page, markets, Home (calendar) and Spotify pages; look for panes out of place or a flash with screenshots taken mid-slide (`screencap` ~0.15 s after a swipe). Remove the log after. **If fewer than ~12 frames per slide (30 fps):** apply the spec's fallback (glass panes hidden for the slide via `#glass-host` opacity, one redraw at the end) and measure again.
- [ ] **Step 4: Commit** `feat(panel): pages slide from one to the next`.

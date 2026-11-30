# M8 Widget Styles (Markets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- The Markets widget gets 8 styles that adapt to any cell size.
- It gets a Period setting: 1D, 1W, 1M or 1Y.
- Focus gets working period chips.
- The editor gets a style picker with live thumbnails.

**Architecture:**
- **App side:** the app's `markets.quotes` takes a `range`.
- **Widget side:** the widget keeps its data loop in `widget.js`. It renders through 8 pure style
  functions in `styles.js`, which return an HTML string plus SVG chart callbacks, so the styles are
  testable in node without a DOM. The pure geometry and number helpers live in `draw.js`.
- **Editor side:**
  - The editor learns a `choice` setting type.
  - With `preview: true`, a choice renders as a thumbnail picker. Each thumbnail is a
    `frame.html?mini` iframe, mounted the same way the Add Widget gallery mounts its miniatures.
  - The iframes are kept across inspector redraws by a key.

**Tech Stack:** Vanilla ES modules (no build, no dependencies), `node --test`, Kotlin with JUnit 4 (Android app), Yahoo chart endpoint.

**Spec:** `docs/superpowers/specs/2026-11-30-m8-widget-styles-design.md`

**Visual reference:** `C:\Projects\zob-sidepanel\protos\liquid-glass\markets.html` (outside git). It is the approved prototype: port its layouts, sizes and thresholds, but not its demo data, `?still`, nav or glass.

## Global Constraints

- English everywhere in the repo. Commits are in the owner's name, with no Co-Authored-By or AI signature.
- No new dependency (npm or Gradle).
- **Text size:** text never goes below 2vmin on the panel (`web/widgets/widgets.css` header). Any size
  under 2vmin in the prototype becomes 2vmin. Weights are 300, 400, 500 and 600 only.
- **Escaping:** symbols and names reach the HTML escaped. A symbol is typed by the owner, and a name
  comes from Yahoo (for example "AT&T").
- **Ranges:** `1d`, `5d`, `1mo` and `1y` map to Yahoo's `interval` `5m`, `30m`, `1d` and `1d`. They are
  cached 1 min, 5 min, 30 min and 30 min, and errors are cached 1 min. A missing or unknown range is `1d`.
- **Series length:** a series is thinned to about 300 points, always keeping the last one.
- **Live price:** each style draws `series` with `price` appended (`withPrice`). The percent line is
  `(v − previousClose)/previousClose×100`, or relative to the first point when `previousClose` is null.
- **Compare hues:** `#64d2ff #ffd60a #bf5af2 #ff9f0a #ff375f #e5e5ea`, repeating past 6.
- **Tiles tint:** 3 steps by |%|: under 1 → .2, 1–2 → .34, over 2 → .5 (green `48,209,88`, red
  `255,69,58`). Sorted from best to worst.
- **Period labels:**

  | Period | Tiles title | Compare title | Range title | After the change |
  |---|---|---|---|---|
  | 1d | Today's change | Today | Day range | " today" |
  | 5d | This week | This week | Week range | nothing |
  | 1mo | This month | This month | Month range | nothing |
  | 1y | This year | This year | Year range | nothing |

- **Default style and period:** the style defaults to `list` and the period to `1d`. A saved layout
  without them shows List on 1D.
- **States:** the loading, "Add symbols in the editor", "At most 20 symbols", "Markets show on the tablet",
  "Markets unavailable" and "No data for X" states keep today's text in every style.
- **Motion:**
  - Spotlight rotates every 5 s. Ticker lanes take 30 s + 8 s per lane, and the vertical roll takes 24 s.
  - Both run only while `ctx.active()` is true.
  - With `prefers-reduced-motion: reduce`, Spotlight changes symbol without the fade, and Ticker
    renders like List.
- **Picker:**
  - Clicking a thumbnail saves through `ed.edit`.
  - A choice without preview saves through `ed.change`.
  - The thumbnails are kept while the key `id|w×h|period|symbols` is unchanged.
- **Commands:**
  - Web tests: `node --test "tests/web/**/*.test.js"`.
  - App tests: `./gradlew :app:testDebugUnitTest` (`gradlew.bat` on Windows).

## Review Focus

1. **Special characters:** a symbol or name with `<`, `&` or `"` must show literally and never inject
   markup. Pinned in Task 4.
2. **Short or flat series:** a series with 0 or 1 points, or a flat one (a session that just opened)
   must render with no `NaN` in any SVG path or style attribute. Pinned in Tasks 3 and 4.
3. **Missing previous close:** when `previousClose` is null, the % lines must use the first point, and
   the change must read "—". Pinned in Task 3.
4. **Many symbols in a small cell:** 20 symbols in a 2×1 cell must not throw and must show at least
   one symbol. Pinned in Task 4.
5. **Unmount during a fetch:** if the widget unmounts while a Focus chip fetch or a refresh is
   pending, the reply must not write into the removed DOM, and no timer may survive. Pinned in
   Task 5, through the `dead` guard and its check in the review.

---

## File Structure

| File | Responsibility |
|---|---|
| `app/src/main/kotlin/io/github/llwmht/sidepanel/Markets.kt` | `QuoteRange` enum, cache keyed by symbol + range, `thin()` |
| `app/src/main/kotlin/io/github/llwmht/sidepanel/App.kt:64` | passes `range` to `quotes.quotes` |
| `app/src/test/kotlin/io/github/llwmht/sidepanel/MarketsTest.kt` | range URL, fallback, cache per range, thinning |
| `docs/bridge.md` | documents `range` |
| `web/editor/model.js` | `coerceSetting` handles `choice` |
| `web/editor/sample-bridge.js` | `markets.quotes` honours `range` |
| `web/widgets/markets/manifest.json` | the `style` and `period` settings |
| `web/widgets/markets/draw.js` (new) | pure helpers |
| `web/widgets/markets/styles.js` (new) | the 8 styles as pure functions |
| `web/widgets/markets/widget.js` | data loop, rendering, charts, chips, timers |
| `web/widgets/widgets.css` | `.mk-*` classes (the old `.mk-row`/`.mk-spark` go) |
| `web/editor/inspector.js` (+ `web/editor/style-picker.js` new) | the choice select and the thumbnail picker |
| `web/editor/editor.css` | picker styles |
| `docs/PLAN.md`, `docs/device-checks.md` | contract note, on-device checks |
| `tests/web/markets.test.js`, `markets-styles.test.js` (new), `model.test.js`, `widgets.test.js`, `sample-bridge.test.js` | tests |

---

### Task 1: `markets.quotes` takes a range (app)

**Files:**
- Modify: `app/src/main/kotlin/io/github/llwmht/sidepanel/Markets.kt`
- Modify: `app/src/main/kotlin/io/github/llwmht/sidepanel/App.kt:64`
- Modify: `docs/bridge.md:64`
- Test: `app/src/test/kotlin/io/github/llwmht/sidepanel/MarketsTest.kt`

**Interfaces:**
- Produces:
  - `enum class QuoteRange(val id: String, val interval: String, val cacheMs: Long)` with `D1("1d","5m",60_000)`, `D5("5d","30m",300_000)`, `M1("1mo","1d",1_800_000)` and `Y1("1y","1d",1_800_000)`.
  - `companion fun of(id: String?): QuoteRange` (unknown → `D1`).
  - `fun thin(series: JSONArray, max: Int = 300): JSONArray`.
  - `Quotes.quotes(symbols: List<String>, range: QuoteRange = QuoteRange.D1): JSONArray`.

- [ ] **Step 1: Write the failing tests** in `MarketsTest`:
  - `rangeUrl`: `quotes.quotes(listOf("AAPL"), QuoteRange.of("1mo"))` requests a URL containing `range=1mo&interval=1d`. The same holds for `5d` with `interval=30m` and `1y` with `interval=1d`.
  - `unknownRangeIsDay`: `QuoteRange.of("10y") == QuoteRange.D1` and `QuoteRange.of(null) == QuoteRange.D1`.
  - `cachePerRange`: one `1d` call and one `1mo` call for AAPL give 2 HTTP requests. Repeating both
    at once gives no more. Moving `clock` by 61 s refetches `1d` only, and moving it by 30 min + 1 s
    refetches `1mo`.
  - `errorsCachedOneMinute`: an unknown symbol with `1y` is fetched again after 61 s.
  - `thinKeepsLast`: `thin` of 1000 points gives at most 300, and its first and last points equal the
    input's. A 10-point input comes back unchanged.
  - `periodChangeFromChartPreviousClose`: pins today's behaviour in `parseChart` (a regression guard).
- [ ] **Step 2: Run** `./gradlew :app:testDebugUnitTest --tests "*MarketsTest*"`. Expected: the build
  fails (`QuoteRange` is not defined).
- [ ] **Step 3: Implement:**
  - In `Markets.kt`, add `QuoteRange` and `thin`, apply `thin` in `parseChart`, key the cache by
    `"$symbol|${range.id}"`, and expire each entry after `range.cacheMs`, or after 60 s for error
    rows. The URL becomes `?range=${range.id}&interval=${range.interval}`.
  - `CACHE_MS` goes, because `QuoteRange` carries the cache time.
  - In `App.kt:64`, pass `QuoteRange.of(p.optString("range", null))`.
  - In `docs/bridge.md`, change the params to `{symbols: string[], range?: "1d"|"5d"|"1mo"|"1y"}` and
    say: "For other ranges, previousClose/change/changePercent cover the whole range; series has at
    most 300 points."
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): markets.quotes takes a range (1d, 5d, 1mo, 1y)`.

### Task 2: choice settings, Markets manifest, sample bridge range

**Files:**
- Modify: `web/editor/model.js` (`coerceSetting`)
- Modify: `web/widgets/markets/manifest.json`
- Modify: `web/editor/sample-bridge.js:28-37,82`
- Modify: `docs/PLAN.md` (widget contract paragraph near line 98)
- Test: `tests/web/model.test.js`, `tests/web/widgets.test.js`, `tests/web/sample-bridge.test.js`

**Interfaces:**
- Produces:
  - The manifest shape `{type:"choice", label, default, options: [[value,label],…], preview?: true}`.
  - The manifest settings, in this order: `style` (`preview: true`, options `list` List, `focus` Focus,
    `tiles` Tiles, `spotlight` Spotlight, `compare` Compare, `charts` Charts, `range` Range, `ticker`
    Ticker, default `list`), then `period` (options `1d` Day, `5d` Week, `1mo` Month, `1y` Year,
    default `1d`), then `symbols` (unchanged).
  - `sampleBridge.call('markets.quotes', {symbols, range})`.

- [ ] **Step 1: Write the failing tests:**
  - `model.test.js`:
    - `coerceSetting({type:'choice',default:'list',options:[['list','List'],['tiles','Tiles']]}, 'tiles') === 'tiles'`.
    - `'nope'` gives `'list'`, and `undefined` gives `'list'`.
  - `widgets.test.js`:
    - Allow `choice`. For a choice, assert that `options` is a non-empty array of `[string,string]`
      and that `default` is one of the values.
  - `sample-bridge.test.js`:
    - For each range, `markets.quotes` returns a series ending at `price`.
    - `5d`, `1mo` and `1y` give series of 60, 22 and 250 points, plus the price.
    - The `1y` series differs from the `1d` series.
- [ ] **Step 2: Run** `node --test tests/web/model.test.js tests/web/widgets.test.js tests/web/sample-bridge.test.js`.
  Expected: FAIL.
- [ ] **Step 3: Implement** the choice branch in `coerceSetting`, the manifest settings, and
  `quote(symbol, range)`. The length and swing depend on the range: the swing is ×1 for 1d, ×2.5 for
  5d, ×5 for 1mo and ×12 for 1y. On longer ranges, `pct` scales the same way, so the period change
  looks plausible.
  - In `docs/PLAN.md`, add one sentence: "a `choice` setting lists `options` as `[value, label]`
    pairs; `preview: true` makes the editor show live thumbnails".
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: choice settings and the Markets style and period settings`.

### Task 3: drawing helpers (`draw.js`)

**Files:**
- Create: `web/widgets/markets/draw.js`
- Test: `tests/web/markets.test.js` (append)

**Interfaces:**
- Produces (all pure, no DOM):
  - `esc(s: string): string`: escapes `& < > " '`.
  - `withPrice(series: number[], price: number): number[]`: a copy with `price` appended. With an
    empty series it returns `[price, price]`, and with a non-number price it returns the copy as is.
  - `pctSeries(q): number[]`: from `withPrice(q.series, q.price)` and `q.previousClose`, falling back
    to the first point.
  - `dayRange(q): {lo, hi, open, now, at(x)→0..100}`: `at` returns 50 when `hi === lo`.
  - `smooth(pts: [number,number][]): string`: the Catmull-Rom path, ported from the prototype's
    `smooth`.
  - `linePath(vals, w, h, o): {svg: string, pts}`: the prototype's `line()`, taking an id prefix in
    `o.id` instead of the global counter. With fewer than 2 values it draws a flat mid-height line.
  - `fitGrid(n, w, H, u, ratio, minW, minH): {n,c,r,tw,th}`: the prototype's `fitGrid`, with the
    symbol count passed in.
  - `tint(pct): number`: .2, .34 or .5.
  - `cells({w,h,u}): {gw, gh}`: `gw = max(1, round((w/u + 7.2)/13.17))`,
    `gh = max(1, round((h/u + 7.2)/11.85))`.
    - A comment explains why: these are the panel's 2vmin gap and 2.6vmin pane padding on a 16:10
      screen.
    - Add a `// shortcut:` comment: the conversion assumes a 16:10 screen, and should be upgraded if
      a screen of another ratio shows wrong breakpoints.
  - `boxFor(gw, gh, u = 8): {w,h,u}`: the inverse, used by the tests.
  - `periodLabel(period, kind)`: `kind` is `'tiles' | 'compare' | 'range' | 'suffix'`, following the
    Global Constraints table.

- [ ] **Step 1: Write the failing tests** (`markets.test.js`):
  - `esc('<a & "b">')` is `'&lt;a &amp; &quot;b&quot;&gt;'`.
  - `withPrice([1,2],3)` is `[1,2,3]`, and `withPrice([],5)` is `[5,5]`.
  - `pctSeries({series:[100,101],price:102,previousClose:100})` is `[0,1,2]`.
    `pctSeries({series:[50,55],price:60,previousClose:null})` is `[0,10,20]`.
  - `dayRange({series:[10,8,12],price:11})` gives lo 8, hi 12, open 10 and now 11, with `at(11)` = 75.
    For a flat series, `at` gives 50.
  - `linePath([], 100, 40, {}).svg` and `linePath([5], …)` contain no `NaN`.
  - `fitGrid(6, …)` at `boxFor(4,4)`, `boxFor(8,4)` and `boxFor(9,2)` (ratio 1.33, min 10×7.5) gives
    `c×r` equal to `n`, with every tile ≥ min. With 2 symbols it never returns n > 2.
  - `cells(boxFor(gw,gh))` round-trips for every gw in 1..12 and gh in 1..8.
  - `periodLabel('1mo','tiles')` is `'This month'`, and `periodLabel('1d','suffix')` is `' today'`.
- [ ] **Step 2: Run** `node --test tests/web/markets.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `draw.js`.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(markets): drawing helpers for the styles`.

### Task 4: the 8 styles (`styles.js`) and their CSS

**Files:**
- Create: `web/widgets/markets/styles.js`
- Modify: `web/widgets/widgets.css` (replace the `.mk-row … .mk-failed` block at lines 73-82 with the
  prototype's classes, prefixed with `mk-`)
- Test: `tests/web/markets-styles.test.js` (new)

**Interfaces:**
- Consumes: everything in Task 3.
- Produces:
  - `export const STYLES: Record<'list'|'focus'|'tiles'|'spotlight'|'compare'|'charts'|'range'|'ticker', (quotes, box, view) => {html: string, charts: ((w,h)=>string)[]}>`.
  - `quotes`: rows of `{symbol, name?, price, previousClose, change, changePercent, currency, series}`.
  - `box`: `{w, h, u}`, the body size in px, with `u` = 1vmin in px.
  - `view`: `{period, tick, focus, chipPeriod, chipError, reduceMotion}`.
  - Chart placeholders are `<div class="mk-chart" data-c="i">`, where `i` indexes `charts`.
  - Focus's chips carry `data-focus="<index>"` and `data-range="<1d|5d|1mo|1y>"`.
  - `export const STYLE_NAMES` lists the 8 keys.

Port each prototype style (`markets.html`, `STYLES`), keeping its layout branches. The changes from
the prototype:
- `gw`/`gh` come from `cells(box)`.
- Prices go through `formatPrice(price, currency)`, and changes through `formatChange` (with
  `.text`/`.dir`) and its percent.
- Every symbol and name goes through `esc`.
- Series go through `withPrice`.
- Labels come from `periodLabel`.
- The 9:30–16:00 axis is gone.
- **Focus:**
  - The prototype's static 1D/1W/1M/1Y chips become `data-range` chips. The `on` chip is
    `view.chipPeriod || view.period`.
  - When `view.chipError` is set, "Unavailable" shows under the figures.
  - The focused symbol is `quotes[view.focus] || quotes[0]`.
- **Spotlight:** uses `quotes[view.tick % n]`. With `reduceMotion`, the `mk-spot` fade class is left
  out.
- **Ticker:** with `reduceMotion`, it returns `STYLES.list(…)`.
- **Range:** the dot uses `dayRange(q).at(q.price)`.
- **Charts and lines:** use the ids `'mk' + style + i` from `linePath`.
- **CSS:** sizes under 2vmin become 2vmin. The animations `tape` and `roll` are named `mk-tape` and
  `mk-roll`.

- [ ] **Step 1: Write the failing tests** (`markets-styles.test.js`). Use 6 sample quotes (AAPL, SPY,
  QQQ, BTC-USD, MC.PA, NVDA, with series of 40 points and mixed signs) and
  `view = {period:'1d', tick:0, focus:0}`:
  - `allSizes`: for every style and every size in
    `[[2,1],[3,2],[4,4],[3,4],[6,2],[9,2],[8,4],[12,8]]`, `STYLES[s](quotes, boxFor(gw,gh), view)`
    does not throw. Its `html` and every `charts[i](200,80)` contain no `NaN` and no `undefined`.
  - `escapes`: a quote `{symbol:'<B&>', name:'AT&T "x"'}` gives html with no `<B&>` and with
    `&lt;B&amp;&gt;`.
  - `manySmall`: 20 quotes in `boxFor(2,1)` give html containing at least 1 symbol, for every style.
  - `oneQuote`, `emptySeries`: one quote with `series: []` renders in every style.
  - `listStrip`: List at `boxFor(9,2)` contains 6 symbols and no `mk-chart`. At `boxFor(4,4)` it
    contains `mk-chart`.
  - `tilesSorted`: Tiles html lists the symbols from best to worst %. With period `1mo`, it contains
    `This month`.
  - `focusChips`: Focus at `boxFor(8,4)` contains `data-range="5d"`, with the `on` class on `1d`. With
    `chipPeriod:'1y'`, the `on` chip is `1y`. With `chipError:true`, the html contains `Unavailable`.
  - `spotlightRotates`: with `tick:1`, the second symbol is shown large.
  - `tickerReduced`: with `reduceMotion:true`, Ticker's html equals List's.
  - `rangeDot`: Range html places the dot at `left:75%` for the series `[10,8,12]` with price 11.
- [ ] **Step 2: Run** `node --test tests/web/markets-styles.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `styles.js` and the CSS.
- [ ] **Step 4: Run** `node --test "tests/web/**/*.test.js"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(markets): eight styles that adapt to the cell`.

### Task 5: widget runtime (`widget.js`)

**Files:**
- Modify: `web/widgets/markets/widget.js` (rewrite the rendering part; keep `parseSymbols`, the
  limits, the states and the refresh timing)

**Interfaces:**
- Consumes:
  - `STYLES` and `STYLE_NAMES` (Task 4).
  - `groupResults` (from `format.js`).
  - `ctx.settings.style` and `ctx.settings.period` (Task 2), with an unknown value meaning `list`/`1d`.
  - `ctx.bridge.call('markets.quotes', {symbols, range})`.

The behaviour, all inside `mount`:
- **Root:** `.w.mk`, without `fitText`.
- **Render:** `render()` runs `STYLES[style](rows, {w: root.clientWidth − padding, h, u: min(innerWidth,innerHeight)/100}, view)`.
  It sets `body.innerHTML`, then fills every `.mk-chart` with
  `<svg viewBox="0 0 w h">${charts[i](w,h)}</svg>`.
  "No data for X" stays under the body.
- **When it renders:** a `ResizeObserver` on the cell, rate-limited to one render per animation frame,
  and every new reply.
- **Spotlight:** a 5 s interval increments `view.tick` and renders, but only when `ctx.active()` is
  true and the style is `spotlight`.
- **Focus clicks:** one delegated `click` listener on the root.
  - `[data-focus]` sets `view.focus` and renders.
  - `[data-range]` sets `view.chipPeriod`, renders (the chip shows as on), then fetches that range for
    all symbols. On success it replaces the rows. On a failed call, or an error row for the focused
    symbol, it restores the previous `chipPeriod`, sets `view.chipError`, and clears it after 3 s.
  - The 60 s refresh asks for `view.chipPeriod || period`.
- **Reduced motion:** `matchMedia('(prefers-reduced-motion: reduce)')` sets `view.reduceMotion` and is
  read again on its `change` event.
- **Ticker:** its CSS animation is paused (`.mk-paused`) while `ctx.active()` is false, checked on the
  existing 5 s tick.
- **Unmount:** sets `dead = true`. Every `await` continuation returns early when `dead`. Unmount
  clears the intervals, the 3 s timeout and the observer, and removes the media-query listener.

- [ ] **Step 1: Check by hand in the editor stage.** This module needs a DOM, and the repo's web tests
  run without one: no jsdom, no new dependency. Run `node --test "tests/web/**/*.test.js"` (it must
  still PASS). Then open `web/editor/index.html`, or the editor served by the app, through any static
  server on `web/`:
  - Add Markets.
  - Set each Style from the inspector, using the plain select until Task 6 lands, at 4×4 and 9×2.
  - Check that each one renders without console errors.
  - Tap Focus's 1W chip, and check that the chart changes.
- [ ] **Step 2: Commit** `feat(markets): render the chosen style, period chips and motion rules`.

### Task 6: style picker in the inspector

**Files:**
- Create: `web/editor/style-picker.js`
- Modify: `web/editor/inspector.js` (`widgetPanel`, `drawInspector`)
- Modify: `web/editor/editor.css`
- Test: `tests/web/model.test.js` (picker key only)

**Interfaces:**
- Consumes:
  - `ed.edit`, `ed.change`, `ed.state.device`, `ed.defaultSettings` and `ed.manifestOf` (from
    `editor.js`).
  - The miniature technique of `gallery.js` (`miniature()`, lines 16-39).
- Produces:
  - `export function pickerKey(widget, settings): string`, which returns
    `id|w×h|period|symbols`.
  - `export function stylePicker(ed, widget, key, spec, current, onPick): HTMLElement`, which reuses
    the existing node when `key` matches the mounted one.
  - `export function destroyPicker(): void`.

The behaviour:
- **Choice without `preview`:** `widgetPanel` renders a `choice()` select (the helper already exists)
  that saves through `ed.change`.
- **Choice with `preview`:** `widgetPanel` renders the picker first, in its own box.
- **Thumbnails:**
  - There is one button per option, with `aria-pressed`, the label under the thumbnail, two per row,
    and the accent ring on the current one.
  - Each thumbnail is a `frame.html?mini` iframe that renders
    `{type, x:0, y:0, w, h, settings: {...current settings, style: option}}`.
  - It is cropped and scaled like `gallery.js`.
  - Factor the gallery's `miniature()` into an exported helper in `gallery.js`, which takes `w`, `h`
    and the settings. The gallery uses it unchanged.
- **Picking:** a click calls `ed.edit(() => target.settings.style = value)`, then moves the ring and
  `aria-pressed` itself.
- **Keyboard:** the arrow keys move focus between the thumbnails, and Space or Enter picks.
- **Lifecycle:** `drawInspector` calls `destroyPicker()` when the panel is not `widget`, or when the
  selected widget has no preview choice. Otherwise the picker reattaches its mounted node.

- [ ] **Step 1: Write the failing test:** `pickerKey({id:'markets-1',w:4,h:4}, {period:'1mo', symbols:'AAPL'})`
  is `'markets-1|4×4|1mo|AAPL'`.
- [ ] **Step 2: Run** `node --test tests/web/model.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** it. The test can import `style-picker.js` only if the module touches the
  DOM inside functions only, so keep the DOM out of the top level.
- [ ] **Step 4: Run** `node --test "tests/web/**/*.test.js"`. Expected: PASS.
- [ ] **Step 5: Check in the editor by hand:**
  - Select a Markets widget, and check that 8 live thumbnails appear.
  - Click Tiles, check that the stage changes, then press Ctrl+Z and check that it goes back to List
    and the ring follows after the inspector redraws.
  - Resize the widget, and check that the thumbnails rebuild at the new size.
  - Change the Period, and check that the thumbnails rebuild.
  - Select a Clock widget, and check that the picker is gone.
- [ ] **Step 6: Commit** `feat(editor): style picker with live thumbnails`.

### Task 7: docs and device checks

**Files:**
- Modify: `docs/device-checks.md`

- [ ] **Step 1: Add an "M8 Markets styles" section** with these checks on the tablet:
  - Each of the 8 styles at 4×4, 9×2 and 3×2.
  - Period Month on Compare, with the lines aligned.
  - Focus 1Y chip, with "Unavailable" when offline.
  - Ticker smooth for 1 minute.
  - Reduce motion turned on in the Android settings.
  - The editor picker stays responsive with 8 thumbnails.
- [ ] **Step 2: Commit** `docs: M8 device checks`.

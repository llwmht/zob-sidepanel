# M8 — Widget styles, starting with Markets

Status: draft for the owner, 2026-11-30.
Prototype: `protos/liquid-glass/markets.html` (not in git). Every style shown there at 4×4, 8×4, 3×4,
6×2, 3×2 and 9×2 was approved ("Les 8").

## Intent

The owner wants each widget to come in several looks, and wants each look to adapt to any cell size and
shape: a square, a wide strip, a tall column or a small cell. They pick the look per widget instance in the
editor. Markets comes first. The style picker built for it is reused for every widget after it, one
widget at a time.

**Goals**
- Markets gets 8 styles: List, Focus, Tiles, Spotlight, Compare, Charts, Range, Ticker.
- Each style lays itself out from the cell's size in pixels, as the prototype does.
- The inspector shows a style picker with a live thumbnail of each style at the widget's current size,
  using sample data.
- Changing the style is a normal edit: it shows on the stage at once and Ctrl+Z undoes it.
- Periods beyond today (owner, 2026-11-30: "les deux"):
  - **A Period setting per widget:** 1D, 1W, 1M or 1Y, applied to every style.
  - **Focus's 1D, 1W, 1M and 1Y chips work:** tapping one switches the chart's period.

**Non-goals**
- Periods other than those four, and intraday detail on 1M and 1Y.
- Styles for other widgets. They come later, one widget at a time.
- A time axis. The series has no timestamps, and the trading hours differ between symbols (BTC trades
  around the clock, MC.PA trades in Paris), so the 9:30–16:00 labels from the prototype are dropped.

**Anti-goals**
- A style that clips or overlaps its text at some size. Each style must stay readable at every size
  from 2×1 to 12×8.
- Anything slower on the tablet than today. Charts are only drawn again when the data or the cell size
  changes.

## Data: `markets.quotes` gains a period

**The bridge call:** `markets.quotes` takes `{symbols, range?}`. `range` is one of `1d` (the default,
also used when it is missing or unknown), `5d`, `1mo` or `1y`. The app maps each range to Yahoo's
chart endpoint as follows:

| range | Yahoo URL | points | cache |
|---|---|---|---|
| `1d` | `range=1d&interval=5m` (today) | ~80 | 1 min (as today) |
| `5d` | `range=5d&interval=30m` | ~65 | 5 min |
| `1mo` | `range=1mo&interval=1d` | ~21 | 30 min |
| `1y` | `range=1y&interval=1d` | ~250 | 30 min |

- **Cache:** the key is the symbol and the range. Errors are cached for 1 minute whatever the range.
- **Change over the period:** Yahoo's `chartPreviousClose` is the close just before the range starts,
  so for `5d`, `1mo` and `1y`, `previousClose`, `change` and `changePercent` describe the whole
  period. The row shape is unchanged.
- **Price:** `regularMarketPrice` is the live price whatever the range.
- **Long series:** a series longer than 300 points is thinned to about 300 in the app, keeping the
  last point, so the bridge reply stays small.
- **Docs and sample data:** `docs/bridge.md` documents `range`. The editor's sample bridge accepts
  it, and gives 1W, 1M and 1Y their own longer and more varied series.

The styles derive everything from those fields:
- **Change and %:** `change` and `changePercent`. The dashed baseline is `previousClose`.
- **Live price as last point:** every style draws from `series` with `price` appended as its last
  point (`withPrice` in draw.js), because the closes lag the live price. The app does not change
  `series`. This keeps the Range dot inside its bar and makes each line end on the live price.
- **Percent line (Compare):** `(v − previousClose) / previousClose × 100` for each point, so the end of
  each line equals the % that is shown. When `previousClose` is null, the first point is used instead.
- **Low, high and start (Range):** the minimum and maximum of `series` and its first point. The title
  names the period ("Day range", "Week range", "Month range", "Year range").
- **Price format:** `formatPrice` (which carries the currency) and `formatChange`, as today.
- **Labels follow the Period:**
  - "Today's change" (Tiles) becomes "This week", "This month" or "This year".
  - Compare's title becomes "Today", "This week", and so on.
  - The change line reads "today" on 1D and nothing on the other periods, since the title already
    says it.

Each symbol's line spans its own session from left to right, so Compare lines are not aligned in time
on 1D and 1W (trading hours differ between symbols). The lines line up on 1M and 1Y (daily points).
That is acceptable.

**Period setting:**

```json
"period": { "type": "choice", "label": "Period", "default": "1d",
            "options": [["1d", "Day"], ["5d", "Week"], ["1mo", "Month"], ["1y", "Year"]] }
```

It shows as a plain `<select>`, since it has no `preview`.

**Focus chips:**
- **Which period:** they start on the widget's Period. Tapping one fetches that range and redraws the
  Focus chart and figures only.
- **While loading:** the tapped chip shows as selected and the old chart stays until the data arrives.
- **On error:** a failed call, or an error row for the focused symbol, counts as an error. The chip
  goes back to the previous period and a short "Unavailable" shows in the figures for 3 s.
- **How long it lasts:** the choice is not saved. It lasts until the widget is shown again, as with
  the symbol chips.
- **Refresh:** the 60 s refresh asks for the period on screen.

## The 8 styles

The layouts follow the prototype. `u` is 1 vmin. Breakpoints are written in grid cells for readability,
but the code works from the cell's pixel size: a "strip" is a cell that is low and wide, with a
height of 2 cells or less and a width of 5 or more.

| Style | Layout |
|---|---|
| **List** (default) | A title, then rows that fill the height: symbol, then a sparkline from 4 cells wide, then the name from 6 cells wide, then the price and a % pill. Two columns from 8 cells wide. A strip splits the list into side-by-side columns of symbol, price and pill, with no sparkline. |
| **Focus** | The first symbol is shown large: its price, its change, and an area chart over a dashed previous-close line. In a large cell, the 1D, 1W, 1M and 1Y period chips sit top right (see Focus chips), and chips for the other symbols run along the bottom. Tapping a symbol chip focuses that symbol until the widget is shown again. A strip puts the figures on the left and the chart on the right. A small cell puts the figures over a full-bleed chart. |
| **Tiles** | Today's % in large type on tiles tinted by the size of the move, in 3 steps (under 1 %, 1–2 %, over 2 %), sorted from best to worst. A grid fit keeps the tiles near 4:3. The price shows when a tile is roomy. The title is "Today's change". |
| **Spotlight** | One symbol at a time in very large type, changing every 5 s, with page dots and a full-bleed area chart. A strip puts the chart on the right. |
| **Compare** | All symbols as % lines on one chart, around a zero line. The labels sit at the line ends from 6 cells wide, and a legend replaces them below that. In a strip or a small cell, the lines become sorted bars on either side of zero. |
| **Charts** | One small chart per symbol, fitted near 1.6:1. Each chart shows the symbol and %, plus the price when there is room. In narrow tiles the % moves under the symbol. |
| **Range** | One row per symbol: a bar from the day's low to its high, a tick at the open, and a dot at the current price. When there is room, the low, current and high values show under the bar. Two columns from 8 cells wide, and a strip splits into columns. |
| **Ticker** | In a wide cell (width/height ≥ 1.6), 1 to 3 lanes scroll sideways at different speeds. Otherwise the list rolls upward. |

These rules hold for every style:
- **Colors:** green and red mark up and down. The 6 Compare hues are `#64d2ff #ffd60a #bf5af2 #ff9f0a #ff375f #e5e5ea`,
  repeating past 6.
- **States:** the loading, empty ("Add symbols in the editor"), too-many, unavailable and "No data for X"
  states are the same as today, whatever the style.
- **Number of symbols:** up to 20 symbols, and each style shows as many as fit. Only Ticker rolls through
  all of them. List, Tiles, Charts, Range and Compare show the first n that fit, as in the prototype.
  There is no touch scrolling, which would compete with the panel's page swipe.
- **Motion:** Spotlight's timer and Ticker's animation run only while `ctx.active()` is true. With the
  system's reduce-motion setting on, Spotlight still changes symbol but without the fade, and Ticker
  stops scrolling and shows a static list instead.

## Editor: the style picker

A new setting type, which every widget can use later:

```json
"style": { "type": "choice", "label": "Style", "default": "list",
           "options": [["list", "List"], ["focus", "Focus"], …], "preview": true }
```

- `coerceSetting`: a `choice` keeps the value when it is one of the options, and falls back to the
  default otherwise. A saved layout without `style` shows List.
- **Inspector:**
  - **With `preview: true`:** a grid of thumbnails, two per row, placed first in the widget's
    settings. Each thumbnail is a `frame.html?mini` iframe that renders the widget at its current w × h
    with that style and the sample bridge, cropped and scaled the same way the Add Widget gallery does
    it. The name sits under the thumbnail. The selected thumbnail has the accent ring. Each thumbnail is a
    button with `aria-pressed`, and arrow keys move between them.
  - **Without `preview`:** a plain `<select>`.
- **Saving a pick:** clicking a thumbnail saves through `ed.edit`, so it is one undo step and does not
  redraw the inspector. The picker moves the ring and `aria-pressed` itself.
- **Mounting:** the picker keeps its iframes in a module-level mount, keyed by the widget id, w × h,
  the Period and the symbols.
  - On each `drawInspector`, the same key reattaches the existing thumbnails (the DOM nodes move into
    the new form) and only the selected thumbnail is updated.
  - A new key rebuilds them.
  - A widget deselected, or another panel shown, destroys them.
  - So a Period change, an undo or a resize rebuilds the thumbnails only when they would look
    different.
- **Choice fields:** a `choice` field without preview (like Period) saves through `ed.change`, so the
  inspector redraws and the thumbnails pick up the new Period.
- The thumbnails use the widget's current Period, through the sample bridge's `range`.

## Code shape

- `web/widgets/markets/widget.js` keeps the data loop (refreshing every 60 s, only while active, with `range` taken from the Period or from Focus's chip). It
  calls `STYLES[style](root, quotes, {w, h, u})` again after new data and on a ResizeObserver, at most
  once per frame. It no longer uses fitText: each style sizes its type in vmin, as the prototype does.
- `web/widgets/markets/styles.js` holds the 8 layout functions. Each one returns DOM and registers its
  SVG charts.
- `web/widgets/markets/draw.js` holds the pure helpers: `smooth`, `linePath`, `fitGrid`, `pctSeries`,
  `dayRange` and `tint`, all unit-tested.
- `web/widgets/widgets.css` gets the styles' classes, under `.mk-*`.
- Tests:
  - `markets.test.js`: fitGrid at the six prototype sizes, pctSeries with a null previousClose, the
    dayRange positions, and one test per style checking that it renders at 2×1, 3×2, 4×4, 9×2 and 12×8
    with nothing wider than its cell (jsdom has no layout, so the size checks use the computed
    breakpoints).
  - `model.test.js`: choice coercion.
  - `widgets.test.js`: accepts `choice` with options.
- `docs/PLAN.md` (widget contract) mentions the `choice` type.
- App: `Markets.kt` takes the range (an enum of the four ranges with URL parameters and cache time), keys its cache by symbol and range, and thins long series. `App.kt` (where `markets.quotes` reads its params) passes `range` on. Tests in `MarketsTest`: the URL for each range, an unknown range falling back to 1d, the cache key per range and the thinning to 300 points with the last point kept. A regression test pins the period change to `chartPreviousClose`: that behaviour already exists.

## Left to the builder

The exact type sizes in vmin can be tuned on the tablet, as long as the prototype's look holds. The same
goes for the thumbnails' scale and the order of the 8 styles in the picker (the prototype's order by
default).

## Risks

- **Weight:** 8 iframes for the thumbnails. A deferred M7 minor already found the gallery's 11 iframes
  heavy. If the editor stutters, the fallback is thumbnails drawn once at 4×4, which are cheaper.
- **Real data:** symbols with few points (a series that only just opened) or a flat line. `linePath`
  must handle 0, 1 and constant series, as `sparklinePoints` does today.

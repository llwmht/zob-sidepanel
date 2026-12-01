# M10 Weather Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Weather widget gets 14 selectable styles that adapt to any cell, fed by a richer Open-Meteo
request and, for two styles, its air quality API.

**Architecture:**
- **Model:** a pure `parseWeather(forecast, air, nowMs)` turns the raw responses into one model object.
- **Styles:** 14 pure functions in `web/widgets/weather/styles.js`, built like Markets' and PC stats'
  (an HTML string plus SVG chart callbacks), on the shared `web/widgets/draw.js`.
- **Widget:** `widget.js` fetches, keeps the raw responses, and re-parses and renders every minute.
- **Editor:** the existing style picker is reused. In `frame.html?mini` the widget renders built-in
  sample responses instead of calling the network.

**Tech Stack:** Vanilla ES modules, `node --test`, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-m10-weather-styles-design.md`

**Visual reference:** `C:\Projects\zob-sidepanel\protos\liquid-glass\weather.html` (outside git, approved).
- Port its `STYLES` (Now … Air), its icon drawing (`icInner`, `CLOUD`, `sunG`, `moonG`, `cloudG`) and
  its colour helpers (`tempCol`, `heatCol`).
- Leave its sample constants (`NOW`, `HRS`, `DAYS` …), nav and glass behind. The styles read the model
  instead.
- Opened in a browser that is not 16:10, it wraps itself in a 1280×800 frame. Read the source, not the
  screenshot.

## Global Constraints

- English everywhere. Commits are in the owner's name, with no Co-Authored-By line or AI signature. Keep
  each file's line endings as they are.
- No new npm, Gradle or NuGet dependency.
- **Text:** text never goes below 2vmin, and weights are 300–600 only. Nothing clips or overlaps from 2×1
  to 12×8. Size text with `textW` from `web/widgets/draw.js` (M9) instead of fixed widths.
- **Escaping:** the widget's `label` reaches the HTML escaped (`esc` from `web/widgets/draw.js`).
- **Style setting:**
  - `style` is a `choice` with `preview: true`, default `now`.
  - Its options, in order: `now` Now, `hourly` Hourly, `week` Week, `rain` Rain, `sun` Sun, `details`
    Details, `hero` Hero, `compact` Compact, `band` Band, `heatmap` Heatmap, `clock` Clock, `wind` Wind,
    `yesterday` Yesterday, `air` Air.
  - `label`, `latitude` and `longitude` stay. The description becomes "Today, the hours and the week
    ahead".
- **Colours:**
  - Temperature: `tempCol` and `heatCol` as in the prototype.
  - Rain `#64d2ff`, sun `#ffd60a`, wind `#5ac8fa`.
  - Air bands: Good `#30d158` (0–20), Fair `#a3e35a` (20–40), Moderate `#ffd60a` (40–60), Poor `#ff9f0a`
    (60–80), Very poor `#ff453a` (80+).
- **Requests:**
  - The forecast is refreshed every 15 min, and retried 2 min after a failure.
  - The air request is sent only when the style is `air` or `details`, on the same timer.
  - Nothing is fetched while `ctx.active()` is false, and nothing at all when `ctx.mini` is true.
- **States:** "Set a location in the editor" (no latitude or longitude) and "Weather unavailable" (the
  forecast failed with no data yet) stay as today. A failed air request: Air shows "Air quality
  unavailable", and Details leaves out its air tile.
- **Missing values:** a null field shows "—". A chart with no data is left out.

## Review Focus

1. **Midnight and day boundaries:**
   - At 23:50 the 24 hours cross into tomorrow, and labels and icons must follow the hourly data, not the
     clock.
   - At 00:05 `hours[0]` is the 00:00 hour of today.
   - Pinned in Task 2 (`parse at 23:50`, `parse at 00:05`).
2. **No 15-minute data** (`minutely_15` missing or all null, as outside Europe and North America): Rain
   falls back to the hourly data and says something true. Pinned in Task 2 (`min15 null`) and Task 3
   (`rainSummary without min15`).
3. **Polar day or night** (sunrise and sunset null): Sun shows "—" and no arc, and does not throw.
   Pinned in Task 3 (`sun with no sunrise`).
4. **Below zero:** "−3°" with the real minus sign, and the heat scale stays in range. Pinned in Task 3
   (`negative temperatures`).
5. **Stale data:** two hours without a successful refresh (network down). Re-parsing at the later
   `nowMs` slides `hours` forward. Running past the end of the data gives a shorter `hours`, not NaN.
   Pinned in Task 2 (`parse past the data`).

---

## File map

| File | Responsibility |
|---|---|
| `web/widgets/weather/weather-codes.js` (modify) | WMO code → `{text, icon, kind}`, `kind` from code and `isDay` |
| `web/widgets/weather/icons.js` (create) | `wxIcon(kind, px)` HTML, `wxIconAt(kind, x, y, px)` inside an SVG |
| `web/widgets/weather/model.js` (create) | `forecastUrl`, `airUrl`, `parseWeather` |
| `web/widgets/weather/sample.js` (create) | `SAMPLE_FORECAST`, `SAMPLE_AIR`, `SAMPLE_NOW` raw responses built from the prototype's numbers |
| `web/widgets/weather/styles.js` (create) | `STYLES`, `STYLE_NAMES`, `rainSummary`, `skyOf` |
| `web/widgets/weather/widget.js` (rewrite) | fetch, timers, re-parse and render |
| `web/widgets/weather/manifest.json` (modify) | `style` choice, description |
| `web/editor/frame.js` (modify) | `mini: true` in the widget context |
| `web/widgets/widgets.css` (modify) | `.wx-*` rules for the new layouts; old unused ones removed |
| `docs/device-checks.md` (modify) | M10 section |
| `tests/web/weather-codes.test.js`, `weather-model.test.js`, `weather-styles.test.js` | node tests |

---

### Task 1: Icon kinds and colour icons

**Files:**
- Modify: `web/widgets/weather/weather-codes.js`
- Create: `web/widgets/weather/icons.js`
- Test: `tests/web/weather-codes.test.js`

**Interfaces:**
- Produces: `describeCode(code, isDay = true) → {text, icon, kind}`. `text` and `icon` are unchanged.
  `kind` is one of `KINDS`.
- Produces: `export const KINDS = ['sun','night','partly','partly-night','cloud','fog','drizzle','rain','sleet','snow','storm']`.
- Produces: `wxIcon(kind, px) → string` (an `<svg>` element) and `wxIconAt(kind, x, y, px) → string`
  (a nested `<svg x y width height viewBox="0 0 64 64">`). An unknown kind draws `cloud`.

- [ ] **Step 1: Add failing tests** to `tests/web/weather-codes.test.js`:

```js
test('kind follows the code and day or night', () => {
  const k = (c, d) => describeCode(c, d).kind;
  assert.equal(k(0, true), 'sun'); assert.equal(k(0, false), 'night');
  assert.equal(k(2, true), 'partly'); assert.equal(k(1, false), 'partly-night');
  assert.equal(k(3), 'cloud'); assert.equal(k(45), 'fog'); assert.equal(k(55), 'drizzle');
  assert.equal(k(63), 'rain'); assert.equal(k(81), 'rain'); assert.equal(k(67), 'sleet');
  assert.equal(k(75), 'snow'); assert.equal(k(86), 'snow'); assert.equal(k(96), 'storm'); assert.equal(k(1234), 'cloud');
});
test('every kind draws an svg with no NaN', async () => {
  const { wxIcon, wxIconAt } = await import('../../web/widgets/weather/icons.js');
  for (const kind of KINDS) {
    assert.match(wxIcon(kind, 40), /^<svg[^>]*width="40"/);
    assert.doesNotMatch(wxIcon(kind, 40) + wxIconAt(kind, 1, 2, 30), /NaN|undefined/);
  }
});
```

- [ ] **Step 2:** Run `node --test tests/web/weather-codes.test.js`. Expected: FAIL (`kind` undefined).
- [ ] **Step 3: Implement.**
  - Groups: 0 sun/night; 1 and 2 partly/partly-night; 3 cloud; 45 and 48 fog; 51–57 drizzle; 61–65 and
    80–82 rain; 66 and 67 sleet; 71–77, 85 and 86 snow; 95–99 storm.
  - `icons.js` ports the prototype's `icInner`.
  - Draw fog (grey lines under a cloud), drizzle (small drops), sleet (a drop and a flake), snow (flakes
    under a grey cloud), storm (a yellow bolt under a dark cloud) and partly-night (a moon behind a cloud)
    in the same manner.
- [ ] **Step 4:** Run `node --test tests/web/weather-codes.test.js`. Expected: PASS, the old tests included.
- [ ] **Step 5: Commit:** `feat(weather): icon kinds from WMO codes and colour icons`.

### Task 2: Model, URLs and sample responses

**Files:**
- Create: `web/widgets/weather/model.js`, `web/widgets/weather/sample.js`
- Test: `tests/web/weather-model.test.js`

**Interfaces:**
- Consumes: `describeCode(code, isDay)` (Task 1).
- Produces: `forecastUrl(lat, lon) → string` and `airUrl(lat, lon) → string`.
- Produces: `parseWeather(forecast, air, nowMs) → model`. The model has these fields:
  - `place`: `{nowMin, offset}`. `nowMin` is the minutes since midnight at the place. Times use the
    response's `utc_offset_seconds`: the hourly times are local strings, read as UTC plus the offset.
  - `now`: `{t, feels, code, kind, text, isDay, hum, dew, wind, gust, dir, pres, uv, vis}`.
  - `hours`: up to 24 items `{time, hour, label, t, kind, prob, mm, wind, gust, dir, pres}`. They start
    at the hour that holds `nowMs`. `label` is `'HH'`.
  - `yesterday`: numbers, the temperatures 24 h before each item of `hours`, or null where missing.
  - `min15`: 12 numbers in mm/h starting at the quarter that holds `nowMs`, or null when the response has
    no `minutely_15` or only nulls.
  - `days`: 7 items `{date, name, kind, lo, hi, prob}`. `name` is 'Today' or a short English weekday.
    The daily arrays start with yesterday (`past_days=1`), so `days` skips index 0.
  - `sun`: `{rise, set, riseMin, setMin, daylightMin, deltaMin}`. `rise` and `set` are `'HH:MM'` or null.
    `deltaMin` is today's daylight minus yesterday's, rounded.
  - `grid`: 7 arrays of 24 temperatures, today first, from 00:00.
  - `air`: `{aqi, pm2_5, pm10, no2, o3, hours}` (`hours` is the next 24 AQI values), or null when `air` is
    null or lacks `current`.
- Produces: `SAMPLE_FORECAST`, `SAMPLE_AIR` and `SAMPLE_NOW` (ms), shaped like real responses:
  - Paris, Tue 1 Dec 2026 11:40 local, `utc_offset_seconds: 3600`.
  - 8 days of hourly data with `past_days=1`.
  - 12 quarters of `minutely_15` from 11:30.
  - The prototype's values: 6.4°, cloudy, rain from about 12:15 heaviest near 12:45, the 7 days, sunrise
    08:22 and sunset 16:56, AQI 32.

- [ ] **Step 1: Write the failing tests** in `tests/web/weather-model.test.js`:

```js
import { forecastUrl, airUrl, parseWeather } from '../../web/widgets/weather/model.js';
import { SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW } from '../../web/widgets/weather/sample.js';
const m = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW);

test('urls ask for what the styles need', () => {
  const f = forecastUrl(48.85, 2.35);
  for (const s of ['latitude=48.85', 'longitude=2.35', 'past_days=1', 'forecast_days=7', 'forecast_minutely_15=12', 'timezone=auto',
    'apparent_temperature', 'precipitation_probability', 'wind_gusts_10m', 'pressure_msl', 'uv_index', 'visibility', 'is_day', 'sunrise', 'daylight_duration'])
    assert.ok(f.includes(s), s);
  assert.ok(f.startsWith('https://api.open-meteo.com/v1/forecast?'));
  const a = airUrl(48.85, 2.35);
  assert.ok(a.startsWith('https://air-quality-api.open-meteo.com/v1/air-quality?'));
  for (const s of ['european_aqi', 'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'timezone=auto']) assert.ok(a.includes(s), s);
});
test('now, hours from the current hour, yesterday lined up', () => {
  assert.equal(Math.round(m.now.t), 6); assert.equal(m.now.kind, 'cloud');
  assert.equal(m.place.nowMin, 11 * 60 + 40);
  assert.equal(m.hours.length, 24); assert.equal(m.hours[0].label, '11'); assert.equal(m.hours[13].label, '00');
  assert.equal(m.yesterday.length, 24);
});
test('min15 from the current quarter; days skip yesterday; sun; grid; air', () => {
  assert.equal(m.min15.length, 12); assert.ok(Math.max(...m.min15) > 1.5);
  assert.equal(m.days.length, 7); assert.equal(m.days[0].name, 'Today'); assert.equal(m.days[1].name, 'Wed');
  assert.equal(m.sun.rise, '08:22'); assert.equal(m.sun.set, '16:56');
  assert.equal(m.grid.length, 7); assert.equal(m.grid[0].length, 24);
  assert.equal(m.air.aqi, 32); assert.equal(m.air.hours.length, 24);
});
test('min15 null when missing or all null; air null when missing', () => {
  const { minutely_15, ...noMin } = SAMPLE_FORECAST;
  assert.equal(parseWeather(noMin, null, SAMPLE_NOW).min15, null);
  const nulls = { ...SAMPLE_FORECAST, minutely_15: { ...SAMPLE_FORECAST.minutely_15, precipitation: SAMPLE_FORECAST.minutely_15.precipitation.map(() => null) } };
  assert.equal(parseWeather(nulls, null, SAMPLE_NOW).min15, null);
  assert.equal(parseWeather(SAMPLE_FORECAST, null, SAMPLE_NOW).air, null);
});
test('parse at 23:50 and at 00:05', () => {
  const at = (h, mi) => SAMPLE_NOW + ((h - 11) * 60 + (mi - 40)) * 60000;
  const late = parseWeather(SAMPLE_FORECAST, null, at(23, 50));
  assert.equal(late.hours[0].label, '23'); assert.equal(late.hours[1].label, '00');
  const early = parseWeather(SAMPLE_FORECAST, null, at(24, 5));
  assert.equal(early.hours[0].label, '00'); assert.equal(early.days[0].name, 'Today'); assert.equal(early.days[0].date, '2026-12-02');
});
test('parse past the data: shorter hours, no NaN', () => {
  const far = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW + 6.5 * 86400000);
  assert.ok(far.hours.length < 24);
  assert.doesNotMatch(JSON.stringify(far), /NaN/);
});
```

- [ ] **Step 2:** Run `node --test tests/web/weather-model.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `forecastUrl`, `airUrl`, `parseWeather` and the samples.
  - The forecast fields are listed in the spec's Data table. The other parameters: `forecast_days=7`,
    `past_days=1`, `forecast_minutely_15=12`, `timezone=auto`, `wind_speed_unit=kmh`.
  - Air parameters: `current=european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone`, `hourly=european_aqi`,
    `forecast_days=2` and `timezone=auto`.
  - The samples are built in code from small arrays, not pasted as long literals.
- [ ] **Step 4:** Run `node --test tests/web/weather-model.test.js`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(weather): forecast and air model, URLs and sample responses`.

### Task 3: Styles: Now, Hourly, Week, Rain, Sun, Details, Hero, Compact

**Files:**
- Create: `web/widgets/weather/styles.js`
- Test: `tests/web/weather-styles.test.js`

**Interfaces:**
- Consumes: the model (Task 2), `wxIcon` and `wxIconAt` (Task 1), and `esc`, `smooth`, `cells`, `textW`
  and `clamp` from `web/widgets/draw.js`. Read `clamp` where pc-stats takes it from.
- Produces: `STYLES[name](model, {w, h, u}, view) → {html, charts}`, with `view = {label, idPrefix}`.
  - Charts are `<div class="mk-chart" data-c="i">` placeholders, as in Markets, and gradient ids start
    with `view.idPrefix`.
- Produces: `STYLE_NAMES = Object.keys(STYLES)`. The keys follow the manifest order; Task 4 adds the last
  6.
- Produces: `rainSummary(model) → {line1, line2}`. "Wet" means ≥ 0.1 mm/h, or a probability ≥ 50% in
  hourly data. The cases, in this order:
  - `min15` wet now: `Rain stops in N min` (N measured the same way, to the first dry quarter) when it
    ends within the 12 quarters, else
    `Rain for the next 3 hours`.
  - `min15` wet later: `Rain in N min`. N is the minutes from now to the start of the first wet
    quarter, rounded to 5. For example, the quarter starting at 12:00 seen at 11:40 gives `Rain in 20 min`.
  - Hourly wet within 12 h: `Rain likely at HH:00`.
  - Otherwise `No rain in the next 12 hours`.
  - `line2`: `Heaviest around HH:MM · X.X mm/h` when `min15` is wet, else `''`.
- Produces: `skyOf(kind, isDay) → string`, a CSS gradient for Hero. The colours are the builder's, one
  per sky: clear day, clear night, cloud, rain, snow, storm and fog.

- [ ] **Step 1: Write failing tests** in `tests/web/weather-styles.test.js`:

```js
const SIZES = [[2, 1], [3, 2], [4, 4], [3, 4], [6, 2], [9, 2], [8, 4], [12, 8], [2, 8]];
const VIEW = { label: 'Paris', idPrefix: 'w0-' };
const clean = (out, where) => { for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where); };
test('every style at every size renders clean', () => {
  for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](m, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
});
test('the label is escaped', () => {
  for (const s of Object.keys(STYLES)) assert.ok(!STYLES[s](m, boxFor(4, 4), { ...VIEW, label: '<b>x' }).html.includes('<b>x'), s);
});
test('rainSummary', () => {
  assert.deepEqual(rainSummary(m), { line1: 'Rain in 20 min', line2: 'Heaviest around 12:45 · 1.9 mm/h' }); // per the sample
  assert.equal(rainSummary({ ...m, min15: null }).line1, 'Rain likely at 12:00');
  const dry = { ...m, min15: m.min15.map(() => 0), hours: m.hours.map((x) => ({ ...x, prob: 5, mm: 0 })) };
  assert.equal(rainSummary(dry).line1, 'No rain in the next 12 hours');
});
test('sun with no sunrise; negative temperatures', () => {
  const polar = { ...m, sun: { ...m.sun, rise: null, set: null, riseMin: null, setMin: null } };
  for (const [gw, gh] of SIZES) clean(STYLES.sun(polar, boxFor(gw, gh), VIEW), `sun ${gw}x${gh}`);
  const cold = { ...m, now: { ...m.now, t: -3.2 } };
  assert.ok(STYLES.now(cold, boxFor(4, 4), VIEW).html.includes('−3°'));
});
test('missing fields show a dash', () => {
  const bare = { ...m, now: { ...m.now, feels: null, hum: null, uv: null, pres: null, vis: null } };
  for (const s of Object.keys(STYLES)) for (const [gw, gh] of SIZES) clean(STYLES[s](bare, boxFor(gw, gh), VIEW), `${s} ${gw}x${gh}`);
});
```

  - Use `boxFor` from `web/widgets/draw.js`, and `m = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW)`.
  - Fix the expected `rainSummary` strings to the sample built in Task 2 (the first wet quarter and the
    heaviest quarter), then keep them.

- [ ] **Step 2:** Run `node --test tests/web/weather-styles.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the 8 styles by porting the prototype's layouts onto the model.
  - `T(v)` formats with the real minus sign (`−`) and `°`, or `—` for null.
  - Details builds its tiles from the model. The air tile is shown only when `model.air` is set. The
    pressure trend compares `hours[3].pres` with `now.pres`: rising, falling, or steady within 1 hPa.
  - Sun at night draws a moon dot from sunset to the next sunrise.
  - Hero uses `skyOf`.
- [ ] **Step 4:** Run `node --test tests/web/weather-styles.test.js`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(weather): Now, Hourly, Week, Rain, Sun, Details, Hero and Compact styles`.

### Task 4: Styles: Band, Heatmap, Clock, Wind, Yesterday, Air

**Files:**
- Modify: `web/widgets/weather/styles.js`
- Test: `tests/web/weather-styles.test.js`

**Interfaces:**
- Consumes: Task 3's helpers and the model.
- Produces: the 6 remaining styles. `STYLE_NAMES` is now the full 14, in manifest order.

- [ ] **Step 1: Add failing tests:**

```js
test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/weather/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
});
test('Air without air data says so; Details drops its air tile', () => {
  const noAir = { ...m, air: null };
  assert.ok(STYLES.air(noAir, boxFor(4, 4), VIEW).html.includes('Air quality unavailable'));
  assert.ok(!STYLES.details(noAir, boxFor(12, 8), VIEW).html.includes('Air quality'));
});
test('Yesterday says how today compares', () => {
  const html = STYLES.yesterday(m, boxFor(4, 4), VIEW).html;
  assert.match(html, /\d° (colder|warmer) than yesterday|Same as yesterday/);
});
```

  - The manifest test needs Task 5's manifest. This task updates `manifest.json`'s `style` option too,
    since its order is pinned here.
- [ ] **Step 2:** Run `node --test tests/web/weather-styles.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** Band, Heatmap, Clock, Wind, Yesterday and Air from the prototype, on the model.
  - Heatmap reads `grid`, and its now line sits at `place.nowMin`.
  - Clock reads `hours`.
  - Yesterday's sentence compares `now.t` with `yesterday[0]`, rounded. Within 1° it says
    `Same as yesterday`.
  - Add the `style` choice to `manifest.json`, with the description from Global Constraints.
- [ ] **Step 4:** Run `node --test tests/web/*.test.js`. Expected: PASS (all web tests).
- [ ] **Step 5: Commit:** `feat(weather): Band, Heatmap, Clock, Wind, Yesterday and Air styles`.

### Task 5: Widget, editor thumbnails, CSS and docs

**Files:**
- Rewrite: `web/widgets/weather/widget.js`
- Modify: `web/editor/frame.js`, `web/widgets/widgets.css` and `docs/device-checks.md`

**Interfaces:**
- Consumes: `forecastUrl`, `airUrl`, `parseWeather`, the samples, `STYLES` and `STYLE_NAMES`.
- Produces: `mount(cell, ctx)`, as today. `ctx.mini` (a boolean) comes from `frame.js`'s `makeCtx`:
  `mini: mini`.

- [ ] **Step 1: Write the widget**, following `web/widgets/markets/widget.js`:
  - `style` falls back to `now`.
  - Render from `parseWeather(forecast, air, Date.now())`, with charts measured then filled at their
    pixel size.
  - A ResizeObserver re-renders, at most once per frame. A `dead` guard stops work after unmount.
  - A 1-minute timer re-renders, and fetches when the forecast is 15 min old (2 min after a failure),
    only while `ctx.active()`.
  - With `ctx.mini`, it renders the samples at `SAMPLE_NOW` and starts no fetch and no timer.
  - The air request runs only for `air` and `details`, and its failure leaves the forecast shown.
  - It unmounts cleanly: timers, the observer and the frame.
  - `view.idPrefix` is a per-mount counter, as in Markets.
- [ ] **Step 2: Editor:** add `mini` to `makeCtx` in `web/editor/frame.js`.
- [ ] **Step 3: CSS:** add the `.wx-*` rules the styles use. Remove the old `.wx-now`, `.wx-cond`,
  `.wx-days`, `.wx-day`, `.wx-bar`, `.wx-temps`, `.wx-icon`, `.wx-dayicon` and `.wx-text` once nothing
  references them (`grep -rn "wx-" web/`).
- [ ] **Step 4: Docs:** add an M10 section to `docs/device-checks.md`, in the style of M9's:
  1. Each of the 14 styles at 4×4, 9×2 and 3×2: nothing cut or overlapping, readable at two metres.
  2. Rain against the real sky: the countdown and the bars match what happens.
  3. Air with the network on, then with `air-quality-api.open-meteo.com` blocked: Air says "Air quality
     unavailable", the other styles keep working, and Details loses only its air tile.
  4. The editor picker: 14 thumbnails open at once, scroll and pick without lag, and make no weather
     request (the editor's devtools Network tab shows none from the thumbnails).
  5. A place outside Europe (for example Tokyo): Rain still says something true.
- [ ] **Step 5: Verify:**
  - Run `node --test tests/web/*.test.js`. Expected: all pass.
  - Open the editor stub with the sample bridge, as in M9. Add a Weather widget, open the picker, and see
    14 thumbnails. Switch styles on the stage, which shows live data.
- [ ] **Step 6: Commit:** `feat(weather): widget renders the chosen style, sample thumbnails in the editor`.

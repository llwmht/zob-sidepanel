# M10: Weather styles and more weather data

Status: draft for the owner, 2026-12-01.

**Prototype:** `protos/liquid-glass/weather.html` (not in git). The owner kept all 14 styles: Now, Hourly,
Week, Rain, Sun, Details, Hero, Compact, Band, Heatmap, Clock, Wind, Yesterday and Air. Each one is shown
at 4×4, 8×4, 3×4, 6×2, 3×2 and 9×2.

## Intent

Weather is the third widget to get styles, after Markets (M8) and PC stats (M9). The owner picks a style per
instance in the editor, through the picker M8 built, and every style adapts to any cell size or shape.

Today the widget shows only the current temperature and sky, plus 3 days. Open-Meteo, the free service it
already uses with no key, gives much more data. The owner especially liked the styles built around charts.

**Goals**
- Weather gets a `style` setting with live thumbnails (default `now`), drawn by 14 pure style functions, as
  in Markets and PC stats.
- The widget asks Open-Meteo for the extra data the styles need: hourly data, 15-minute rain, 7 days, sun
  times, yesterday, wind, UV, pressure and visibility. It also asks Open-Meteo's air quality API, but only
  for the styles that show air quality.
- The prototype's coloured weather icons replace today's line icons in this widget.

**Non-goals**
- A forecast longer than 7 days.
- Weather alerts and pollen.
- Units other than °C, km/h and hPa.
- Any change to the clock-weather widget or to other widgets.

**Anti-goals**
- Text that clips or overlaps at any size from 2×1 to 12×8. The M9 fit fix, `textW`, applies here too.
- More requests than needed. Today there is one request every 15 minutes. The air request is added only
  when the style needs it.
- Editor thumbnails that call the network. With 14 live thumbnails, every change to a setting would send
  28 requests.

## Data

**Today:** one request to `api.open-meteo.com/v1/forecast` with `current=temperature_2m,weather_code` and
`daily=weather_code,temperature_2m_max,temperature_2m_min`, 4 days, `timezone=auto`, every 15 minutes, and
again 2 minutes after a failure.

**New forecast request:** the same request, with these fields:

| Parameter | Fields | Used by |
|---|---|---|
| `current` | `temperature_2m, apparent_temperature, weather_code, is_day, relative_humidity_2m, dew_point_2m, wind_speed_10m, wind_direction_10m, wind_gusts_10m, pressure_msl, uv_index, visibility` | Now, Details, Hero, Compact, Wind |
| `hourly` | `temperature_2m, weather_code, is_day, precipitation_probability, precipitation, wind_speed_10m, wind_direction_10m, wind_gusts_10m, pressure_msl` | Hourly, Rain, Clock, Wind, Yesterday, Heatmap, Details (pressure trend), Now and Hero (next hours) |
| `minutely_15` | `precipitation` | Rain |
| `daily` | `weather_code, temperature_2m_max, temperature_2m_min, precipitation_probability_max, sunrise, sunset, daylight_duration` | Week, Band, Heatmap (labels), Sun, Compact, Now (high and low) |
| other | `forecast_days=7`, `past_days=1`, `forecast_minutely_15=14` (it starts at the current quarter's own stamp, which the model skips; 14 keeps 12 quarters ahead until the next refresh), `timezone=auto`, `wind_speed_unit=kmh` | |

**Air request:** `air-quality-api.open-meteo.com/v1/air-quality` with `current=european_aqi,pm2_5,pm10,
nitrogen_dioxide,ozone`, `hourly=european_aqi` and `forecast_days=2`. It is sent only while the chosen
style is Air or Details, on the same timer as the forecast request. The forecast is shown without waiting
for it, and the air data is added when it arrives. If it fails, the last air data stays; with none yet, Air
shows "Air quality unavailable" and Details leaves out its air tile. The rest of the widget is not affected.

**Model:** a pure `parseWeather(json, air, now)` turns the responses into one object for the styles:
- `now`: the current values, plus `kind` (the icon) and `text` (the words).
- `hours`: the next 24 hours from the current hour, each with `hour`, `t`, `kind`, `prob`, `mm`, `wind`,
  `gust` and `dir`.
- `yesterday`: the same 24 clock hours one day earlier (from `past_days=1`), lined up with `hours`.
- `grid`: the 7 forecast days, each its 24 hourly temperatures from 00:00, for Heatmap (my call: Heatmap
  starts with today and leaves yesterday out).
- `min15`: the next 12 quarter-hours of precipitation, or null when Open-Meteo has none for the place.
- `days`: 7 days, each with `kind`, `lo`, `hi` and `prob`.
- `sun`: `rise`, `set`, `daylight` and the change from yesterday.
- `air`: `{aqi, pm2_5, pm10, no2, o3, hours}`, or null.

Times are local to the place (`timezone=auto`). "Now" is the request time, moved on by the minutes since
the response, so "Rain in 35 min" stays right between two refreshes.

**Icons:** `weather-codes.js` keeps the WMO groups and maps each one to an icon kind: sun, night, partly,
partly-night, cloud, fog, drizzle, rain, snow, sleet or storm. `is_day` picks between the day and night
icons. A new `weather/icons.js` draws them in colour, as in the prototype. The prototype drew sun, night,
partly, cloud and rain; the builder draws the others in the same manner.

## The 14 styles

The layouts follow the prototype. The code works from the cell's pixel size through `cells({w,h,u})` from
`web/widgets/draw.js`, as in M8 and M9.

**Colours:**
- Temperature runs from cold blue to warm orange, along the same scale the prototype uses (`tempCol`, and
  `heatCol` over a range).
- Rain is `#64d2ff`.
- The sun is `#ffd60a`.
- Wind is `#5ac8fa`.
- The air bands are green, yellow-green, yellow and orange for Good, Fair, Moderate and Poor.

| Style | Layout |
|---|---|
| **Now** (default) | The temperature large, the icon, the sky in words, then feels like with the high and low. When tall, the next 6 hours go along the bottom. In a strip: icon, temperature and words, plus the next hours when wide. |
| **Hourly** | A curve of the temperature over the next 12 or 24 hours (24 from 6 cells wide), coloured by temperature, with a white label every 7.5vmin or more. Under the curve sit the icons, then the rain chance as blue bars. Small cells show the next hours as columns. |
| **Week** | One row per day: name, icon, rain chance (from 30%), low, a bar on the week's scale (a white dot for now on today), and high. In a strip, one column per day. Narrow cells drop the bar and the rain chance. |
| **Rain** | A sentence ("Rain in 35 min", "Rain for the next hour", "No rain in the next 3 hours") and when it is heaviest. Then the next 3 hours in 15-minute bars, and, when roomy, the rain chance for each of the next hours. Without `min15`, it uses the hourly data. |
| **Sun** | The sun on its arc between sunrise and sunset, with the times, the length of the day, the time to sunset and the change from yesterday. At night, a moon dot runs from sunset to the next sunrise. In a strip, the arc sits beside the times. |
| **Details** | Tiles that each fit at least 19vmin: feels like, wind (with compass), humidity, UV (with a scale), air quality (with a scale), pressure (with its 3-hour trend), visibility and sunset. As many as fit, in that order. |
| **Hero** | The cell becomes the sky: a gradient for the weather and the time of day (clear, cloudy, rain, snow, night), a big icon, the place, the time and the temperature. In a strip: icon, temperature and words, plus the rain sentence when wide. |
| **Compact** | Today's widget, tidied: the temperature, the icon and the words, then the next 3 days. In a strip, the 3 days go side by side. |
| **Band** | The week as a chart: the highs and the lows as two curves, the band between them, and their labels. The rain chance shows as bars, with the days and icons along the bottom. 4 days when 3 cells wide or less. |
| **Heatmap** | One square per hour for up to 7 days, coloured by temperature over the week's range, with hours along the top, days down the side, a white line for now, and a legend when tall. Narrow cells use 2-hour squares. |
| **Clock** | The next 24 hours around a dial, each hour coloured by temperature, night hours shaded, rain hours marked on an inner blue arc. Now is at the top, with the temperature in the middle. In a strip, a short summary sits beside the dial ("Rain until 14:00 · Clear tonight, 2° at dawn"). |
| **Wind** | The speed now and the gusts in figures, then the speed over 12 or 24 hours as an area, the gusts dashed, and arrows for the direction. A small cell shows the figures only. |
| **Yesterday** | The next 12 or 24 hours as a solid line against the same clock hours yesterday as a dashed one, with the gap filled. The sentence compares now with the same hour yesterday, rounded ("3° colder than yesterday", "Same as yesterday" within 1°). A small cell shows the temperature and the sentence. |
| **Air** | The European AQI now, in words, then its next 12 or 24 hours over the coloured bands. The PM2.5, PM10, NO₂ and O₃ chips show when roomy. A small cell shows the figures and the worst hour. |

These rules hold for every style:
- **States:** "Set a location in the editor" and "Weather unavailable" stay as today.
- **Missing data:** a field Open-Meteo leaves out (null) shows "—". A chart with no data is left out.
- **Text floor:** text never goes below 2vmin, and weights stay within 300–600.
- **The place:** the widget's `label` (or "Weather") is the title. A style shows it only when it fits on
  one line, as in M9.

## Editor

- **Manifest:**
  - `style` is a `choice` with `preview: true`, default `now`. Its options, with their labels: now (Now),
    hourly (Hourly), week (Week), rain (Rain), sun (Sun), details (Details), hero (Hero), compact (Compact),
    band (Band), heatmap (Heatmap), clock (Clock), wind (Wind), yesterday (Yesterday) and air (Air).
  - `label`, `latitude` and `longitude` stay.
  - The description becomes "Today, the hours and the week ahead".
- **Thumbnails:** in `frame.html?mini`, the weather widget draws from sample data instead of calling
  Open-Meteo. `frame.js` adds `mini: true` to the context it gives widgets; the weather widget reads it and
  uses `sample.js`. The sample data are raw Open-Meteo responses (forecast and air) built from the
  prototype's numbers, with a fixed "now" (my call: built, not recorded, so the tests stay stable). The
  stage (not mini) still calls Open-Meteo.
- **Picker key:** M9's generic key already covers `label`, `latitude` and `longitude`.

## Code shape

- **`web/widgets/weather/model.js`:** `parseWeather` and the URLs (`forecastUrl(lat, lon)` and
  `airUrl(lat, lon)`). The sample responses live in `web/widgets/weather/sample.js`.
- **`web/widgets/weather/styles.js`:** exports `STYLES` and `STYLE_NAMES`, with
  `STYLES[name](model, {w,h,u}, view) → {html, charts}`. `view` is `{label, idPrefix}`.
- **`web/widgets/weather/icons.js`:** `wxIcon(kind, px)` returns the HTML, and `wxIconAt(kind, x, y, px)`
  returns the icon inside a chart's SVG.
- **`web/widgets/weather/widget.js`:**
  - keeps its 15-minute refresh and 2-minute retry, plus the air request when the style needs it;
  - renders the chosen style the way Markets' widget does: `innerHTML` from the style, charts filled at
    their pixel size, re-rendered on resize;
  - re-renders every minute, so that "now" and the countdowns move between refreshes;
  - pauses its timers while `ctx.active()` is false, like Markets (my call).
- **`web/widgets/weather/weather-codes.js`:** gains the icon kinds. `describeCode` keeps its tests.
- **`web/widgets/widgets.css`:** gets `.wx-*` rules for the new layouts. The old `.wx-*` rules go once no
  code uses them.
- **Tests** (node, as in M8 and M9):
  - `parseWeather` on the sample responses: hours from the current hour, yesterday aligned, `min15` null
    when missing, `air` null when missing;
  - every style at every size, with no NaN, "undefined" or "null";
  - the label is escaped;
  - styles with missing fields;
  - `forecastUrl` and `airUrl`.
- **Docs:** `docs/device-checks.md` gets an M10 section:
  - each style on the tablet;
  - the rain countdown against the real sky;
  - Air with the network on and off;
  - the picker staying smooth with 14 thumbnails.

## Left to the builder

- The exact vmin sizes, as long as the prototype's look holds.
- The drawing of the icons the prototype did not draw (fog, drizzle, snow, sleet, storm, partly-night).
- The Hero gradients for each sky.
- The wording of the summaries (Rain, Clock in a strip), in English, short.

## Risks

- **15-minute rain:** Open-Meteo has 15-minute data at high resolution only in Europe and North America.
  Elsewhere the values are interpolated or missing. Rain falls back to hourly data, so it never breaks.
- **Picker with 14 thumbnails:** that is 5 more than PC stats. The thumbnails use the sample data and no
  network. The device check covers how smooth the picker stays.
- **Air quality API:** it is a second host. It could be blocked or slow on its own, so only Air and the
  air tile of Details depend on it.

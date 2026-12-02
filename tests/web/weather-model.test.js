import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastUrl, airUrl, parseWeather } from '../../web/widgets/weather/model.js';
import { SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW } from '../../web/widgets/weather/sample.js';
const m = parseWeather(SAMPLE_FORECAST, SAMPLE_AIR, SAMPLE_NOW);

test('urls ask for what the styles need', () => {
  const f = forecastUrl(48.85, 2.35);
  for (const s of ['latitude=48.85', 'longitude=2.35', 'past_days=1', 'forecast_days=7', 'forecast_minutely_15=14', 'timezone=auto',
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
test('precipitation covers the period after its label', () => {
  assert.deepEqual(m.min15.slice(0, 6), [0, 0, 0.3, 0.9, 1.6, 1.9]);
  const h = SAMPLE_FORECAST.hourly;
  assert.equal(m.hours[1].mm, h.precipitation[h.time.indexOf('2026-12-01T13:00')]);
});
test('min15 has 12 quarters until the next refresh, the live data starting at the current quarter', () => {
  assert.equal(SAMPLE_FORECAST.minutely_15.time[0], '2026-12-01T11:30');
  for (const min of [0, 6, 19]) assert.ok(parseWeather(SAMPLE_FORECAST, null, SAMPLE_NOW + min * 60000).min15.every((v) => v != null), `+${min} min`);
});
test('the chance of rain is over the hour before its stamp, like the mm', () => {
  const h = SAMPLE_FORECAST.hourly;
  assert.equal(m.hours[1].prob, h.precipitation_probability[h.time.indexOf('2026-12-01T13:00')]);
  assert.equal(m.hours[1].prob, 80); assert.equal(m.hours[0].prob, 15); assert.equal(m.hours[4].prob, 15); // the 12:00 to 15:00 shower
});
test('air hourly times without european_aqi: no hours, no throw', () => {
  const air = { ...SAMPLE_AIR, hourly: { time: SAMPLE_AIR.hourly.time } };
  assert.deepEqual(parseWeather(SAMPLE_FORECAST, air, SAMPLE_NOW).air.hours, []);
});
test('min15 null when minutely_15 has times but no precipitation', () => {
  assert.equal(parseWeather({ ...SAMPLE_FORECAST, minutely_15: { time: SAMPLE_FORECAST.minutely_15.time } }, null, SAMPLE_NOW).min15, null);
});
test('visibility in km', () => assert.equal(m.now.vis, 18));
test('rainGrid: each day hour by hour, an hour\'s mm and chance from the entry stamped at its end', () => {
  assert.equal(m.rainGrid.length, 7); assert.equal(m.rainGrid[0].length, 24);
  const H = SAMPLE_FORECAST.hourly, g0 = H.time.indexOf(m.days[0].date + 'T00:00');
  assert.deepEqual(m.rainGrid[0][14], { mm: H.precipitation[g0 + 15], prob: H.precipitation_probability[g0 + 15] });
});

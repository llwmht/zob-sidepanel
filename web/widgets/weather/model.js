// Open-Meteo requests and the pure model the Weather styles draw from.
import { describeCode } from './weather-codes.js';

const CURRENT = 'temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,uv_index,visibility';
const HOURLY = 'temperature_2m,weather_code,is_day,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,daylight_duration';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOUR = 3600000;

export function forecastUrl(lat, lon) {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=${CURRENT}&hourly=${HOURLY}`
    + `&minutely_15=precipitation&daily=${DAILY}&forecast_days=7&past_days=1&forecast_minutely_15=14&timezone=auto&wind_speed_unit=kmh`;
}

export function airUrl(lat, lon) {
  return `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}`
    + '&current=european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone&hourly=european_aqi&forecast_days=2&timezone=auto';
}

// Local 'YYYY-MM-DDTHH:MM' as if it were UTC: compare it with nowMs + offset.
const localMs = (s) => Date.parse(s + 'Z');
const val = (v) => (v == null || Number.isNaN(v) ? null : v);
const at = (arr, i) => val(arr?.[i]);
const hhmm = (s) => (typeof s === 'string' ? s.slice(11, 16) : null);
const minOf = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null);
// Index of the slot of `step` ms that holds `local`, or -1.
const slot = (times, local, step) => (times ?? []).findIndex((t) => { const ms = localMs(t); return ms <= local && local < ms + step; });

export function parseWeather(forecast, air, nowMs) {
  const offset = forecast.utc_offset_seconds ?? 0;
  const local = nowMs + offset * 1000;
  const today = new Date(local).toISOString().slice(0, 10);
  const nowMin = Math.floor((local % 86400000) / 60000);

  const c = forecast.current ?? {};
  const isDay = c.is_day === 1;
  const now = {
    t: val(c.temperature_2m), feels: val(c.apparent_temperature), code: val(c.weather_code),
    ...(({ kind, text }) => ({ kind, text }))(describeCode(c.weather_code, isDay)), isDay,
    hum: val(c.relative_humidity_2m), dew: val(c.dew_point_2m), wind: val(c.wind_speed_10m), gust: val(c.wind_gusts_10m),
    dir: val(c.wind_direction_10m), pres: val(c.pressure_msl), uv: val(c.uv_index),
    vis: c.visibility == null ? null : c.visibility / 1000, // metres to km
  };

  const h = forecast.hourly ?? {};
  const h0 = slot(h.time, local, HOUR);
  const hours = [];
  const yesterday = [];
  for (let i = h0; h0 >= 0 && i < h0 + 24 && i < h.time.length; i++) {
    hours.push({
      time: h.time[i], hour: +h.time[i].slice(11, 13), label: h.time[i].slice(11, 13), t: at(h.temperature_2m, i),
      kind: describeCode(h.weather_code?.[i], h.is_day?.[i] === 1).kind, prob: at(h.precipitation_probability, i + 1),
      mm: at(h.precipitation, i + 1), wind: at(h.wind_speed_10m, i), gust: at(h.wind_gusts_10m, i),
      dir: at(h.wind_direction_10m, i), pres: at(h.pressure_msl, i),
    });
    yesterday.push(i >= 24 ? at(h.temperature_2m, i - 24) : null);
  }

  // Open-Meteo precipitation (and its probability) is over the period BEFORE its stamp, so the current quarter is the
  // entry stamped at its end (and an hour's mm and prob are the entries an hour later). minutely_15 starts at the
  // current quarter's own stamp, so 14 quarters keep 12 ahead until the next refresh. It is mm per quarter; the styles want mm/h.
  const q = forecast.minutely_15;
  const q0 = q?.precipitation ? slot(q.time, local + HOUR / 4, HOUR / 4) : -1;
  const quarters = q0 < 0 ? [] : q.precipitation.slice(q0, q0 + 12).map((v) => (v == null ? null : Math.round(v * 400) / 100));
  const min15 = quarters.some((v) => v != null) ? [...quarters, ...Array(12 - quarters.length).fill(null)] : null;

  const d = forecast.daily ?? {};
  const d0 = (d.time ?? []).indexOf(today);
  const days = d0 < 0 ? [] : d.time.slice(d0, d0 + 7).map((date, k) => ({
    date, name: k === 0 ? 'Today' : DAY_NAMES[new Date(date + 'T00:00Z').getUTCDay()],
    kind: describeCode(d.weather_code?.[d0 + k]).kind, lo: at(d.temperature_2m_min, d0 + k),
    hi: at(d.temperature_2m_max, d0 + k), prob: at(d.precipitation_probability_max, d0 + k),
  }));

  const rise = d0 < 0 ? null : hhmm(d.sunrise?.[d0]);
  const set = d0 < 0 ? null : hhmm(d.sunset?.[d0]);
  const dl = d0 < 0 ? null : at(d.daylight_duration, d0);
  const dlBefore = d0 < 1 ? null : at(d.daylight_duration, d0 - 1);
  const sun = {
    rise, set, riseMin: minOf(rise), setMin: minOf(set), daylightMin: dl == null ? null : Math.round(dl / 60),
    deltaMin: dl == null || dlBefore == null ? null : Math.round((dl - dlBefore) / 60),
  };

  const grid = days.map(({ date }) => {
    const g0 = (h.time ?? []).indexOf(date + 'T00:00');
    return Array.from({ length: 24 }, (_, k) => (g0 < 0 ? null : at(h.temperature_2m, g0 + k)));
  });
  // The same days' rain, hour by hour: mm and chance over each hour (Open-Meteo stamps them at the hour's end).
  const rainGrid = days.map(({ date }) => {
    const g0 = (h.time ?? []).indexOf(date + 'T00:00');
    return Array.from({ length: 24 }, (_, k) => (g0 < 0 ? null : { mm: at(h.precipitation, g0 + k + 1), prob: at(h.precipitation_probability, g0 + k + 1) }));
  });

  let airModel = null;
  if (air?.current) {
    const a = air.current;
    const a0 = slot(air.hourly?.time, nowMs + (air.utc_offset_seconds ?? offset) * 1000, HOUR);
    airModel = {
      aqi: val(a.european_aqi), pm2_5: val(a.pm2_5), pm10: val(a.pm10), no2: val(a.nitrogen_dioxide), o3: val(a.ozone),
      hours: a0 < 0 ? [] : air.hourly.european_aqi?.slice(a0, a0 + 24).map(val) ?? [],
    };
  }

  return { place: { nowMin, offset }, now, hours, yesterday, min15, days, sun, grid, rainGrid, air: airModel };
}

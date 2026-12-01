// Sample Open-Meteo responses for Paris, Tue 1 Dec 2026 11:40 local (UTC+1), shaped like the real ones.
// Values follow the liquid-glass prototype; the hourly series are built from the daily ones.
const OFFSET = 3600;
export const SAMPLE_NOW = Date.UTC(2026, 11, 1, 10, 40);

// Yesterday (Mon 30 Nov), then Tue..Mon: [lo, hi, prob, code].
const DAYS = [[3, 9, 40, 3], [2, 8, 80, 61], [4, 9, 70, 61], [3, 7, 30, 3], [-1, 6, 5, 0], [-2, 5, 0, 0], [1, 7, 20, 2], [3, 10, 65, 61]];
const dates = DAYS.map((_, i) => new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10));
const pad = (n) => String(n).padStart(2, '0');
const clock = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
// Sunrise 08:22 and sunset 16:56 today, one minute later and earlier each following day.
const rise = dates.map((_, i) => 8 * 60 + 21 + i);
const set = dates.map((_, i) => 16 * 60 + 57 - i);
const round1 = (v) => Math.round(v * 10) / 10;

const rainOf = [], probOf = []; // rain and its chance during the hour starting at each stamp
const hourly = { time: [], temperature_2m: [], weather_code: [], is_day: [], precipitation_probability: [], precipitation: [],
  wind_speed_10m: [], wind_direction_10m: [], wind_gusts_10m: [], pressure_msl: [] };
DAYS.forEach(([lo, hi, prob, code], d) => {
  for (let h = 0; h < 24; h++) {
    const n = d * 24 + h;
    const todayRain = d === 1 && h >= 12 && h <= 14; // today's shower, 12:00 to 14:00
    const wet = todayRain || (code === 61 && d !== 1);
    hourly.time.push(`${dates[d]}T${pad(h)}:00`);
    hourly.temperature_2m.push(round1(lo + (hi - lo) * (1 - Math.cos((2 * Math.PI * (h - 3)) / 24)) / 2)); // low at 03h, high at 15h
    hourly.weather_code.push(d === 1 ? (todayRain ? 61 : 3) : code);
    hourly.is_day.push(h * 60 >= rise[d] && h * 60 < set[d] ? 1 : 0);
    probOf.push(d === 1 ? (todayRain ? 80 : 15) : prob);
    rainOf.push(wet ? round1(0.4 + 0.4 * Math.sin(n) + (todayRain ? 0.6 : 0)) : 0);
    const wind = round1(14 + 4 * Math.sin(n / 5));
    hourly.wind_speed_10m.push(wind);
    hourly.wind_gusts_10m.push(round1(wind * 2.3));
    hourly.wind_direction_10m.push(225 + Math.round(20 * Math.sin(n / 7)));
    hourly.pressure_msl.push(round1(1018 + 3 * Math.sin(n / 30)));
  }
});
// Open-Meteo stamps each total and chance at the end of its hour.
hourly.precipitation = [0, ...rainOf.slice(0, -1)];
hourly.precipitation_probability = [probOf[0], ...probOf.slice(0, -1)];

// mm/h for the quarters from 11:30 (prototype), stored as Open-Meteo does: mm per quarter.
const RAIN = [0, 0, 0.3, 0.9, 1.6, 1.9, 1.4, 0.9, 0.5, 0.2, 0, 0];
// Stamped at the end of each quarter: the 11:45 entry is the 11:30 quarter. As live, the first entry is the current
// quarter's own stamp (the quarter before it) and there are 14.
const start = Date.UTC(2026, 11, 1, 11, 30), QUARTERS = [0, ...RAIN, 0];

export const SAMPLE_FORECAST = {
  latitude: 48.86, longitude: 2.34, timezone: 'Europe/Paris', utc_offset_seconds: OFFSET,
  current: {
    time: '2026-12-01T11:30', interval: 900, temperature_2m: 6.4, apparent_temperature: 3, weather_code: 3, is_day: 1,
    relative_humidity_2m: 82, dew_point_2m: 3, wind_speed_10m: 14, wind_direction_10m: 225, wind_gusts_10m: 32,
    pressure_msl: 1018, uv_index: 1, visibility: 18000,
  },
  hourly,
  minutely_15: {
    time: QUARTERS.map((_, i) => new Date(start + i * 900000).toISOString().slice(0, 16)),
    precipitation: QUARTERS.map((v) => v / 4),
  },
  daily: {
    time: dates,
    weather_code: DAYS.map((d) => d[3]),
    temperature_2m_max: DAYS.map((d) => d[1]),
    temperature_2m_min: DAYS.map((d) => d[0]),
    precipitation_probability_max: DAYS.map((d) => d[2]),
    sunrise: dates.map((date, i) => `${date}T${clock(rise[i])}`),
    sunset: dates.map((date, i) => `${date}T${clock(set[i])}`),
    daylight_duration: dates.map((_, i) => (set[i] - rise[i]) * 60),
  },
};

// AQI 32 now; the hourly index runs today and tomorrow from 00:00, as with forecast_days=2.
export const SAMPLE_AIR = {
  latitude: 48.86, longitude: 2.34, timezone: 'Europe/Paris', utc_offset_seconds: OFFSET,
  current: { time: '2026-12-01T11:00', interval: 3600, european_aqi: 32, pm2_5: 8, pm10: 14, nitrogen_dioxide: 21, ozone: 34 },
  hourly: {
    time: hourly.time.slice(24, 72),
    european_aqi: Array.from({ length: 48 }, (_, i) => Math.round(30 + 8 * Math.sin((2 * Math.PI * (i - 5)) / 24))),
  },
};

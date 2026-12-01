/** Pure time helpers for the clock styles: weeks, sun, moon, words, cities, countdown, progress. */

const DAY = 864e5;
const RAD = Math.PI / 180;

export const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
};

// Calendar days via UTC so a daylight-saving hour never shifts the count.
export const dayOfYear = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / DAY);

/**
 * Sunrise and sunset in local minutes (0–1440) for date's local day (NOAA equations, zenith 90.833°); null in polar
 * day or night. offsetMin is the local zone's minutes east of UTC.
 */
export function sunTimes(date, lat, lon, offsetMin = -date.getTimezoneOffset()) {
  const g = (2 * Math.PI / 365) * (dayOfYear(date) - 1);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  if (Math.abs(cosH) > 1) return null;
  const ha = Math.acos(cosH) / RAD;
  const wrap = (m) => ((m % 1440) + 1440) % 1440;
  return { rise: wrap(720 - 4 * (lon + ha) - eqt + offsetMin), set: wrap(720 - 4 * (lon - ha) - eqt + offsetMin) };
}

const SYN = 29.530588;
const MOON_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/** Mean moon phase from a known new moon (2000-01-06 18:14 UTC); toFull and toNew in days. */
export function moonPhase(date) {
  const age = (((date - Date.UTC(2000, 0, 6, 18, 14)) / DAY) % SYN + SYN) % SYN, phase = age / SYN;
  return {
    phase, lit: (1 - Math.cos(2 * Math.PI * phase)) / 2, name: MOON_NAMES[Math.round(phase * 8) % 8],
    toFull: ((1.5 - phase) % 1) * SYN, toNew: ((1 - phase) % 1) * SYN,
  };
}

const ONES = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const NEAR = { 5: 'five', 10: 'ten', 15: 'quarter', 20: 'twenty', 25: 'twenty-five' };

/** The time in words, to the nearest five minutes, as three lines. */
export function inWords(d) {
  const h = d.getHours(), r = Math.round(d.getMinutes() / 5) * 5, hr = (k) => ONES[k % 12];
  if (r === 0 || r === 60) return ["It's", hr(r === 60 ? h + 1 : h), "o'clock"];
  if (r === 30) return ["It's half", 'past', hr(h)];
  return r < 30 ? [`It's ${NEAR[r]}`, 'past', hr(h)] : [`It's ${NEAR[60 - r]}`, 'to', hr(h + 1)];
}

export const CITIES = [
  ['London', 'Europe/London'], ['Paris', 'Europe/Paris'], ['Berlin', 'Europe/Berlin'], ['Madrid', 'Europe/Madrid'],
  ['Rome', 'Europe/Rome'], ['Amsterdam', 'Europe/Amsterdam'], ['Brussels', 'Europe/Brussels'], ['Zurich', 'Europe/Zurich'],
  ['Lisbon', 'Europe/Lisbon'], ['Dublin', 'Europe/Dublin'], ['Stockholm', 'Europe/Stockholm'], ['Athens', 'Europe/Athens'],
  ['Istanbul', 'Europe/Istanbul'], ['Moscow', 'Europe/Moscow'], ['Cairo', 'Africa/Cairo'], ['Johannesburg', 'Africa/Johannesburg'],
  ['Lagos', 'Africa/Lagos'], ['Casablanca', 'Africa/Casablanca'], ['Dubai', 'Asia/Dubai'], ['Mumbai', 'Asia/Kolkata'],
  ['Delhi', 'Asia/Kolkata'], ['Bangkok', 'Asia/Bangkok'], ['Singapore', 'Asia/Singapore'], ['Hong Kong', 'Asia/Hong_Kong'],
  ['Shanghai', 'Asia/Shanghai'], ['Beijing', 'Asia/Shanghai'], ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'],
  ['Sydney', 'Australia/Sydney'], ['Melbourne', 'Australia/Melbourne'], ['Auckland', 'Pacific/Auckland'], ['Honolulu', 'Pacific/Honolulu'],
  ['Los Angeles', 'America/Los_Angeles'], ['San Francisco', 'America/Los_Angeles'], ['Vancouver', 'America/Vancouver'],
  ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'], ['Mexico City', 'America/Mexico_City'], ['Toronto', 'America/Toronto'],
  ['New York', 'America/New_York'], ['Montreal', 'America/Toronto'], ['São Paulo', 'America/Sao_Paulo'], ['Buenos Aires', 'America/Argentina/Buenos_Aires'],
];

/** A city's wall-clock minutes and its calendar-day offset from the local day; null for an unknown name. */
export const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
export function cityTime(name, date) {
  const row = CITIES.find(([n]) => plain(n) === plain(name));
  if (!row) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: row[1], hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map((x) => [x.type, +x.value]));
  const dayOffset = Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / DAY);
  return { name: row[0], minutes: p.hour * 60 + p.minute, dayOffset };
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "YYYY-MM-DD HH:MM" (once) or "Ddd HH:MM" (weekly, local time; passed this week → next week); null if unreadable. */
export function parseCountdown(text, now) {
  const s = String(text ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (m) {
    const [y, mo, d, h, mi] = m.slice(1).map(Number), at = new Date(y, mo - 1, d, h, mi);
    return at.getMonth() === mo - 1 && at.getDate() === d && h < 24 && mi < 60 ? { at, weekly: false } : null;
  }
  m = s.match(/^([a-z]{3})[a-z]*\.? +(\d{1,2}):(\d{2})$/i);
  const dow = m ? WEEKDAYS.indexOf(m[1].toLowerCase()) : -1;
  if (dow < 0 || +m[2] > 23 || +m[3] > 59) return null;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (dow - now.getDay() + 7) % 7, +m[2], +m[3]);
  const minute = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  if (at < minute) at.setDate(at.getDate() + 7);
  return { at, weekly: true };
}

/** How far through the local day, week (Monday first), month and year date is, as 0–1 fractions. */
export function progress(date) {
  const y = date.getFullYear(), mo = date.getMonth(), d = date.getDate(), monday = d - (date.getDay() + 6) % 7;
  const frac = (a, b) => (date - a) / (b - a);
  return {
    day: frac(new Date(y, mo, d), new Date(y, mo, d + 1)),
    week: frac(new Date(y, mo, monday), new Date(y, mo, monday + 7)),
    month: frac(new Date(y, mo, 1), new Date(y, mo + 1, 1)),
    year: frac(new Date(y, 0, 1), new Date(y + 1, 0, 1)),
  };
}

// The battery's state in words and colour, and the time estimate, from the app's `battery` reply {level, charging,
// status, plugged, temperature, health, history}; an older page sends only {level, charging}.

export const GREEN = '#30d158', ORANGE = '#ff9f0a', RED = '#ff453a';
const MIN = 60000;
export const SRC = { ac: 'Plugged in', usb: 'USB', wireless: 'Wireless' };

// The valid points up to now, oldest first.
export const pointsOf = (history, now) => (Array.isArray(history) ? history : [])
  .filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.level) && p.t <= now)
  .sort((a, b) => a.t - b.t);
// The last points with the plugged state of the last one (since the last plug change).
const lastRun = (pts) => {
  let i = pts.length - 1;
  while (i > 0 && (pts[i - 1].plugged || null) === (pts[i].plugged || null)) i--;
  return pts.slice(Math.max(0, i));
};

// The trend over the last 60 minutes since the last plug change, when it spans ≥ 20 minutes and moved ≥ 2 points:
// {rising, minutes} to 100 % rising or to 0 % falling; null otherwise.
function trend(history, now) {
  const run = lastRun(pointsOf(history, now)).filter((p) => p.t >= now - 60 * MIN);
  if (run.length < 2) return null;
  const a = run[0], z = run[run.length - 1], moved = z.level - a.level, span = z.t - a.t;
  if (span < 20 * MIN || Math.abs(moved) < 2) return null;
  const perMin = Math.abs(moved) / (span / MIN);
  return { rising: moved > 0, minutes: Math.round((moved > 0 ? 100 - z.level : z.level) / perMin) };
}

/** Minutes to 0 % (falling) or 100 % (rising) from the recent history, or null without enough of it. */
export const estimate = (history, now) => { const t = trend(history, now); return t ? t.minutes : null; };

// 48 → "48 min", 95 → "1 h 35".
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);

/**
 * The state: kind full / charging / held / plugged / battery, the words, the colour, the time ("" without an
 * estimate) and the level (0-100). Held: plugged with ≥ 30 min of plugged history and the level not risen over the
 * last 30 min (the owner's charge limiter keeps Android saying "charging"); with less history, Android's status.
 */
export function stateOf(b, now) {
  b = b || {};
  const level = Number.isFinite(+b.level) ? Math.max(0, Math.min(100, Math.round(+b.level))) : 0;
  const status = typeof b.status === 'string' ? b.status : b.charging ? 'charging' : 'discharging';
  const src = Object.hasOwn(SRC, b.plugged) ? b.plugged : null, plugged = !!src || status === 'charging' || status === 'full';
  const done = (kind, words, colour = GREEN, time = '') => ({ kind, words, colour, time, level });
  if (status === 'full' || (plugged && level >= 100)) return done('full', 'Plugged in · Full');
  const t = trend(b.history, now);
  if (plugged) {
    const run = lastRun(pointsOf(b.history, now)), base = [...run].reverse().find((p) => p.t <= now - 30 * MIN);
    // A base from before a gap (the app not running) says nothing about the last 30 minutes.
    if (run.length && run[0].plugged && base && base.t >= now - 60 * MIN && level <= base.level) return done('held', 'Plugged in · Held');
    if (status === 'charging') return done('charging', src ? `Charging · ${SRC[src]}` : 'Charging', GREEN, t && t.rising ? `Full in ${dur(t.minutes)}` : '');
    return done('plugged', 'Plugged in');
  }
  const colour = level <= 10 ? RED : level <= 20 ? ORANGE : GREEN;
  return done('battery', level <= 20 ? 'On battery · Low' : 'On battery', colour, t && !t.rising ? `${dur(t.minutes)} left` : '');
}

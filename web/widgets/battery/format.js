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

// The climb going on now: the points where the level went up, back from the latest level change while each change is
// a rise at most 15 min before the next one (a fall, a stall or a gap ends it), after the point it rose from when that
// is at most 15 min before too; [] when the latest change is no rise.
function climb(run) {
  const ups = [];
  let foot = null;
  for (let i = run.length - 1; i > 0; i--) {
    if (run[i].level === run[i - 1].level) continue;
    if (run[i].level < run[i - 1].level || (ups.length && ups[0].t - run[i].t > 15 * MIN)) break;
    ups.unshift(run[i]);
    foot = run[i - 1];
  }
  if (foot && ups[0].t - foot.t <= 15 * MIN) ups.unshift(foot);
  return ups;
}

/**
 * The state: kind full / charging / held / plugged / battery, the words, the colour, the time ("" without an
 * estimate) and the level (0-100). The owner's charge limiter keeps Android saying "charging" while it holds the level
 * at 55-60 %, so plugged and not full is charging only while the level rises: the latest level change since the plug
 * was a rise ≤ 15 min ago. Any other change, or none in ≥ 30 min plugged → held. No change yet, plugged < 30 min or
 * no history → Android's status. "Full in" only from the current climb (≥ 10 min and ≥ 2 points).
 */
export function stateOf(b, now) {
  b = b || {};
  const level = Number.isFinite(+b.level) ? Math.max(0, Math.min(100, Math.round(+b.level))) : 0;
  const status = typeof b.status === 'string' ? b.status : b.charging ? 'charging' : 'discharging';
  const src = Object.prototype.hasOwnProperty.call(SRC, b.plugged) ? b.plugged : null, plugged = !!src || status === 'charging' || status === 'full';
  const done = (kind, words, colour = GREEN, time = '') => ({ kind, words, colour, time, level });
  if (status === 'full' || (plugged && level >= 100)) return done('full', 'Plugged in · Full');
  if (plugged) {
    const run = lastRun(pointsOf(b.history, now)), on = run.length && run[0].plugged ? run : [];
    const ups = climb(on), a = ups[0], z = ups[ups.length - 1];
    const changed = on.some((p, i) => i > 0 && p.level !== on[i - 1].level);
    if (changed ? !(z && z.t >= now - 15 * MIN) : on.length > 0 && on[0].t <= now - 30 * MIN) return done('held', 'Plugged in · Held');
    const rose = z ? z.level - a.level : 0, span = z ? (z.t - a.t) / MIN : 0;
    const time = rose >= 2 && span >= 10 ? `Full in ${dur(Math.round((100 - z.level) * span / rose))}` : '';
    if (status === 'charging') return done('charging', src ? `Charging · ${SRC[src]}` : 'Charging', GREEN, time);
    return done('plugged', 'Plugged in');
  }
  const t = trend(b.history, now), colour = level <= 10 ? RED : level <= 20 ? ORANGE : GREEN;
  return done('battery', level <= 20 ? 'On battery · Low' : 'On battery', colour, t && !t.rising ? `${dur(t.minutes)} left` : '');
}

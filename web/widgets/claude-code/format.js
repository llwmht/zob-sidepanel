// Pure helpers for the Claude Code widget (tested in tests/web/claude-code.test.js).
// Times from the agent are ISO 8601 UTC strings; they are shown in the tablet's local time.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 24 * 3600 * 1000;
const STALE_MS = { probe: 30 * 60 * 1000, hud: 10 * 60 * 1000 }; // tokens: counted locally, never stale

/** Milliseconds → "<1 min", "3 min", "2 h". */
export function formatAge(ms) {
  const min = Math.floor(Math.max(0, ms) / 60000);
  if (min < 1) return '<1 min';
  return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h';
}

/** Sessions waiting for a permission first, the rest keep their order. Returns a new array. */
export function sortSessions(sessions) {
  const ask = (s) => (s.state === 'permission' ? 0 : 1);
  return sessions.map((s, i) => [s, i]).sort((a, b) => ask(a[0]) - ask(b[0]) || a[1] - b[1]).map(([s]) => s);
}

/** One session row: dot colour class, project, state text (+ detail for a permission), age. */
export function sessionLine(s, now) {
  const text = s.state === 'permission' ? 'Permission: ' + (s.tool || 'tool')
    : s.state === 'waiting' ? 'Waiting for you' : 'Working…';
  return {
    dot: s.state === 'permission' || s.state === 'waiting' ? s.state : 'working',
    title: s.project,
    text,
    detail: s.state === 'permission' && s.detail ? s.detail : '',
    age: formatAge(now - Date.parse(s.since)),
  };
}

/**
 * A usage window {percent, resetsAt, stale?} → bar data; "Resets 16:40", or "Resets Mon" when over 24 h away,
 * empty when resetsAt is missing or not a date.
 */
export function usageBar(u, now = Date.now()) {
  const t = typeof u.resetsAt === 'string' ? Date.parse(u.resetsAt) : NaN;
  const at = new Date(t);
  const label = isNaN(t) ? ''
    : t - now > DAY_MS ? 'Resets ' + DAYS[at.getDay()]
    : 'Resets ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
  return { percent: Math.max(0, Math.min(100, Math.round(u.percent))), label, stale: !!u.stale };
}

/** The bars to draw, [name, window]; a window the agent sent as null is left out. */
export function usageWindows(usage) {
  return [['5-hour', usage.fiveHour], ['Week', usage.sevenDay]].filter(([, u]) => u);
}

/** Stale when the agent says so, or the probe answer is over 30 min old, or the claude-hud file over 10 min. */
export function usageStale(usage, now) {
  return usage.stale === true || now - Date.parse(usage.updatedAt) > (Object.prototype.hasOwnProperty.call(STALE_MS, usage.source) ? STALE_MS[usage.source] : Infinity);
}

/** 850 → "850", 12345 → "12 k", 1234567 → "1.2 M". */
export function formatTokens(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n);
}

// Names, short names, colours and notes of the windows Claude reports; others are shown with their key in words.
const LIMITS = {
  five_hour: ['Current session', '5 h', '#d97757', ''],
  seven_day: ['This week', '7 d', '#64d2ff', ''],
  seven_day_overage_included: ['Fable', 'Fable', '#bf5af2', 'Up to 50% of your weekly limit'],
};
const msOrNull = (s) => { const t = typeof s === 'string' ? Date.parse(s) : NaN; return isNaN(t) ? null : t; };

/**
 * The limits to draw, in Claude's order: `windows` when the agent sends them, else `fiveHour` and `sevenDay`
 * (older agents, the hud file); [] for token counts or no usage. resetsAt and updatedAt are ms or null; the colour
 * turns orange at 75 % and red at 90 %; stale is the window's own (the kept Fable value), not the usage's.
 */
export function limits(usage) {
  if (!usage || usage.source === 'tokens') return [];
  const list = Array.isArray(usage.windows) && usage.windows.length ? usage.windows
    : [['five_hour', usage.fiveHour], ['seven_day', usage.sevenDay]].filter(([, w]) => w).map(([key, w]) => ({ key, ...w }));
  return list.filter((w) => w && typeof w.percent === 'number' && Number.isFinite(w.percent)).map((w) => {
    const key = String(w.key || ''), words = key.replace(/_/g, ' ').trim() || 'Limit';
    const [name, short, colour, note] = LIMITS[key] || [words[0].toUpperCase() + words.slice(1), words[0].toUpperCase() + words.slice(1), '#8e8e93', ''];
    const percent = Math.max(0, Math.min(100, Math.round(w.percent)));
    return {
      key, name, short, percent, resetsAt: msOrNull(w.resetsAt), updatedAt: msOrNull(w.updatedAt),
      colour: percent >= 90 ? '#ff453a' : percent >= 75 ? '#ff9f0a' : colour, note, stale: w.stale === true,
    };
  });
}

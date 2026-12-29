// Pure helpers for the Claude Code widget (tested in tests/web/claude-code.test.js).
// Times from the agent are ISO 8601 UTC strings; they are shown in the tablet's local time.

const STALE_MS = { probe: 45 * 60 * 1000, hud: 10 * 60 * 1000 }; // tokens: counted locally, never stale

/** Milliseconds → "<1 min", "3 min", "2 h". */
export function formatAge(ms) {
  const min = Math.floor(Math.max(0, ms) / 60000);
  if (min < 1) return '<1 min';
  return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h';
}

/** Stale when the agent says so, or the probe answer is over 45 min old, or the claude-hud file over 10 min. */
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
  const valid = (list) => list.filter((w) => w && typeof w.percent === 'number' && Number.isFinite(w.percent));
  const fromWindows = valid(Array.isArray(usage.windows) ? usage.windows : []);
  const list = fromWindows.length ? fromWindows
    : valid([['five_hour', usage.fiveHour], ['seven_day', usage.sevenDay]].filter(([, w]) => w).map(([key, w]) => ({ key, ...w })));
  return list.map((w) => {
    const key = String(w.key || ''), words = key.replace(/_/g, ' ').trim() || 'Limit';
    const [name, short, colour, note] = (Object.prototype.hasOwnProperty.call(LIMITS, key) && LIMITS[key]) || [words[0].toUpperCase() + words.slice(1), words[0].toUpperCase() + words.slice(1), '#8e8e93', ''];
    const percent = Math.max(0, Math.min(100, Math.round(w.percent)));
    return {
      key, name, short, percent, resetsAt: msOrNull(w.resetsAt), updatedAt: msOrNull(w.updatedAt),
      colour: percent >= 90 ? '#ff453a' : percent >= 75 ? '#ff9f0a' : colour, note, stale: w.stale === true,
    };
  });
}

/** How long each window lasts, for its pace. */
export const WINDOW_MS = { five_hour: 5 * 3600e3, seven_day: 7 * 86400e3, seven_day_overage_included: 7 * 86400e3 };

/**
 * The pace of a limit of `limits()` over its window, or null without a reset time: the share of the time gone (0–1), the
 * % used at the reset if it goes on like this (over 100: too fast) and the ms until 100 %; null when it cannot tell.
 */
export function pace(limit, durationMs, now) {
  if (limit.resetsAt === null) return null;
  const gone = Math.max(0, Math.min(1, 1 - (limit.resetsAt - now) / durationMs));
  return {
    gone,
    projected: gone ? limit.percent / gone : null,
    hitIn: gone && limit.percent ? (100 - limit.percent) / limit.percent * gone * durationMs : null,
  };
}

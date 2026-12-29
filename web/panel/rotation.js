// Page rotation: each page shows for its own duration; a touch pauses automatic advance; pages whose "Show" rule
// fails are skipped (spec 2026-12-24-conditional-pages).
import { isNight } from './night.js';

/**
 * Whether a page's "Show" rule (layout.js) holds: within its hours, or while the selected computer answers.
 * `pcOnline` null: not known (outside the app, before the first answer), the page shows.
 */
export function ruleHolds(show, date, pcOnline) {
  if (!show) return true;
  if (show.when === 'hours') return isNight(date, show.from, show.to);
  return pcOnline !== false;
}

/** `visible(i)`: whether page i's rule holds now. Only automatic rotation skips a page; next() and prev() reach all. */
export function createRotation({ pages, enabled, pauseAfterTouch, now, visible = () => true }) {
  const count = pages.length;
  let index = 0;
  let pageStart = now();
  let pausedUntil = null;
  let held = false;

  const go = (i) => {
    index = ((i % count) + count) % count;
    pageStart = now();
    return index;
  };

  /** The page rotation shows after the current one: the next whose rule holds; when no page's rule holds, the next. */
  const following = () => {
    for (let k = 1; k < count; k++) if (visible((index + k) % count)) return (index + k) % count;
    return visible(index) ? index : (index + 1) % count;
  };

  return {
    current: () => index,
    next: () => go(index + 1),
    prev: () => go(index - 1),
    /** The page automatic rotation will show within `leadMs`, or null (disabled, a touch pause, not due yet). */
    upcoming(leadMs) {
      if (!enabled || count < 2 || held) return null;
      const t = now();
      if (pausedUntil !== null && t < pausedUntil) return null;
      const endsAt = (pausedUntil ?? pageStart) + pages[index] * 1000;
      if (endsAt - t > leadMs) return null;
      const next = following();
      return next === index ? null : next;
    },
    /** While held (an overlay is open) the page never advances; on release it runs its full duration again. */
    hold(on) {
      if (held && !on) { pageStart = now(); pausedUntil = null; }
      held = on;
    },
    touch() {
      pausedUntil = now() + pauseAfterTouch * 1000;
    },
    /** Advances when the current page has run its duration. Returns true when the page changed. */
    tick() {
      if (held) return false;
      const t = now();
      if (pausedUntil !== null) {
        if (t < pausedUntil) return false;
        pageStart = pausedUntil; // the page runs its full duration again after a pause
        pausedUntil = null;
      }
      if (!enabled || count < 2) return false;
      if (t - pageStart < pages[index] * 1000) return false;
      const next = following();
      if (next === index) { pageStart = t; return false; } // the only page to show runs its duration again
      go(next);
      return true;
    },
  };
}

// Page rotation: each page shows for its own duration; a touch pauses automatic advance.

export function createRotation({ pages, enabled, pauseAfterTouch, now }) {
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
      return endsAt - t <= leadMs ? (index + 1) % count : null;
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
      go(index + 1);
      return true;
    },
  };
}

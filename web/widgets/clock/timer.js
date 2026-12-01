// The Clock's touch timer: an absolute end time while running, the ms left while paused, so it keeps counting while
// its page is hidden and re-renders never reset it. Times are epoch ms.
export function createTimer() {
  let st = 'idle', total = 1500, endsAt = 0, leftMs = 0;
  const run = (now, ms) => { st = 'running'; endsAt = now + ms; };
  const state = (now) => {
    if (st === 'running' && now >= endsAt) st = 'done';
    const left = st === 'running' ? Math.ceil((endsAt - now) / 1000) : st === 'paused' ? Math.ceil(leftMs / 1000) : st === 'done' ? 0 : total;
    return { state: st, total, left, endsAt: st === 'running' ? new Date(endsAt) : null };
  };
  return {
    state,
    /** Start, pause, resume, or (done) back to idle. */
    tap(now) {
      const s = state(now).state;
      if (s === 'idle') run(now, total * 1000);
      else if (s === 'running') { leftMs = endsAt - now; st = 'paused'; }
      else if (s === 'paused') run(now, leftMs);
      else st = 'idle';
    },
    /** A chip: a new length, started at once. */
    pick(minutes, now) { total = minutes * 60; run(now, total * 1000); },
  };
}

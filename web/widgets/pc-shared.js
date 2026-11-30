// Helpers shared by the PC widgets (tested in tests/web/pc-stats.test.js).
import { serialized } from './spotify/format.js';

/** Which screen a widget shows for a `pc.state` answer: loading, a message (offline, nothing paired), or the data. */
export function pcView(state) {
  if (state === null || state === undefined) return { kind: 'loading', message: 'Loading…' };
  if (state.online === false) return { kind: 'message', message: state.error || 'Computer is offline' };
  return { kind: 'ok' };
}

/** Calls `fn` now and every `ms` while `ctx.active()`; never starts a call while one runs. Returns stop(); stop.now() runs one more call under the same rule. */
export function pollWhileActive(ctx, ms, fn) {
  const run = serialized(fn);
  const tick = () => { if (ctx.active()) run(); };
  tick();
  const timer = setInterval(tick, ms);
  const stop = () => clearInterval(timer);
  stop.now = run; // an extra, never-overlapping call (e.g. a refresh after a tap)
  return stop;
}

export function isBridgeUnavailable(e) {
  return !!e && e.message === 'bridge unavailable';
}

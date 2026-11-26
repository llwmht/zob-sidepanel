// Pure helpers for the Spotify widget (tested in tests/web/spotify.test.js).

/** 61000 → "1:01"; an hour or more → "1:02:03". */
export function formatMs(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
}

/** Position now, from the last state fetched at `fetchedAt`: moves only while playing, never past the end. */
export function progressNow(state, fetchedAt, now) {
  if (!state || !state.track) return 0;
  const p = state.progressMs + (state.playing ? now - fetchedAt : 0);
  return Math.min(Math.max(0, p), state.track.durationMs || 0);
}

/** Which screen the widget shows for a state. */
export function view(state) {
  if (!state || !state.connected) return { kind: 'signin', message: (state && state.error) || 'Connect Spotify in Settings on the device' };
  if (!state.track) return { kind: 'idle', message: state.error || 'Nothing playing' };
  return { kind: 'track' };
}

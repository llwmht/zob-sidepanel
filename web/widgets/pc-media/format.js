// Pure helpers for PC Now Playing (tested in tests/web/pc-media-styles.test.js).
import { pcView } from '../pc-shared.js';

/** The Spotify styles' options for a PC player: blue accent, no seeking, nothing to resume from the idle view. */
export const PC_VIEW = { accent: '#64d2ff', seek: false, idleControls: false };

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** pc.state (+ the loaded cover's URL) → the Spotify state the styles draw; null while loading. No shuffle/repeat keys. */
export function asSpotify(state, coverUrl) {
  const v = pcView(state);
  if (v.kind === 'loading') return null;
  if (v.kind === 'message') return { connected: false, error: v.message };
  const m = state.media;
  if (!m) return { connected: true, playing: false, track: null, error: 'Nothing playing on ' + (state.name || 'the PC') };
  const vol = num(m.volume);
  return {
    connected: true, playing: !!m.playing, progressMs: num(m.positionMs) ? m.positionMs : 0,
    canPrevious: !!m.canPrevious, canNext: !!m.canNext,
    track: { id: 'pc:' + (m.coverVersion || m.title || ''), title: m.title || '', artists: m.artist || '', album: m.album || '', imageUrl: coverUrl || null, durationMs: num(m.durationMs) ? m.durationMs : 0 },
    device: { name: m.app || '', type: 'Computer', volumePercent: vol ? m.volume : null, supportsVolume: vol },
  };
}

const knobAngle = (dx, dy) => ((Math.atan2(dy, dx) * 180) / Math.PI - 135 + 720) % 360;

/** A point (dx, dy) from the knob's centre (y down) → volume 0..100: 0 at 135°, 100 at 405°; the gap below snaps to the nearer end. */
export function knobPercent(dx, dy) {
  const a = knobAngle(dx, dy);
  if (a <= 270) return Math.round((a / 270) * 100);
  return a < 315 ? 100 : 0;
}

/**
 * The volume a knob drag sets at (dx, dy) from the centre of a knob w wide, given the value it last set (null: none
 * yet). Within w/4 of the centre (the % label) it sets nothing new, and once a value is set the gap below keeps it
 * rather than jumping between 0 and 100.
 */
export function knobDrag(dx, dy, w, last) {
  if (Math.hypot(dx, dy) < w * 0.25) return last;
  if (last !== null && knobAngle(dx, dy) > 270) return last;
  return knobPercent(dx, dy);
}

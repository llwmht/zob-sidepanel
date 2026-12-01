import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMs, progressNow, view, serialized, nextRepeat, trackKey } from '../../web/widgets/spotify/format.js';

test('durations', () => {
  assert.equal(formatMs(0), '0:00');
  assert.equal(formatMs(61000), '1:01');
  assert.equal(formatMs(3723000), '1:02:03');
  assert.equal(formatMs(-5), '0:00');
});

test('progress advances only while playing, capped at the end', () => {
  const s = { playing: true, progressMs: 1000, track: { durationMs: 5000 } };
  assert.equal(progressNow(s, 0, 2500), 3500);
  assert.equal(progressNow(s, 0, 10000), 5000);
  assert.equal(progressNow({ ...s, playing: false }, 0, 2500), 1000);
  assert.equal(progressNow({ connected: true, track: null, progressMs: 0 }, 0, 2500), 0);
});

test('views', () => {
  assert.deepEqual(view({ connected: false }), { kind: 'signin', message: 'Connect Spotify in Settings on the tablet' });
  assert.deepEqual(view({ connected: false, error: 'Sign in again on the device (Settings)' }),
    { kind: 'signin', message: 'Sign in again on the device (Settings)' });
  assert.deepEqual(view({ connected: true, track: null }), { kind: 'idle', message: 'Nothing playing' });
  assert.deepEqual(view({ connected: true, track: null, error: 'Offline' }), { kind: 'idle', message: 'Offline' });
  assert.deepEqual(view({ connected: true, track: { title: 't' } }), { kind: 'track' });
});

test('before the first reply the widget is loading, not asking to sign in', () => {
  assert.deepEqual(view(null), { kind: 'loading', message: 'Loading…' });
});

test('a refresh asked while one runs runs again right after', async () => {
  let calls = 0;
  let release;
  const refresh = serialized(async () => { calls++; if (calls === 1) await new Promise((r) => { release = r; }); });
  const first = refresh();
  refresh();
  refresh();
  assert.equal(calls, 1);
  release();
  await first;
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls, 2);
});

test('repeat cycles and tracks are told apart without an id', () => {
  assert.deepEqual(['off', 'context', 'track', undefined].map(nextRepeat), ['context', 'track', 'off', 'context']);
  assert.equal(trackKey(null), '');
  assert.equal(trackKey({ id: 'a', uri: 'spotify:track:a', title: 't' }), 'a');
  assert.notEqual(trackKey({ id: null, uri: null, title: 't', artists: 'x' }), trackKey({ id: null, uri: null, title: 't', artists: 'y' }));
});

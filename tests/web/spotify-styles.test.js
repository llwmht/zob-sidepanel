import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES } from '../../web/widgets/spotify/styles.js';
import { sampleBridge } from '../../web/editor/sample-bridge.js';
import { boxFor } from '../../web/widgets/draw.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const S = { ...(await sampleBridge.call('spotify.state')), progressMs: 82000 };
const Q = await sampleBridge.call('spotify.queue');
const R = (await sampleBridge.call('spotify.recent')).map((t, i) => ({ ...t, playedAt: new Date(NOW - [3, 8, 14, 22, 60][i] * 60000).toISOString() }));
const D = await sampleBridge.call('spotify.devices');
const VIEW = { queue: Q, recent: R, devices: D, liked: false, colours: ['#ff6a3d', '#3d1a0f', '#ffd1c2'], reduceMotion: false, idPrefix: 'sp0-', error: null, now: NOW };
const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4], [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const NINE = ['now', 'cover', 'ambient', 'vinyl', 'queue', 'controls', 'mini', 'bars', 'recent'];
const ALL = [...NINE, 'ring', 'cassette', 'poster', 'mosaic', 'devices', 'upNext'];
const JA = 'の夜明けに駆ける星と海'.repeat(11).slice(0, 120);

const STATES = {
  playing: S,
  paused: { ...S, playing: false },
  idle: { ...S, playing: false, track: null },
  noDevice: { ...S, playing: false, track: null, device: null },
  signedOut: { connected: false },
  signedOutError: { connected: false, error: 'Spotify sign-in expired' },
  loading: null,
  bare: { ...S, track: { ...S.track, id: null, uri: null, imageUrl: null, durationMs: 0, album: '' }, device: null, progressMs: undefined },
  japanese: { ...S, track: { ...S.track, title: JA, artists: JA, album: JA } },
  error: { ...S, error: 'Premium required' },
};
const VIEWS = {
  sample: VIEW,
  loading: { ...VIEW, queue: null, recent: null, liked: null, colours: undefined },
  empty: { ...VIEW, queue: [], recent: [], devices: [] },
  reconnect: { ...VIEW, queue: 'reconnect', recent: 'reconnect', liked: null, error: 'reconnect' },
  liked: { ...VIEW, liked: true, reduceMotion: true },
  local: { ...VIEW, queue: Q.map((t) => ({ ...t, id: null, uri: null, imageUrl: null, durationMs: undefined })), recent: R.map((t) => ({ ...t, uri: null, playedAt: 'not a date' })) },
};
const clean = (out, where) => {
  for (const s of [out.html, ...out.charts.map((c) => c(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where);
};

test('the first 9 styles, in the manifest order', () => {
  assert.deepEqual(STYLE_NAMES.slice(0, 9), NINE);
});

test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/spotify/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, ALL);
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.equal(manifest.settings.style.default, 'now');
  assert.equal(manifest.settings.style.preview, true);
  assert.equal(manifest.description, 'Now playing on Spotify, in 15 styles, with controls');
});

test('every style at every size, in every state, renders clean', () => {
  for (const name of ALL) for (const [gw, gh] of SIZES) for (const [sk, s] of Object.entries(STATES)) for (const [vk, v] of Object.entries(VIEWS)) {
    clean(STYLES[name](s, boxFor(gw, gh), v), `${name} ${gw}x${gh} ${sk} ${vk}`);
  }
});

test('titles, artists, albums, device names and list titles are escaped', () => {
  const x = '<b>x';
  const s = { ...S, track: { ...S.track, title: x, artists: x, album: x }, device: { ...S.device, name: x }, error: x };
  const v = { ...VIEW, queue: Q.map((t) => ({ ...t, title: x, artists: x })), recent: R.map((t) => ({ ...t, title: x, artists: x })) };
  for (const name of ALL) for (const [gw, gh] of SIZES) {
    assert.ok(!STYLES[name](s, boxFor(gw, gh), { ...v, devices: D.map((d) => ({ ...d, name: x })) }).html.includes(x), `${name} ${gw}x${gh} devices`);
    assert.ok(!STYLES[name](s, boxFor(gw, gh), v).html.includes(x), `${name} ${gw}x${gh}`);
    assert.ok(!STYLES[name]({ ...s, error: undefined }, boxFor(gw, gh), v).html.includes(x), `${name} ${gw}x${gh}`);
  }
});

test('Recent asks to reconnect; Queue says when it is empty', () => {
  const hint = 'Reconnect Spotify in Settings to see this';
  for (const [gw, gh] of [[4, 4], [3, 2], [12, 8], [2, 3]]) {
    assert.ok(STYLES.recent(S, boxFor(gw, gh), VIEWS.reconnect).html.includes(hint), `recent ${gw}x${gh}`);
    assert.ok(STYLES.queue(S, boxFor(gw, gh), VIEWS.reconnect).html.includes(hint), `queue ${gw}x${gh}`);
    assert.ok(STYLES.queue(S, boxFor(gw, gh), VIEWS.empty).html.includes('Queue is empty'), `queue ${gw}x${gh}`);
  }
  assert.ok(STYLES.recent({ ...S, track: null }, boxFor(4, 4), VIEWS.reconnect).html.includes(hint));
});

test('Queue lists the next tracks, Recent the last ones with when and a tap to play', () => {
  const q = STYLES.queue(S, boxFor(4, 6), VIEW).html;
  assert.ok(q.includes(Q[0].title) && q.includes('Next up'));
  const r = STYLES.recent(S, boxFor(4, 6), VIEW).html;
  assert.ok(r.includes(R[0].title) && r.includes('3 min ago'));
  assert.ok(r.includes(`data-sp="recent:${R[0].uri}"`));
  assert.ok(!STYLES.recent(S, boxFor(4, 6), VIEWS.local).html.includes('data-sp="recent:'));
  // A queued track skips to it: the first is one track forward, the second two.
  assert.ok(q.includes('data-sp="skip:1"') && q.includes('data-sp="skip:2"'));
  assert.ok(STYLES.queue(S, boxFor(6, 2), VIEW).html.includes('data-sp="skip:1"'));
  assert.ok(STYLES.upNext(S, boxFor(6, 4), VIEW).html.includes('data-sp="skip:1"'));
  assert.ok(STYLES.mosaic(S, boxFor(6, 4), VIEW).html.includes('data-sp="skip:1"'));
  // Recent still lists when nothing plays.
  assert.ok(STYLES.recent({ ...S, track: null }, boxFor(4, 6), VIEW).html.includes(R[0].title));
});

test('play or pause, seek and like carry their action', () => {
  for (const name of ALL.filter((n) => n !== 'recent' && n !== 'poster')) {
    assert.match(STYLES[name](S, boxFor(4, 4), VIEW).html, /data-sp="pause"/, name);
    assert.match(STYLES[name]({ ...S, playing: false }, boxFor(4, 4), VIEW).html, /data-sp="play"/, name);
  }
  for (const name of ['now', 'cover', 'ambient', 'vinyl', 'queue', 'mini', 'bars']) assert.match(STYLES[name](S, boxFor(4, 4), VIEW).html, /data-sp="seek"/, name);
  const ctl = STYLES.controls(S, boxFor(4, 4), VIEW).html;
  for (const a of ['previous', 'next', 'shuffle', 'repeat', 'like', 'volume']) assert.match(ctl, new RegExp(`data-sp="${a}"`), a);
  assert.doesNotMatch(STYLES.controls(S, boxFor(4, 4), { ...VIEW, liked: null }).html, /data-sp="like"/);
  assert.doesNotMatch(STYLES.controls({ ...S, device: { ...S.device, supportsVolume: false } }, boxFor(4, 4), VIEW).html, /data-sp="volume"/);
  // Nothing playing: play resumes on the last device; signed out: no controls.
  assert.match(STYLES.now(STATES.idle, boxFor(4, 4), VIEW).html, /data-sp="play"/);
  assert.match(STYLES.now(STATES.idle, boxFor(4, 4), VIEW).html, /Nothing playing/);
  assert.doesNotMatch(STYLES.now(STATES.signedOut, boxFor(4, 4), VIEW).html, /data-sp=/);
});

test('covers are the real image, or a placeholder note', () => {
  const html = STYLES.now(S, boxFor(4, 4), VIEW).html;
  assert.ok(html.includes(`<img src="${S.track.imageUrl.replace(/'/g, '&#39;')}"`));
  const bare = STYLES.now(STATES.bare, boxFor(4, 4), VIEW).html;
  assert.doesNotMatch(bare, /<img/);
  assert.match(bare, /<svg/);
});

test('animations only while playing and motion is allowed', () => {
  assert.match(STYLES.vinyl(S, boxFor(4, 4), VIEW).html, /sp-spin/);
  assert.match(STYLES.bars(S, boxFor(4, 4), VIEW).html, /sp-eq/);
  for (const [s, v] of [[{ ...S, playing: false }, VIEW], [S, { ...VIEW, reduceMotion: true }]]) {
    assert.doesNotMatch(STYLES.vinyl(s, boxFor(4, 4), v).html, /sp-spin/);
    assert.doesNotMatch(STYLES.bars(s, boxFor(4, 4), v).html, /sp-eq/);
  }
});

test('re-renders continue the animations from the clock in view.animMs', () => {
  const delays = (name, animMs) => [...STYLES[name](S, boxFor(4, 4), { ...VIEW, animMs }).html.matchAll(/animation-delay:(-?[\d.]+)s/g)].map((m) => m[1]).join();
  for (const name of ['vinyl', 'cassette', 'bars']) {
    assert.ok(delays(name, 0), name);
    assert.notEqual(delays(name, 0), delays(name, 1700), name);
  }
  assert.match(STYLES.cassette(S, boxFor(4, 4), VIEW).html, /sp-spin/);
  assert.doesNotMatch(STYLES.cassette({ ...S, playing: false }, boxFor(4, 4), VIEW).html, /sp-spin/);
});

test('Devices marks the active device, the others transfer on a tap', () => {
  for (const [gw, gh] of [[4, 4], [6, 2], [12, 8], [5, 1]]) {
    const html = STYLES.devices(S, boxFor(gw, gh), VIEW).html;
    assert.ok(html.includes('Desk speakers'), `${gw}x${gh}`);
    assert.doesNotMatch(html, /data-sp="device:desk"/, `${gw}x${gh}`);
    assert.match(html, /aria-current="true"/, `${gw}x${gh}`);
  }
  const html = STYLES.devices(S, boxFor(4, 6), VIEW).html;
  for (const id of ['blade', 'shield', 'tv']) assert.match(html, new RegExp(`data-sp="device:${id}"`), id);
  assert.match(STYLES.devices(S, boxFor(4, 6), { ...VIEW, devices: [] }).html, /Desk speakers/); // the state's device
  assert.match(STYLES.devices({ ...S, device: null }, boxFor(4, 6), { ...VIEW, devices: [] }).html, /No device found/);
  assert.match(STYLES.devices(STATES.idle, boxFor(4, 6), VIEW).html, /data-sp="device:blade"/); // nothing playing: still a list
});

test('Up next shows the next track, else the current track and why there is none', () => {
  const html = STYLES.upNext(S, boxFor(4, 4), VIEW).html;
  assert.ok(html.includes('Up next') && html.includes(Q[0].title) && html.includes(S.track.title));
  const notes = [[[], 'Queue is empty'], [null, ''], ['reconnect', 'Reconnect Spotify in Settings to see this']];
  for (const [queue, note] of notes) for (const [gw, gh] of [[4, 4], [6, 2], [2, 3]]) {
    const h = STYLES.upNext(S, boxFor(gw, gh), { ...VIEW, queue }).html;
    assert.ok(h.includes(S.track.title) && !h.includes('Up next') && h.includes(note), `${queue} ${gw}x${gh}`);
    if (!note) assert.ok(!h.includes('Queue is empty') && !h.includes('Reconnect'), `loading ${gw}x${gh}`);
  }
});

test('Mosaic without covers: the current track, then the queue note once a list has answered', () => {
  const hint = 'Reconnect Spotify in Settings to see this';
  for (const [gw, gh] of [[8, 4], [4, 4], [3, 2]]) {
    const at = (queue, recent) => STYLES.mosaic(S, boxFor(gw, gh), { ...VIEW, queue, recent }).html;
    assert.ok(!at(null, null).includes('Queue is empty') && at(null, null).includes(S.track.title), `loading ${gw}x${gh}`);
    assert.ok(at([], []).includes('Queue is empty'), `empty ${gw}x${gh}`);
    assert.ok(at([], null).includes('Queue is empty'), `queue empty, recent loading ${gw}x${gh}`);
    assert.ok(at('reconnect', []).includes(hint) && at([], 'reconnect').includes(hint), `reconnect ${gw}x${gh}`);
  }
});

test('Mosaic shows the queue and recent covers, Ring a progress ring', () => {
  const html = STYLES.mosaic(S, boxFor(8, 4), VIEW).html;
  assert.ok((html.match(/<img/g) || []).length >= 4);
  assert.match(STYLES.ring(S, boxFor(4, 4), VIEW).html, /stroke-dasharray/);
});

// The switches a PC player uses (view.accent / seek / idleControls, no shuffle or repeat, canPrevious / canNext, no duration).
const TEN = ['now', 'cover', 'ambient', 'vinyl', 'controls', 'mini', 'bars', 'ring', 'cassette', 'poster'];
const PC_SIZES = [[2, 1], [4, 2], [6, 4], [12, 8]];
const count = (html, re) => (html.match(re) || []).length;
const each = (fn) => { for (const name of TEN) for (const [gw, gh] of PC_SIZES) fn(name, boxFor(gw, gh), `${name} ${gw}x${gh}`); };

test('view.seek === false draws no seek area and no pointer on the bars', () => {
  let on = 0;
  each((name, box, where) => {
    on += count(STYLES[name](S, box, VIEW).html, /data-sp="seek"/g);
    const html = STYLES[name](S, box, { ...VIEW, seek: false }).html;
    assert.equal(count(html, /data-sp="seek"/g), 0, where);
    for (const chunk of html.split('<div').filter((c) => /height:3vmin|min-height:3vmin/.test(c))) assert.doesNotMatch(chunk.split('>')[0], /cursor:pointer/, where);
  });
  assert.ok(on > 0);
});

test('without shuffle and repeat in the state, no such buttons; with them, as before', () => {
  const { shuffle, repeat, ...pc } = S;
  let on = 0;
  each((name, box, where) => {
    const html = STYLES[name](pc, box, VIEW).html;
    assert.equal(count(html, /data-sp="(shuffle|repeat)"/g), 0, where);
    on += count(STYLES[name](S, box, VIEW).html, /data-sp="shuffle"/g);
  });
  assert.ok(on > 0);
});

test('canPrevious / canNext === false dim that button: no data-sp, disabled', () => {
  for (const [key, action] of [['canPrevious', 'previous'], ['canNext', 'next']]) {
    let seen = 0;
    each((name, box, where) => {
      const re = new RegExp(`data-sp="${action}"`, 'g'), was = count(STYLES[name](S, box, VIEW).html, re);
      for (const s of [{ ...S, [key]: true }, { ...S, [key]: undefined }]) assert.equal(count(STYLES[name](s, box, VIEW).html, re), was, where);
      const html = STYLES[name]({ ...S, [key]: false }, box, VIEW).html;
      assert.equal(count(html, re), 0, where);
      if (was) { seen++; assert.match(html, new RegExp(`<button type="button" disabled aria-label="${action === 'next' ? 'Next' : 'Previous'}"[^>]*opacity:\.3`), where); }
    });
    assert.ok(seen > 0, key);
  }
});

test('no duration: "Live" where the times were, never 0:00 / 0:00', () => {
  const live = { ...S, track: { ...S.track, durationMs: 0 }, progressMs: 0 };
  for (const name of ['now', 'ambient', 'bars', 'ring', 'poster']) {
    assert.ok(STYLES[name](live, boxFor(12, 8), VIEW).html.includes('Live'), name);
    assert.ok(!STYLES[name](S, boxFor(12, 8), VIEW).html.includes('Live'), `${name} with a duration`);
  }
  each((name, box, where) => {
    const html = STYLES[name](live, box, VIEW).html;
    assert.doesNotMatch(html, /0:00 \/ 0:00|0:00|−/, where);
    clean(STYLES[name](live, box, VIEW), where);
  });
  assert.ok(STYLES.bars(live, boxFor(6, 2), VIEW).html.includes('Live'));
});

test('view.accent replaces the green in the ten styles, not in Queue or Devices', () => {
  const s = { ...S, shuffle: true, repeat: 'context' }, v = { ...VIEW, liked: true };
  each((name, box, where) => {
    assert.ok(!STYLES[name](s, box, { ...v, accent: '#64d2ff' }).html.includes('#1ed760'), where);
  });
  for (const name of ['now', 'controls', 'mini', 'ring']) {
    assert.ok(STYLES[name](s, boxFor(12, 8), v).html.includes('#1ed760'), `${name} default`);
    assert.ok(STYLES[name](s, boxFor(12, 8), { ...v, accent: '#64d2ff' }).html.includes('#64d2ff'), `${name} accent`);
  }
  assert.ok(STYLES.controls(s, boxFor(12, 8), { ...v, accent: 'red;x' }).html.includes('#1ed760')); // not a colour: the default
  assert.ok(STYLES.devices(s, boxFor(12, 8), { ...v, accent: '#64d2ff' }).html.includes('#1ed760'));
});

test('a Computer device gets the computer icon in the device line', () => {
  const html = (type) => STYLES.controls({ ...S, device: { ...S.device, type } }, boxFor(6, 4), VIEW).html;
  assert.ok(html('Computer').includes('<rect x="3" y="5" width="18" height="11"'));
  assert.ok(!html('Speaker').includes('<rect x="3" y="5" width="18" height="11"'));
});

test('view.idleControls === false: the idle view has no play button', () => {
  each((name, box, where) => {
    assert.match(STYLES[name](STATES.idle, box, VIEW).html, /data-sp="play"/, where);
    assert.doesNotMatch(STYLES[name](STATES.idle, box, { ...VIEW, idleControls: false }).html, /data-sp="play"/, where);
  });
});

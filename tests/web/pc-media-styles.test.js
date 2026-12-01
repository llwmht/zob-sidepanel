import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES } from '../../web/widgets/pc-media/styles.js';
import { asSpotify, knobDrag, knobPercent, PC_VIEW } from '../../web/widgets/pc-media/format.js';
import { boxFor } from '../../web/widgets/draw.js';

const SIZES = [[2, 1], [5, 1], [2, 2], [3, 2], [6, 2], [9, 2], [2, 3], [4, 3], [12, 3], [3, 4], [4, 4], [8, 4], [4, 5], [3, 6], [5, 7], [2, 8], [12, 8]];
const NAMES = ['now', 'cover', 'ambient', 'vinyl', 'controls', 'mini', 'bars', 'ring', 'cassette', 'poster', 'volume', 'source', 'strip'];
const COVER = 'data:image/png;base64,AAAA';
const MEDIA = { app: 'Spotify', title: 'Midnight Avenue', artist: 'Nova Lane', album: 'City Lights', playing: true, positionMs: 83000, durationMs: 214000, canPrevious: true, canNext: true, volume: 64, coverVersion: 'ab12' };
const pc = (media) => ({ online: true, name: 'Desk', ...(media ? { media } : {}) });
const CASES = {
  playing: [pc(MEDIA), COVER],
  live: [pc({ ...MEDIA, app: 'Chrome', title: 'Lo-fi radio', album: '', positionMs: 0, durationMs: 0, canPrevious: false, canNext: false }), COVER],
  paused: [pc({ ...MEDIA, app: 'VLC', playing: false, coverVersion: undefined, canPrevious: false, canNext: false }), null],
  nothing: [pc(null), null],
  offline: [{ online: false, error: 'Desk is offline' }, null],
};
const VIEW = { ...PC_VIEW, colours: null, reduceMotion: false, idPrefix: 'pm0-', error: null };
const withoutVolume = ([state, cover]) => [state.media ? { ...state, media: { ...state.media, volume: undefined } } : state, cover];
const render = (name, [state, cover], gw, gh, view = VIEW) => STYLES[name](asSpotify(state, cover), boxFor(gw, gh), view);
const count = (html, sp) => html.split(`data-sp="${sp}"`).length - 1;

test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/pc-media/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, NAMES);
  assert.deepEqual(manifest.settings.style.options, [['now', 'Now'], ['cover', 'Cover'], ['ambient', 'Ambient'], ['vinyl', 'Vinyl'], ['controls', 'Controls'], ['mini', 'Mini'], ['bars', 'Bars'], ['ring', 'Ring'], ['cassette', 'Cassette'], ['poster', 'Poster'], ['volume', 'Volume'], ['source', 'Source'], ['strip', 'Strip']]);
  assert.equal(manifest.settings.style.default, 'now');
  assert.equal(manifest.settings.style.preview, true);
  assert.equal(manifest.description, 'What your PC is playing, with controls, in 13 styles');
  assert.deepEqual(manifest.defaultSize, { w: 6, h: 4 });
});

test('every style at every size, in every case, with and without volume, renders clean and with no dead controls', () => {
  for (const name of NAMES) for (const [gw, gh] of SIZES) for (const [k, c] of Object.entries(CASES)) for (const [vk, cc] of [['64', c], ['no volume', withoutVolume(c)]]) {
    const where = `${name} ${gw}x${gh} ${k} ${vk}`, out = render(name, cc, gw, gh);
    for (const s of [out.html, ...out.charts.map((f) => f(300, 120))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity|Connect Spotify/, where);
    for (const sp of ['seek', 'shuffle', 'repeat']) assert.equal(count(out.html, sp), 0, `${where} ${sp}`);
    if (k === 'paused' || k === 'live') for (const sp of ['previous', 'next']) assert.equal(count(out.html, sp), 0, `${where} ${sp}`);
    if (k === 'nothing' || k === 'offline') assert.equal(count(out.html, 'play'), 0, `${where} play`);
    if (k === 'live') assert.doesNotMatch(out.html, /0:00 \/ 0:00|−0:00/, where);
    if (vk === 'no volume') { assert.equal(count(out.html, 'knob'), 0, where); assert.doesNotMatch(out.html, /\b64(%|<small)/, where); }
  }
});

test('the PC styles: knob, app, Live, accent', () => {
  for (const [gw, gh] of SIZES) {
    const v = render('volume', CASES.playing, gw, gh).html;
    assert.equal(count(v, 'knob'), 1, `volume ${gw}x${gh}`);
    assert.match(v, /#64d2ff/, `volume ${gw}x${gh}`);
    assert.match(render('volume', withoutVolume(CASES.playing), gw, gh).html, /–/, `volume ${gw}x${gh} no volume`);
    assert.match(render('source', CASES.live, gw, gh).html, /Chrome/, `source ${gw}x${gh}`);
  }
  for (const [gw, gh] of SIZES) {
    assert.equal(count(render('strip', CASES.playing, gw, gh).html, 'pause'), 1, `strip ${gw}x${gh}`);
    if (gh >= 2) assert.equal(count(render('source', CASES.playing, gw, gh).html, 'pause'), 1, `source ${gw}x${gh}`);
  }
  assert.match(render('source', CASES.playing, 4, 4).html, /64%/);
  assert.doesNotMatch(render('source', CASES.playing, 2, 3).html, /64%/); // no room beside the times at 2 wide
  assert.match(render('volume', withoutVolume(CASES.playing), 4, 4).html, /–/);
  assert.match(render('source', CASES.live, 4, 4).html, /Live/);
  assert.match(render('source', CASES.playing, 4, 4).html, /Playing on the PC/);
  assert.match(render('source', CASES.paused, 4, 4).html, /Paused on the PC/);
  assert.match(render('volume', CASES.playing, 4, 4, { ...VIEW, accent: 'red;x' }).html, /#64d2ff/);
  assert.match(render('strip', CASES.playing, 9, 2).html, /data-sp="pause"/);
  assert.match(render('now', CASES.live, 6, 4).html, /Live/);
});

test('Volume, Source and Strip show a failed action (view.error) or the state error in orange, escaped', () => {
  const x = '<b>Failed';
  for (const name of ['volume', 'source', 'strip']) for (const [gw, gh] of [[2, 1], [4, 2], [6, 4], [12, 8]]) {
    for (const html of [render(name, CASES.playing, gw, gh, { ...VIEW, error: x }).html, STYLES[name]({ ...asSpotify(...CASES.playing), error: x }, boxFor(gw, gh), VIEW).html]) {
      assert.ok(html.includes('&lt;b&gt;Failed') && !html.includes(x), `${name} ${gw}x${gh}`);
      assert.match(html, /var\(--orange\)/, `${name} ${gw}x${gh}`);
    }
    assert.doesNotMatch(render(name, CASES.playing, gw, gh).html, /--orange/, `${name} ${gw}x${gh} no error`);
  }
});

test('title, artist, album and app are escaped', () => {
  const x = '<b>x';
  const c = [pc({ ...MEDIA, title: x, artist: x, album: x, app: x }), COVER];
  for (const name of NAMES) for (const [gw, gh] of SIZES) assert.ok(!render(name, c, gw, gh).html.includes(x), `${name} ${gw}x${gh}`);
  assert.ok(!render('now', [{ online: false, error: x }, null], 4, 4).html.includes(x));
});

test('knobPercent: 0 at 135°, 100 at 405°, the gap below snaps to the nearer end', () => {
  const at = (deg) => knobPercent(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));
  assert.equal(at(135), 0);
  assert.equal(at(270), 50);
  assert.equal(at(405), 100);
  assert.equal(at(45), 100);
  assert.equal(at(80), 100);
  assert.equal(at(100), 0);
  assert.ok([0, 100].includes(at(90)));
  assert.equal(at(180), Math.round((45 / 270) * 100));
});

test('knobDrag: the middle sets nothing, and once set the gap below keeps the value', () => {
  const W = 100; // a knob 100 px wide: the dead zone is 25 px round the centre
  assert.equal(knobDrag(0, 0, W, null), null); // a tap on the % label
  assert.equal(knobDrag(0.1, 3, W, null), null); // just below the centre, where knobPercent says 100
  assert.equal(knobDrag(-0.1, 3, W, null), null);
  assert.equal(knobDrag(10, 10, W, 40), 40); // still in the middle: the last value stays
  assert.equal(knobDrag(-40, 0, W, null), knobPercent(-40, 0)); // out to the arc: its value
  assert.equal(knobDrag(-40, 0, W, 10), knobPercent(-40, 0));
  assert.equal(knobDrag(1, 40, W, 3), 3); // the gap after a value near 0: no jump to 100
  assert.equal(knobDrag(-1, 40, W, 97), 97); // and after one near 100: no jump to 0
  assert.equal(knobDrag(10, 40, W, null), 100); // a first touch in the gap snaps to the nearer end
});

test('asSpotify maps the PC media to the Spotify state', () => {
  assert.equal(asSpotify(null), null);
  assert.deepEqual(asSpotify({ online: false, error: 'Pair again (Settings)' }), { connected: false, error: 'Pair again (Settings)' });
  assert.deepEqual(asSpotify({ online: false }), { connected: false, error: 'Computer is offline' });
  assert.deepEqual(asSpotify(pc(null)), { connected: true, playing: false, track: null, error: 'Nothing playing on Desk' });
  assert.equal(asSpotify({ online: true }).error, 'Nothing playing on the PC');
  const s = asSpotify(pc(MEDIA), COVER);
  assert.deepEqual(s, {
    connected: true, playing: true, progressMs: 83000, canPrevious: true, canNext: true,
    track: { id: 'pc:ab12', title: 'Midnight Avenue', artists: 'Nova Lane', album: 'City Lights', imageUrl: COVER, durationMs: 214000 },
    device: { name: 'Spotify', type: 'Computer', volumePercent: 64, supportsVolume: true },
  });
  assert.ok(!('shuffle' in s) && !('repeat' in s));
  const live = asSpotify(CASES.live[0]);
  assert.equal(live.track.durationMs, 0);
  assert.equal(live.track.imageUrl, null);
  assert.equal(live.canPrevious, false);
  const paused = asSpotify(pc({ ...MEDIA, coverVersion: undefined, volume: undefined, canNext: undefined }));
  assert.equal(paused.track.id, 'pc:Midnight Avenue');
  assert.deepEqual(paused.device, { name: 'Spotify', type: 'Computer', volumePercent: null, supportsVolume: false });
  assert.equal(paused.canNext, false);
  assert.deepEqual(PC_VIEW, { accent: '#64d2ff', seek: false, idleControls: false });
});

test('Volume keeps its number on small knobs, and Source shows the cover from 4x4', () => {
  for (const [gw, gh] of [[6, 2], [9, 2], [3, 2]]) {
    const s = asSpotify(...CASES.playing); s.device = { ...s.device, supportsVolume: true, volumePercent: 28 };
    assert.match(STYLES.volume(s, boxFor(gw, gh), VIEW).html, />28[<%]/, `volume ${gw}x${gh}`);
  }
  assert.match(render('source', CASES.playing, 4, 4).html, /<img /);
  assert.doesNotMatch(render('source', CASES.playing, 3, 4).html, /<img /);
});

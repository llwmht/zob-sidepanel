import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLayout, readStored, GRID } from '../../web/panel/layout.js';
import { DEFAULT_LOOK } from '../../web/shared/look.js';

const widget = (over = {}) => ({ id: 'w1', type: 'clock', x: 0, y: 0, w: 4, h: 2, ...over });
const doc = (pages) => JSON.stringify({ schema: 1, pages });

test('grid is 12 by 8', () => {
  assert.deepEqual(GRID, { cols: 12, rows: 8 });
});

test('valid minimal layout gets defaults', () => {
  const { layout, error } = parseLayout(doc([{ id: 'p1', widgets: [widget()] }]));
  assert.equal(error, null);
  assert.equal(layout.pages[0].duration, 30);
  assert.equal(layout.rotation.enabled, true);
  assert.equal(layout.rotation.pauseAfterTouch, 60);
  assert.deepEqual(layout.pages[0].widgets[0].settings, {});
});

test('not JSON', () => {
  assert.deepEqual(parseLayout('{{'), { layout: null, error: 'layout is not valid JSON' });
});

test('wrong schema', () => {
  const { layout, error } = parseLayout(JSON.stringify({ schema: 2, pages: [] }));
  assert.equal(layout, null);
  assert.match(error, /schema/);
});

test('no pages', () => {
  assert.deepEqual(parseLayout(doc([])), { layout: null, error: 'layout has no pages' });
});

test('widget outside the grid names the widget', () => {
  const { layout, error } = parseLayout(doc([{ id: 'p1', widgets: [widget({ id: 'big', x: 10, w: 4 })] }]));
  assert.equal(layout, null);
  assert.match(error, /big/);
});

test('widget below the grid is rejected', () => {
  const { error } = parseLayout(doc([{ id: 'p1', widgets: [widget({ y: 7, h: 2 })] }]));
  assert.match(error, /w1/);
});

test('non-integer size is rejected', () => {
  const { error } = parseLayout(doc([{ id: 'p1', widgets: [widget({ w: 1.5 })] }]));
  assert.match(error, /w1/);
});

test('zero size is rejected', () => {
  const { error } = parseLayout(doc([{ id: 'p1', widgets: [widget({ h: 0 })] }]));
  assert.match(error, /w1/);
});

test('duplicate widget ids in a page are rejected', () => {
  const { error } = parseLayout(doc([{ id: 'p1', widgets: [widget(), widget({ x: 6 })] }]));
  assert.match(error, /duplicate/);
});

test('a page without widgets is rejected', () => {
  assert.match(parseLayout(doc([{}])).error, /no widgets/);
  assert.match(parseLayout(doc([{ id: 'p1', widgets: {} }])).error, /p1 has no widgets/);
  assert.match(parseLayout(doc([{ id: 'p1', widgets: [] }])).error, /p1 has no widgets/);
});

test('rotation settings are checked', () => {
  const page = [{ id: 'p1', widgets: [widget()] }];
  const rot = (rotation) => parseLayout(JSON.stringify({ schema: 1, rotation, pages: page })).layout.rotation;
  assert.deepEqual(rot({ pauseAfterTouch: 'x' }), { enabled: true, pauseAfterTouch: 60 });
  assert.deepEqual(rot({ pauseAfterTouch: -5 }), { enabled: true, pauseAfterTouch: 60 });
  assert.deepEqual(rot({ pauseAfterTouch: 0 }), { enabled: true, pauseAfterTouch: 0 });
  assert.deepEqual(rot({ enabled: 'false' }), { enabled: true, pauseAfterTouch: 60 });
  assert.deepEqual(rot({ enabled: false }), { enabled: false, pauseAfterTouch: 60 });
  assert.deepEqual(rot('nope'), { enabled: true, pauseAfterTouch: 60 });
});

test('short duration is clamped to 5 seconds', () => {
  const { layout } = parseLayout(doc([{ id: 'p1', duration: 2, widgets: [widget()] }]));
  assert.equal(layout.pages[0].duration, 5);
});

test('unknown fields are kept', () => {
  const { layout } = parseLayout(JSON.stringify({ schema: 1, note: 'x', pages: [{ id: 'p1', widgets: [widget({ extra: 1 })] }] }));
  assert.equal(layout.note, 'x');
  assert.equal(layout.pages[0].widgets[0].extra, 1);
});

test('default layout parses', () => {
  const text = readFileSync(new URL('../../web/panel/default-layout.json', import.meta.url), 'utf8');
  assert.equal(parseLayout(text).error, null);
});

test('starter templates parse and have a name', () => {
  for (const name of ['clock', 'clock-weather', 'web-page']) {
    const text = readFileSync(new URL('../../web/panel/templates/' + name + '.json', import.meta.url), 'utf8');
    const r = parseLayout(text);
    assert.equal(r.error, null, name);
    assert.equal(typeof r.layout.name, 'string', name);
  }
});

test('spotify client id is kept when well formed', () => {
  const page = [{ id: 'p1', widgets: [widget()] }];
  const id = (spotify) => parseLayout(JSON.stringify({ schema: 1, pages: page, settings: { spotify } })).layout.settings.spotify.clientId;
  assert.equal(id({ clientId: 'abc123' }), 'abc123');
  assert.equal(id(undefined), '');
  assert.equal(id({ clientId: 'bad id!' }), '');
  assert.equal(id({ clientId: 42 }), '');
  assert.equal(id({ clientId: 'a'.repeat(65) }), '');
});

test('missingLookGetsDefaults', () => {
  const page = [{ id: 'p1', widgets: [widget()] }];
  assert.deepEqual(parseLayout(doc(page)).layout.settings.look, DEFAULT_LOOK);
  const withJunk = JSON.stringify({ schema: 1, pages: page, settings: { look: 'nope' } });
  assert.deepEqual(parseLayout(withJunk).layout.settings.look, DEFAULT_LOOK);
});

test('junkLookClamped', () => {
  const page = [{ id: 'p1', widgets: [widget()] }];
  const look = { wallpaper: { kind: 'image', name: 'nope', seed: -3 },
    glass: { preset: 'weird', refraction: 9, dim: -1, edge: 'x', blur: Infinity }, solid: 'yes' };
  const { layout, error } = parseLayout(JSON.stringify({ schema: 1, pages: page, settings: { look } }));
  assert.equal(error, null);
  const got = layout.settings.look;
  assert.deepEqual(got.wallpaper, { kind: 'image', name: 'strands', seed: 7 });
  assert.equal(got.glass.refraction, 3);
  assert.equal(got.glass.dim, 0);
  assert.equal(got.glass.edge, 32);
  assert.equal(got.glass.blur, 0.8);
  assert.equal(got.glass.preset, 'custom');
  assert.equal(got.solid, false);
});

test('default layout carries the default look', () => {
  const text = readFileSync(new URL('../../web/panel/default-layout.json', import.meta.url), 'utf8');
  assert.deepEqual(JSON.parse(text).settings.look, DEFAULT_LOOK);
});

test('a page keeps its own wallpaper, parsed like the look\'s; none is null', () => {
  const doc = JSON.parse(readFileSync(new URL('../../web/panel/default-layout.json', import.meta.url), 'utf8'));
  doc.pages[0].wallpaper = { kind: 'generated', name: 'mesh', seed: 12 };
  if (doc.pages[1]) doc.pages[1].wallpaper = { name: 'nope', seed: -3 };
  const { layout } = parseLayout(JSON.stringify(doc));
  assert.deepEqual(layout.pages[0].wallpaper, { kind: 'generated', name: 'mesh', seed: 12 });
  if (doc.pages[1]) assert.deepEqual(layout.pages[1].wallpaper, { kind: 'generated', name: 'strands', seed: 7 });
  delete doc.pages[0].wallpaper;
  assert.equal(parseLayout(JSON.stringify(doc)).layout.pages[0].wallpaper, null);
});

test('a page keeps its Show rule; none or a malformed one is null (always shown)', () => {
  const show = (s) => parseLayout(doc([{ id: 'p1', widgets: [widget()], show: s }])).layout.pages[0].show;
  assert.deepEqual(show({ when: 'hours', from: '06:00', to: '12:00', extra: 1 }), { when: 'hours', from: '06:00', to: '12:00' });
  assert.deepEqual(show({ when: 'pc' }), { when: 'pc' });
  assert.equal(parseLayout(doc([{ id: 'p1', widgets: [widget()] }])).layout.pages[0].show, null);
  for (const bad of [null, 'pc', 7, {}, { when: 'always' }, { when: 'moon' }, { when: 'hours' }, { when: 'hours', from: '6:00', to: '12:00' },
    { when: 'hours', from: '06:00', to: '25:00' }, { when: 'hours', from: '08:00', to: '08:00' }]) assert.equal(show(bad), null, JSON.stringify(bad));
});

test('readStored: the saved text, null without one, asked again when the app is slow', async () => {
  const answers = (...list) => { const calls = []; return { calls, call: async (m) => { calls.push(m); const a = list.shift(); if (a instanceof Error) throw a; return a; } }; };
  const slow = new Error('bridge timeout: getLayout');
  const ok = answers('{}'), none = answers(null), late = answers(slow, slow, '{}'), dead = answers(slow, slow, slow, '{}'), outside = answers(new Error('bridge unavailable'), '{}');
  assert.equal(await readStored(ok.call), '{}');
  assert.equal(await readStored(none.call), null);
  assert.equal(await readStored(late.call), '{}');
  await assert.rejects(readStored(dead.call), /bridge timeout/);
  assert.equal(await readStored(outside.call), null);
  assert.deepEqual([ok, none, late, dead, outside].map((a) => a.calls.length), [1, 1, 3, 3, 1]);
});

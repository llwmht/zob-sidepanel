import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICON_NAMES } from '../../web/shared/icons.js';
import { holdState, keyOf, macroIcon, pointInRect } from '../../web/widgets/macros/widget.js';

test('holdState fires at 1000 ms only', () => {
  assert.deepEqual(holdState(0, 0), { progress: 0, fire: false });
  assert.deepEqual(holdState(0, 500), { progress: 0.5, fire: false });
  assert.deepEqual(holdState(0, 999), { progress: 0.999, fire: false });
  assert.deepEqual(holdState(0, 1000), { progress: 1, fire: true });
  assert.deepEqual(holdState(0, 5000), { progress: 1, fire: true });
});

test('macroIconMapsToSet', () => {
  for (const n of ['app', 'web', 'keys', 'lock', 'moon', 'restart', 'power', 'screen', 'mic', 'speaker', 'folder', 'music', 'star', 'nope']) {
    assert.ok(ICON_NAMES.includes(macroIcon(n)), n);
  }
  assert.equal(macroIcon('lock'), 'lock');
  assert.equal(macroIcon('star'), 'star'); // every icon the agent's settings page offers has its own glyph
  assert.equal(macroIcon('nope'), 'keyboard');
  assert.equal(macroIcon('toString'), 'keyboard');
  assert.equal(macroIcon(undefined), 'keyboard');
});

test('pointInRect', () => {
  const r = { left: 10, top: 10, right: 50, bottom: 40 };
  assert.equal(pointInRect(20, 20, r), true);
  assert.equal(pointInRect(51, 20, r), false);
  assert.equal(pointInRect(20, 5, r), false);
});

test('keyOf changes with the macros or the mic only', () => {
  const macros = [{ id: 'a', name: 'A', icon: 'app', kind: 'program', confirm: false }];
  const base = keyOf({ online: true, macros, mic: { muted: false }, cpu: 10 });
  assert.equal(typeof base, 'string');
  assert.equal(keyOf({ online: true, macros: [{ ...macros[0] }], mic: { muted: false }, cpu: 90, media: {} }), base);
  assert.notEqual(keyOf({ online: true, macros, mic: { muted: true } }), base);
  assert.notEqual(keyOf({ online: true, macros: [{ ...macros[0], name: 'B' }], mic: { muted: false } }), base);
  assert.notEqual(keyOf({ online: true, macros: [], mic: { muted: false } }), base);
  for (const s of [null, undefined, {}, { online: false }, { macros: 'x' }, { macros: null, mic: null }]) {
    assert.equal(keyOf(s), keyOf({ macros: [] }));
  }
});

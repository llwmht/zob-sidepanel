import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { WIDGET_TYPES, defaults } from '../../web/dev/widget-list.js';
import { casesFor, verdict, SLOW_MS } from '../../web/dev/selftest-cases.js';

const root = new URL('../../web/widgets/', import.meta.url);

test('web/dev/widget-list.js names every widget folder (add yours there)', () => {
  assert.deepEqual(WIDGET_TYPES, readdirSync(root).filter((n) => statSync(new URL(n, root)).isDirectory()).sort());
});

test('defaults leave out empty values', () => {
  assert.deepEqual(defaults({ settings: { a: { default: 'x' }, b: { default: '' }, c: { default: null }, d: { default: false } } }), { a: 'x', d: false });
});

test('one case per style and size, a size that repeats once', () => {
  const m = { defaultSize: { w: 2, h: 2 }, settings: { style: { default: 'a', options: [['a', 'A'], ['b', 'B']] } } };
  assert.deepEqual(casesFor('t', m).map((c) => [c.settings.style, c.w, c.h]), [['a', 2, 2], ['a', 12, 8], ['b', 2, 2], ['b', 12, 8]]);
  assert.equal(casesFor('t', { settings: {} }).length, 3);
});

test('every style of every widget is covered', () => {
  for (const type of WIDGET_TYPES) {
    const m = JSON.parse(readFileSync(new URL(type + '/manifest.json', root), 'utf8'));
    const styles = m.settings.style.options.map(([v]) => v);
    assert.deepEqual([...new Set(casesFor(type, m).map((c) => c.style))], styles, type);
  }
});

test('verdict: an error first, then an empty cell, then the time', () => {
  const ok = { errors: [], cellError: null, empty: false, ms: 10 };
  assert.equal(verdict(ok).level, 'ok');
  assert.deepEqual(verdict({ ...ok, cellError: 'Widget x failed', errors: ['other'] }), { level: 'error', text: 'Widget x failed' });
  assert.deepEqual(verdict({ ...ok, errors: ['boom'], ms: 9999 }), { level: 'error', text: 'boom' });
  assert.equal(verdict({ ...ok, empty: true }).level, 'error');
  assert.deepEqual(verdict({ ...ok, ms: SLOW_MS + 1 }), { level: 'slow', text: SLOW_MS + 1 + ' ms' });
});

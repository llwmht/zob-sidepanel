import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoReload } from '../../web/widgets/web-page/widget.js';

function setup(t, minutes) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const s = { active: true, reloads: 0, warm: new Set(), show: new Set() };
  const on = (set) => (fn) => { set.add(fn); return () => set.delete(fn); };
  s.stop = autoReload({ active: () => s.active, onWarm: on(s.warm), onShow: on(s.show) }, minutes, () => { s.reloads++; });
  s.pass = (min) => t.mock.timers.tick(min * 60000);
  s.fire = (set) => set.forEach((fn) => fn());
  return s;
}

test('on screen: reloads at every interval', (t) => {
  const s = setup(t, 5);
  s.pass(15);
  assert.equal(s.reloads, 3);
});

test('hidden: no reload, then a single one when the page is about to show', (t) => {
  const s = setup(t, 5);
  s.active = false;
  s.pass(60);
  assert.equal(s.reloads, 0);
  s.fire(s.warm);
  s.fire(s.show);
  assert.equal(s.reloads, 1);
});

test('shown without a warm-up (a swipe, the end of the night): the due reload happens then', (t) => {
  const s = setup(t, 5);
  s.active = false;
  s.pass(5);
  s.fire(s.show);
  assert.equal(s.reloads, 1);
});

test('shown before a reload is due: none', (t) => {
  const s = setup(t, 5);
  s.active = false;
  s.pass(4);
  s.fire(s.warm);
  assert.equal(s.reloads, 0);
});

test('0 never reloads, and stop ends it all', (t) => {
  const never = setup(t, 0);
  never.pass(600);
  assert.equal(never.reloads, 0);
  t.mock.timers.reset();
  const s = setup(t, 5);
  s.stop();
  s.pass(60);
  assert.equal(s.reloads + s.warm.size + s.show.size, 0);
});

test('no onWarm or onShow (editor, preview)', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let n = 0;
  autoReload({ active: () => true }, 1, () => { n++; });
  t.mock.timers.tick(60000);
  assert.equal(n, 1);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRotation } from '../../web/panel/rotation.js';

function setup(pages, opts = {}) {
  let t = 0;
  const r = createRotation({ pages, enabled: true, pauseAfterTouch: 60, now: () => t, ...opts });
  return { r, at: (s) => { t = s * 1000; } };
}

test('advances after the page duration, not before', () => {
  const { r, at } = setup([10, 20]);
  at(9.9); assert.equal(r.tick(), false); assert.equal(r.current(), 0);
  at(10); assert.equal(r.tick(), true); assert.equal(r.current(), 1);
});

test('uses each page\'s own duration and wraps', () => {
  const { r, at } = setup([10, 20]);
  at(10); r.tick();
  at(29); r.tick(); assert.equal(r.current(), 1);
  at(30); r.tick(); assert.equal(r.current(), 0);
});

test('a single page never changes', () => {
  const { r, at } = setup([5]);
  at(100); assert.equal(r.tick(), false); assert.equal(r.current(), 0);
});

test('disabled rotation never auto-advances but next() works', () => {
  const { r, at } = setup([5, 5], { enabled: false });
  at(100); assert.equal(r.tick(), false);
  assert.equal(r.next(), 1);
});

test('touch pauses, then the page runs its full duration', () => {
  const { r, at } = setup([10, 10]);
  at(5); r.touch();
  at(64); assert.equal(r.tick(), false);
  at(65); assert.equal(r.tick(), false); // pause just ended: page timer restarts here
  at(74); assert.equal(r.tick(), false);
  at(75); assert.equal(r.tick(), true); assert.equal(r.current(), 1);
});

test('next and prev wrap and restart the page timer', () => {
  const { r, at } = setup([10, 10, 10]);
  assert.equal(r.prev(), 2);
  at(3); assert.equal(r.next(), 0);
  at(12); assert.equal(r.tick(), false);
  at(13); assert.equal(r.tick(), true);
});

test('upcoming names the next page only within the lead before it shows, and wraps', () => {
  const { r, at } = setup([10, 20]);
  at(4.9); assert.equal(r.upcoming(5000), null);
  at(5); assert.equal(r.upcoming(5000), 1);
  at(10); r.tick();
  at(24); assert.equal(r.upcoming(5000), null);
  at(25); assert.equal(r.upcoming(5000), 0);
});

test('upcoming is null while paused, then follows the page restarted after the pause', () => {
  const { r, at } = setup([10, 10]);
  at(8); r.touch(); // paused until 68
  at(60); assert.equal(r.upcoming(5000), null);
  at(68); assert.equal(r.upcoming(5000), null); // the page runs 10 s again from 68
  at(73); assert.equal(r.upcoming(5000), 1);
});

test('upcoming is null when rotation is disabled or there is one page', () => {
  assert.equal(setup([10, 10], { enabled: false }).r.upcoming(1e9), null);
  assert.equal(setup([10]).r.upcoming(1e9), null);
});

test('hold stops tick and upcoming; release runs the page its full duration again', () => {
  const { r, at } = setup([10, 20]);
  r.hold(true);
  at(100); assert.equal(r.tick(), false); assert.equal(r.upcoming(5000), null); assert.equal(r.current(), 0);
  at(105); r.hold(false);
  at(114); assert.equal(r.tick(), false);
  at(115); assert.equal(r.tick(), true); assert.equal(r.current(), 1);
});

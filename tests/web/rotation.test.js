import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRotation, ruleHolds } from '../../web/panel/rotation.js';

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

// Pages with a "Show" rule: `visible(i)` says whether page i's rule holds now.

test('rotation skips the pages whose rule fails; swipes still reach every page', () => {
  const { r, at } = setup([10, 10, 10], { visible: (i) => i !== 1 });
  at(10); assert.equal(r.tick(), true); assert.equal(r.current(), 2);
  at(20); assert.equal(r.tick(), true); assert.equal(r.current(), 0);
  assert.equal(r.next(), 1);
  assert.equal(r.next(), 2);
  assert.equal(r.prev(), 1);
  at(30); assert.equal(r.tick(), true); assert.equal(r.current(), 2); // a page reached by a swipe runs its duration, then rotation moves on
});

test('upcoming names the next page whose rule holds', () => {
  const { r, at } = setup([10, 10, 10], { visible: (i) => i !== 1 });
  at(5); assert.equal(r.upcoming(5000), 2);
});

test('a rule is read when the page is due, so a page comes back once its rule holds again', () => {
  let on = false;
  const { r, at } = setup([10, 10], { visible: (i) => i === 0 || on });
  at(9); assert.equal(r.upcoming(5000), null);
  at(10); assert.equal(r.tick(), false); assert.equal(r.current(), 0); // the only page to show runs its duration again
  on = true;
  at(14); assert.equal(r.upcoming(5000), null); assert.equal(r.tick(), false);
  at(15); assert.equal(r.upcoming(5000), 1); // so the page coming back is announced ahead, like any other
  at(20); assert.equal(r.tick(), true); assert.equal(r.current(), 1);
});

test('when no page\'s rule holds, every page rotates as if there were no rules', () => {
  const { r, at } = setup([10, 10, 10], { visible: () => false });
  at(5); assert.equal(r.upcoming(5000), 1);
  at(10); assert.equal(r.tick(), true); assert.equal(r.current(), 1);
  at(20); assert.equal(r.tick(), true); assert.equal(r.current(), 2);
});

test('ruleHolds: no rule always holds; hours follow the clock, across midnight too', () => {
  const at = (h, m) => new Date(2026, 11, 24, h, m);
  assert.equal(ruleHolds(null, at(3, 0), false), true);
  const morning = { when: 'hours', from: '06:00', to: '12:00' };
  assert.equal(ruleHolds(morning, at(5, 59), null), false);
  assert.equal(ruleHolds(morning, at(6, 0), null), true);
  assert.equal(ruleHolds(morning, at(12, 0), null), false);
  const evening = { when: 'hours', from: '22:00', to: '02:00' };
  assert.equal(ruleHolds(evening, at(1, 0), null), true);
  assert.equal(ruleHolds(evening, at(12, 0), null), false);
});

test('ruleHolds: a computer page hides only when the computer is known not to answer', () => {
  const d = new Date(2026, 11, 24, 12, 0);
  assert.equal(ruleHolds({ when: 'pc' }, d, true), true);
  assert.equal(ruleHolds({ when: 'pc' }, d, false), false);
  assert.equal(ruleHolds({ when: 'pc' }, d, null), true); // not known (outside the app, before the first answer)
});

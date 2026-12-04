import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOverlay } from '../../web/panel/overlay.js';

function setup() {
  const held = [], changes = [];
  const clock = { t: 0 };
  const kids = [];
  const host = {
    hidden: true,
    appendChild: (e) => { e.parentNode = host; kids.push(e); },
    removeChild: (e) => { e.parentNode = null; kids.splice(kids.indexOf(e), 1); },
  };
  const mk = () => ({ parentNode: null });
  const o = createOverlay({ host, rotation: { hold: (on) => held.push(on) }, onChange: (open) => changes.push(open), now: () => clock.t });
  return { o, host, kids, held, changes, mk, clock };
}

test('open holds rotation and shows the host; close releases and empties it', () => {
  const { o, host, kids, held, changes, mk } = setup();
  const el = mk();
  const close = o.open(el);
  assert.equal(o.isOpen(), true); assert.equal(host.hidden, false); assert.deepEqual(kids, [el]); assert.deepEqual(held, [true]);
  close();
  assert.equal(o.isOpen(), false); assert.equal(host.hidden, true); assert.deepEqual(kids, []); assert.deepEqual(held, [true, false]);
  assert.deepEqual(changes, [true, false]);
});

test('opening a second closes the first; a stale close does nothing', () => {
  const { o, kids, held, mk } = setup();
  const a = mk(), b = mk();
  const closeA = o.open(a);
  o.open(b);
  assert.deepEqual(kids, [b]);
  closeA();
  assert.equal(o.isOpen(), true); assert.deepEqual(kids, [b]);
  assert.equal(held[held.length - 1], true);
  o.close();
  assert.equal(o.isOpen(), false); assert.equal(held[held.length - 1], false);
});

test('close with nothing open is harmless', () => {
  const { o, held } = setup();
  o.close();
  assert.deepEqual(held, []);
});

test('closes by itself after 5 min untouched and releases the rotation; a touch keeps it open', () => {
  const { o, held, clock, mk } = setup();
  o.open(mk());
  clock.t = 4 * 60000; o.touch();
  clock.t = 8 * 60000; o.tick();
  assert.equal(o.isOpen(), true);
  clock.t = 9 * 60000 - 1; o.tick();
  assert.equal(o.isOpen(), true);
  clock.t = 9 * 60000; o.tick();
  assert.equal(o.isOpen(), false); assert.deepEqual(held, [true, false]);
});

test('untouched from opening: closed at 5 min', () => {
  const { o, clock, mk } = setup();
  clock.t = 1000; o.open(mk());
  clock.t = 1000 + 5 * 60000; o.tick();
  assert.equal(o.isOpen(), false);
});

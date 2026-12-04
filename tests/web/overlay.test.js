import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOverlay } from '../../web/panel/overlay.js';

function setup() {
  const held = [], changes = [];
  const kids = [];
  const host = {
    hidden: true,
    appendChild: (e) => { e.parentNode = host; kids.push(e); },
    removeChild: (e) => { e.parentNode = null; kids.splice(kids.indexOf(e), 1); },
  };
  const mk = () => ({ parentNode: null });
  const o = createOverlay({ host, rotation: { hold: (on) => held.push(on) }, onChange: (open) => changes.push(open) });
  return { o, host, kids, held, changes, mk };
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGB, cpuNote } from '../../web/widgets/pc-stats/format.js';
import { pcView, pollWhileActive } from '../../web/widgets/pc-shared.js';

test('formatting', () => {
  assert.equal(formatGB(9.83), '9.8 GB');
  assert.equal(formatGB(16), '16 GB');
});

test('pcView', () => {
  assert.deepEqual(pcView(null), { kind: 'loading', message: 'Loading…' });
  assert.deepEqual(pcView({ online: false, error: 'Desk is offline' }), { kind: 'message', message: 'Desk is offline' });
  assert.equal(pcView({ online: true }).kind, 'ok');
});

test('CPU note', () => {
  assert.equal(cpuNote({ cpu: { note: 'Run as admin' } }), 'Run as admin');
  assert.equal(cpuNote({ cpu: {} }), '');
});

test('pollWhileActive never overlaps calls and skips while inactive', async () => {
  let active = true;
  let running = 0;
  let max = 0;
  let calls = 0;
  const stop = pollWhileActive({ active: () => active }, 5, async () => {
    calls++; running++; max = Math.max(max, running);
    await new Promise((r) => setTimeout(r, 20));
    running--;
  });
  await new Promise((r) => setTimeout(r, 80));
  active = false;
  await new Promise((r) => setTimeout(r, 40));
  const seen = calls;
  await new Promise((r) => setTimeout(r, 60));
  stop();
  assert.equal(max, 1);
  assert.equal(calls, seen);
});

test('stop.now runs a call without overlapping the poll', async () => {
  let running = 0;
  let max = 0;
  const stop = pollWhileActive({ active: () => true }, 1000, async () => {
    running++; max = Math.max(max, running);
    await new Promise((r) => setTimeout(r, 10));
    running--;
  });
  stop.now(); stop.now();
  await new Promise((r) => setTimeout(r, 60));
  stop();
  assert.equal(max, 1);
});

test('pollWhileActive calls once when the hidden page warms up, and stop unsubscribes', async () => {
  let warm = null;
  let calls = 0;
  const stop = pollWhileActive({ active: () => false, onWarm: (fn) => { warm = fn; return () => { warm = null; }; } }, 1000, async () => { calls++; });
  assert.equal(calls, 0);
  warm();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls, 1);
  stop();
  assert.equal(warm, null);
});

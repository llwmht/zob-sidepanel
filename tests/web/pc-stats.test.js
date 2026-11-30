import { test } from 'node:test';
import assert from 'node:assert/strict';
import { level, formatTemp, formatGB, sparkPath, cpuNote } from '../../web/widgets/pc-stats/format.js';
import { pcView, pollWhileActive } from '../../web/widgets/pc-shared.js';

test('temperature levels', () => {
  assert.deepEqual([84, 85, 94, 95].map((v) => level(v, 85)), ['ok', 'warn', 'warn', 'hot']);
  assert.equal(level(null, 85), 'ok');
});

test('formatting', () => {
  assert.equal(formatTemp(null), '—');
  assert.equal(formatTemp(71.6), '72 °C');
  assert.equal(formatGB(9.83), '9.8 GB');
  assert.equal(formatGB(16), '16 GB');
});

test('sparkPath skips nulls and honours a fixed range', () => {
  assert.equal(sparkPath([1, null, 3], 100, 10).match(/[ML]/g).length, 2);
  assert.equal(sparkPath([null], 100, 10), '');
  assert.equal(sparkPath([20, 100], 100, 10, [20, 100]), 'M0,10L100,0');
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

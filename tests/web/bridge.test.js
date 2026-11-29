import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBridge } from '../../web/shared/bridge.js';

function fakePort() {
  const sent = [];
  const port = { postMessage: (m) => sent.push(JSON.parse(m)), onmessage: null };
  const feed = (obj) => port.onmessage({ data: typeof obj === 'string' ? obj : JSON.stringify(obj) });
  return { port, sent, feed };
}

test('resolves with result', async () => {
  const { port, sent, feed } = fakePort();
  const p = createBridge(port).call('a', { x: 1 });
  assert.deepEqual(sent[0], { id: sent[0].id, method: 'a', params: { x: 1 } });
  feed({ id: sent[0].id, result: 7 });
  assert.equal(await p, 7);
});

test('rejects with error', async () => {
  const { port, sent, feed } = fakePort();
  const p = createBridge(port).call('a');
  feed({ id: sent[0].id, error: 'bad' });
  await assert.rejects(p, { message: 'bad' });
});

test('matches replies by id', async () => {
  const { port, sent, feed } = fakePort();
  const b = createBridge(port);
  const p1 = b.call('a');
  const p2 = b.call('b');
  feed({ id: sent[1].id, result: 'two' });
  feed({ id: sent[0].id, result: 'one' });
  assert.equal(await p1, 'one');
  assert.equal(await p2, 'two');
});

test('ignores unknown ids and junk', async () => {
  const { port, sent, feed } = fakePort();
  const p = createBridge(port).call('a');
  assert.doesNotThrow(() => feed('nope'));
  assert.doesNotThrow(() => feed({ id: sent[0].id + 1, result: 1 }));
  let settled = false;
  p.then(() => { settled = true; }, () => { settled = true; });
  await new Promise((r) => setImmediate(r));
  assert.equal(settled, false);
  feed({ id: sent[0].id, result: null }); // settle so the test can end
  await p;
});

test('times out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { port } = fakePort();
  const p = createBridge(port).call('a');
  t.mock.timers.tick(5000);
  await assert.rejects(p, { message: 'bridge timeout: a' });
});

test('a reloaded page does not reuse the old page ids', () => {
  // A late reply meant for the old page must not resolve a call on the new one.
  const a = fakePort();
  const b = fakePort();
  const pa = createBridge(a.port).call('x');
  const pb = createBridge(b.port).call('x');
  assert.notEqual(a.sent[0].id, b.sent[0].id);
  a.feed({ id: a.sent[0].id, result: null });
  b.feed({ id: b.sent[0].id, result: null });
  return Promise.all([pa, pb]);
});

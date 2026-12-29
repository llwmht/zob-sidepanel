import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sampleBridge } from '../../web/editor/sample-bridge.js';
import { pcView } from '../../web/widgets/pc-shared.js';
import { stateOf } from '../../web/widgets/battery/format.js';

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

// Spotify actions go through the widget's act(method) helper, so the grep cannot see them.
const SPOTIFY_ACTIONS = ['spotify.play', 'spotify.pause', 'spotify.next', 'spotify.previous', 'spotify.seek', 'spotify.volume', 'spotify.transfer', 'spotify.shuffle', 'spotify.repeat', 'spotify.addToQueue', 'spotify.like'];

test('sampleBridgeAnswersEveryWidgetCall', async () => {
  const names = new Set(SPOTIFY_ACTIONS);
  for (const p of files('web/widgets').filter((f) => f.endsWith('.js'))) {
    for (const m of readFileSync(p, 'utf8').matchAll(/bridge\.call\(\s*['"]([^'"]+)['"]/g)) names.add(m[1]);
  }
  names.delete('net.fetch'); // it needs a url and reaches the network: tested below with a fake fetch
  assert.ok(names.has('pc.state') && names.has('battery') && names.has('markets.quotes'));
  for (const name of names) {
    await assert.doesNotReject(sampleBridge.call(name, { symbols: ['AAPL'], v: 'a1', id: 'x', type: 'macro' }), name);
  }
  await assert.rejects(sampleBridge.call('nope'));
});

test('sample data has every field the widgets read', async () => {
  const s = await sampleBridge.call('pc.state', { claude: true });
  assert.equal(pcView(s).kind, 'ok');
  assert.equal(typeof s.name, 'string');
  for (const k of ['cpu', 'gpu', 'ram', 'history']) assert.ok(s.stats[k], k);
  assert.equal(typeof s.stats.ram.usedGB, 'number');
  assert.ok(s.stats.history.cpuTemp.length > 10);
  assert.equal(typeof s.media.positionMs, 'number');
  assert.match(s.media.coverVersion, /^[0-9a-f]{1,64}$/);
  assert.ok(s.claude.usage.fiveHour && s.claude.usage.sevenDay);
  assert.ok(Date.parse(s.claude.usage.updatedAt) <= Date.now());
  assert.ok(s.claude.sessions.length > 0);
  assert.ok(s.macros.some((m) => m.kind === 'micToggle'));
  assert.equal(typeof s.mic.muted, 'boolean');
  assert.match(await sampleBridge.call('pc.cover', { v: s.media.coverVersion }), /^data:image\//);
  const sp = await sampleBridge.call('spotify.state');
  assert.equal(sp.connected, true);
  assert.match(sp.track.imageUrl, /^data:image\//);
  const rows = await sampleBridge.call('markets.quotes', { symbols: ['AAPL', 'ZZZ'] });
  assert.deepEqual(rows.map((r) => r.symbol), ['AAPL', 'ZZZ']);
  assert.ok(rows.every((r) => typeof r.price === 'number' && r.series.length > 1));
  const b = await sampleBridge.call('battery');
  assert.ok(b.level >= 0 && b.level <= 100);
  // 24 h, one point per 5 min ending now, with a charge on the mains, and charging over USB now.
  assert.equal(b.history.length, 289);
  assert.ok(Date.now() - b.history.at(-1).t < 1000 && b.history.at(-1).t - b.history[0].t === 24 * 3600000);
  assert.ok(b.history.some((p) => p.plugged === 'ac') && b.history.every((p) => Number.isFinite(p.level)));
  assert.equal(stateOf(b, Date.now()).words, 'Charging · USB');
  assert.ok((await sampleBridge.call('pc.list')).some((c) => c.selected));
  const pcs = await sampleBridge.call('pc.list');
  assert.deepEqual(pcs.map((c) => [c.name, c.online]), [['Desk PC', true], ['Laptop', true], ['Studio', false]]);
  assert.ok(Date.now() - pcs[2].seenAt >= 120 * 60000, 'Studio seen 2 h ago');
});

test('sample PC stats carry cores, clock, network and disks', async () => {
  const { cpu, net, history, disks } = (await sampleBridge.call('pc.state')).stats;
  assert.deepEqual(cpu.cores, [38, 12, 64, 8, 22, 5, 71, 15, 30, 9, 18, 44, 6, 27, 11, 52]);
  assert.equal(cpu.clockGHz, 4.6);
  assert.deepEqual(net, { down: 42.3, up: 3.1 });
  assert.equal(history.netDown.length, 60);
  assert.equal(history.netUp.length, 60);
  assert.deepEqual(disks.map((d) => [d.name, d.label, d.sizeGB, d.usedGB, d.rateMBs]),
    [['C:', 'Samsung 990 Pro', 1000, 688, 12], ['D:', 'Games', 2000, 1860, null], ['E:', 'Backup', 4000, 1200, null]]);
});

test('markets.quotes series follows the range', async () => {
  const by = {};
  for (const range of ['1d', '5d', '1mo', '1y']) {
    const [row] = await sampleBridge.call('markets.quotes', { symbols: ['AAPL'], range });
    assert.equal(row.series[row.series.length - 1], row.price, range);
    const lastGenerated = row.series[row.series.length - 2]; // no cliff before the price
    assert.ok(Math.abs(lastGenerated - row.price) / row.price < 0.01, range);
    by[range] = row.series;
  }
  assert.deepEqual([by['1d'].length, by['5d'].length, by['1mo'].length, by['1y'].length], [41, 61, 23, 251]);
  assert.notDeepEqual(by['1y'].slice(0, 41), by['1d']);
  const [dflt] = await sampleBridge.call('markets.quotes', { symbols: ['AAPL'], range: 'bogus' });
  assert.deepEqual(dflt.series, by['1d']);
});

test('actions do nothing and succeed', async () => {
  assert.deepEqual(await sampleBridge.call('pc.action', { type: 'macro', id: 'sleep' }), { ok: true });
  for (const name of SPOTIFY_ACTIONS) assert.equal(await sampleBridge.call(name, {}), null);
});

test('sample Spotify answers the M12 methods', async () => {
  const q = await sampleBridge.call('spotify.queue');
  assert.ok(q.length >= 5 && q.every((t) => t.uri && t.imageUrl));
  assert.ok((await sampleBridge.call('spotify.recent'))[0].playedAt);
  const st = await sampleBridge.call('spotify.state');
  assert.equal(st.shuffle, true);
  assert.equal(st.repeat, 'context');
  assert.equal(await sampleBridge.call('spotify.liked', { id: 'x' }), false);
  for (const m of ['shuffle', 'repeat', 'addToQueue', 'like']) assert.equal(await sampleBridge.call('spotify.' + m, {}), null);
});

test('markets.quotes rolling windows: times parallel to series, crypto around the clock, stocks in NYSE hours', async () => {
  for (const range of ['24h', '7d', '30d', '365d']) {
    const [btc, aapl] = await sampleBridge.call('markets.quotes', { symbols: ['BTC-USD', 'AAPL'], range });
    for (const q of [btc, aapl]) assert.equal(q.series.length, q.times.length, range);
    assert.ok(btc.times.length > aapl.times.length, range);
    for (const t of aapl.times) assert.ok(new Date(t * 1000).getUTCDay() % 6 !== 0, range + ' no weekend');
    assert.equal(btc.series[btc.series.length - 1], btc.price);
  }
});

test('net.fetch in the sample bridge uses the browser fetch and refuses plain http', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({ status: 200, headers: { get: (h) => (h === 'content-type' ? 'application/json' : null) }, text: async () => '{"u":"' + url + '"}' });
  try {
    assert.deepEqual(await sampleBridge.call('net.fetch', { url: 'https://api.example/x' }),
      { status: 200, contentType: 'application/json', text: '{"u":"https://api.example/x"}' });
    await assert.rejects(sampleBridge.call('net.fetch', { url: 'http://api.example/x' }), /Only https/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

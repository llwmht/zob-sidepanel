import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STYLES, STYLE_NAMES } from '../../web/widgets/pc-stats/styles.js';
import { boxFor } from '../../web/widgets/draw.js';
import { sampleBridge } from '../../web/editor/sample-bridge.js';

const SIZES = [[2, 1], [3, 2], [4, 4], [3, 4], [6, 2], [9, 2], [8, 4], [12, 8]];
const VIEW = { cpuWarn: 85, gpuWarn: 80, name: 'Desk PC' };
const sample = async () => (await sampleBridge.call('pc.state')).stats;
const all = (out) => out.html + out.charts.map((c) => c(200, 80)).join('');

const clean = (out, where) => {
  for (const s of [out.html, ...out.charts.map((c) => c(200, 80))]) assert.doesNotMatch(s, /NaN|undefined|null|Infinity/, where);
};
const everywhere = (stats, where, view = VIEW) => {
  for (const s of STYLE_NAMES) for (const [gw, gh] of SIZES) clean(STYLES[s](stats, boxFor(gw, gh), view), `${where} ${s} ${gw}x${gh}`);
};

test('STYLE_NAMES matches the manifest options, in order', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../web/widgets/pc-stats/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(STYLE_NAMES, manifest.settings.style.options.map(([v]) => v));
  assert.deepEqual(Object.keys(STYLES).sort(), [...STYLE_NAMES].sort());
});

test('allSizes: every style renders at every size with no NaN, undefined or null', async () => {
  everywhere(await sample(), 'sample');
});

test('noGpu: gpu null and no GPU history', async () => {
  const s = await sample();
  everywhere({ ...s, gpu: null, history: { ...s.history, gpuLoad: undefined, gpuTemp: undefined } }, 'noGpu');
  everywhere({ ...s, gpu: null, history: { ...s.history, gpuLoad: Array(60).fill(null), gpuTemp: Array(60).fill(null) } }, 'noGpu nulls');
  assert.ok(STYLES.gauges({ ...s, gpu: null }, boxFor(4, 4), VIEW).html.includes('—'));
});

test('noTemp: CPU temperature null (non-admin agent)', async () => {
  const s = await sample();
  everywhere({ ...s, cpu: { ...s.cpu, tempC: null }, history: { ...s.history, cpuTemp: Array(60).fill(null) } }, 'noTemp');
  assert.ok(STYLES.gauges({ ...s, cpu: { ...s.cpu, tempC: null } }, boxFor(4, 4), VIEW).html.includes('—'));
});

test('freshAgent: empty, one-point and idle histories, zero sizes, missing loads', async () => {
  const s = await sample();
  everywhere({ ...s, history: {}, net: { down: null, up: null } }, 'empty history', {});
  everywhere({ ...s, history: { ...s.history, netDown: [0], netUp: [0], cpuLoad: [5] } }, 'one point');
  everywhere({ ...s, history: { ...s.history, netDown: Array(60).fill(0), netUp: Array(60).fill(0) } }, 'idle net');
  everywhere({ ...s, ram: { usedGB: 0, totalGB: 0 }, cpu: { cores: [1, 2], tempC: null }, gpu: { tempC: null, load: null },
    disks: [{ name: 'X:', label: '', sizeGB: 0, usedGB: 0, rateMBs: null }] }, 'zeros');
  everywhere({ ...s, cpu: { ...s.cpu, cores: [] } }, 'no cores');
});

test('olderAgent: Cores, Network and Disks ask for a newer agent; an empty drive list says No drives', async () => {
  const s = await sample();
  const { netDown, netUp, ...oldHistory } = s.history; // an old agent sends no network history
  const old = { ...s, cpu: { tempC: 55, load: 9 }, net: undefined, disks: undefined, history: oldHistory };
  for (const st of ['cores', 'network', 'disks']) for (const [gw, gh] of SIZES) {
    assert.ok(STYLES[st](old, boxFor(gw, gh), VIEW).html.includes('Needs a newer agent'), `${st} ${gw}x${gh}`);
  }
  everywhere(old, 'old');
  for (const [gw, gh] of SIZES) assert.ok(STYLES.disks({ ...s, disks: [] }, boxFor(gw, gh), VIEW).html.includes('No drives'));
  for (const st of ['gauges', 'chart', 'meters', 'rings', 'ringsOnly', 'history']) {
    assert.ok(!STYLES[st](old, boxFor(4, 4), VIEW).html.includes('Needs a newer agent'), st);
  }
});

test('newAgent: a current agent missing net, cores or disks never asks for a newer agent', async () => {
  const s = await sample();
  const gap = { ...s, cpu: { tempC: 55, load: 9 }, net: undefined, disks: undefined };
  for (const st of ['cores', 'network', 'disks']) for (const [gw, gh] of SIZES) {
    assert.ok(!STYLES[st](gap, boxFor(gw, gh), VIEW).html.includes('Needs a newer agent'), `${st} ${gw}x${gh}`);
  }
  everywhere(gap, 'gap');
  assert.ok(STYLES.cores(gap, boxFor(4, 4), VIEW).html.includes('No core data'));
  assert.ok(STYLES.disks(gap, boxFor(4, 4), VIEW).html.includes('No disk data'));
  const net = STYLES.network(gap, boxFor(8, 4), VIEW);
  assert.equal((net.html.match(/>—</g) || []).length, 2, 'both figures read —');
  assert.ok(all(net).includes('<path'), 'the history still draws');
});

test('escapes: the PC name and drive names never appear raw', async () => {
  const s = await sample();
  const hostile = { ...s, disks: [{ name: '<b>&', label: '"x"<i>', sizeGB: 100, usedGB: 10, rateMBs: 1 }] };
  for (const st of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const html = all(STYLES[st](hostile, boxFor(gw, gh), { ...VIEW, name: '<b>&' }));
    assert.ok(!html.includes('<b>&'), `${st} ${gw}x${gh}`);
    assert.ok(!html.includes('"x"<i>'), `${st} ${gw}x${gh}`);
  }
  assert.ok(STYLES.gauges(s, boxFor(4, 4), { ...VIEW, name: '<b>&' }).html.includes('&lt;b&gt;&amp;'));
  assert.ok(STYLES.disks(hostile, boxFor(8, 4), VIEW).html.includes('&quot;x&quot;&lt;i&gt;'));
});

test('hotTurnsRed: a CPU at or above its warning is red, below it is not', async () => {
  const s = await sample();
  assert.ok(STYLES.gauges({ ...s, cpu: { ...s.cpu, tempC: 90 } }, boxFor(4, 4), VIEW).html.includes('#ff453a'));
  assert.ok(!STYLES.gauges(s, boxFor(4, 4), VIEW).html.includes('#ff453a'));
  assert.ok(STYLES.gauges(s, boxFor(4, 4), { ...VIEW, cpuWarn: 50 }).html.includes('#ff453a'), 'follows the setting');
  // The temperature text itself, where Cores and History show it.
  const hotDeg = /class="[^"]*pcs-hot[^"]*"[^>]*>90°/;
  const hotCpu = { ...s, cpu: { ...s.cpu, tempC: 90 } };
  for (const st of ['cores', 'history']) {
    assert.match(STYLES[st](hotCpu, boxFor(8, 4), VIEW).html, hotDeg, st);
    assert.doesNotMatch(STYLES[st](hotCpu, boxFor(8, 4), { ...VIEW, cpuWarn: 95 }).html, /pcs-hot/, st + ' below');
  }
  // The captions beside or under a hot part: Gauges (strip, tall, grid), Chart's range and the Rings legend.
  const hotCap = (st, gw, gh, re) => {
    assert.match(STYLES[st](hotCpu, boxFor(gw, gh), VIEW).html, re, `${st} ${gw}x${gh}`);
    assert.doesNotMatch(STYLES[st](hotCpu, boxFor(gw, gh), { ...VIEW, cpuWarn: 95 }).html, /pcs-hot/, `${st} ${gw}x${gh} below`);
  };
  hotCap('gauges', 9, 2, /class="[^"]*pcs-hot[^"]*"[^>]*>\d+% load/);
  hotCap('gauges', 3, 4, /class="[^"]*pcs-hot[^"]*"[^>]*>\d+%</);
  hotCap('gauges', 8, 4, /class="[^"]*pcs-hot[^"]*"[^>]*>\d+% load/);
  hotCap('chart', 8, 4, /class="[^"]*pcs-hot[^"]*"[^>]*>\d+° – \d+°/);
  hotCap('rings', 8, 4, /class="[^"]*pcs-hot[^"]*"[^>]*>90°/);
});

test('ringsLegend: stacked under the rings the legend keeps its height; beside them it fills the row', async () => {
  const s = await sample();
  const legend = (gw, gh) => STYLES.rings(s, boxFor(gw, gh), VIEW).html.match(/gap:[\d.]+vmin;min-width:0;flex:([^"]+)"/)[1];
  assert.equal(legend(3, 4), 'none');
  assert.equal(legend(8, 4), '1');
});

test('idPrefix: two widgets rendering the same style share no gradient id', async () => {
  const s = await sample();
  const ids = (out) => new Set([...all(out).matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  for (const st of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const a = all(STYLES[st](s, boxFor(gw, gh), { ...VIEW, idPrefix: 'a-' })), b = ids(STYLES[st](s, boxFor(gw, gh), { ...VIEW, idPrefix: 'b-' }));
    const ia = new Set([...a.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    for (const id of ia) assert.ok(!b.has(id), `${st} ${gw}x${gh}: ${id}`);
    for (const [, ref] of a.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ia.has(ref), `${st} ${gw}x${gh}: url(#${ref})`);
  }
  assert.ok(ids(STYLES.gauges(s, boxFor(4, 4), { ...VIEW, idPrefix: 'a-' })).size > 0);
  assert.ok(ids(STYLES.network(s, boxFor(8, 4), { ...VIEW, idPrefix: 'a-' })).size > 0);
});

test('diskColors: orange above 75 %, red above 90 %; free space in GB or TB', async () => {
  const s = await sample();
  const disks = [{ name: 'C:', label: 'A', sizeGB: 1000, usedGB: 930, rateMBs: 0 }, { name: 'D:', label: 'B', sizeGB: 1000, usedGB: 800, rateMBs: null }];
  const html = STYLES.disks({ ...s, disks }, boxFor(4, 4), VIEW).html;
  assert.ok(html.includes('#ff453a') && html.includes('#ff9f0a'));
  const sm = STYLES.disks(s, boxFor(8, 4), VIEW).html;
  assert.ok(sm.includes('312 GB free'), 'C: 1000 - 688');
  assert.ok(sm.includes('2.7 TB free'), 'E: 4000 - 1200 GiB = 2800 GiB / 1024');
  assert.ok(STYLES.disks({ ...s, disks: [{ ...disks[0], sizeGB: 3725, usedGB: 0 }] }, boxFor(4, 4), VIEW).html.includes('3.6 TB free'), 'a 4 TB drive, as Explorer');
  assert.ok(STYLES.disks({ ...s, disks: [{ ...disks[0], usedGB: 0 }] }, boxFor(4, 4), VIEW).html.includes('1 TB free'), 'drops .0');
  const free = (sizeGB, usedGB) => STYLES.disks({ ...s, disks: [{ name: 'C:', label: 'A', sizeGB, usedGB, rateMBs: 0 }] }, boxFor(4, 4), VIEW).html;
  assert.ok(free(1000, 0.4).includes('1 TB free'), '999.6 GB rounds to 1 TB');
  assert.ok(free(100, 120).includes('0 GB free'), 'never negative');
});

test('diskMore: drives that do not fit are counted as +N more', async () => {
  const s = await sample(), extra = { ...s, disks: [...s.disks, { name: 'F:', label: 'X', sizeGB: 500, usedGB: 100, rateMBs: null }] };
  const count = (html) => (html.match(/ free</g) || []).length;
  for (const [gw, gh] of [[3, 2], [5, 2]]) for (const st of [s, extra]) {
    const html = STYLES.disks(st, boxFor(gw, gh), VIEW).html, shown = count(html), n = st.disks.length;
    assert.ok(shown < n, `${gw}x${gh} hides some`);
    assert.ok(html.includes(`+${n - shown} more`), `${gw}x${gh}: ${shown} of ${n}`);
  }
  const big = STYLES.disks(s, boxFor(4, 4), VIEW).html;
  assert.equal(count(big), 3);
  assert.ok(!big.includes('more'), 'all fit, no tag');
});

test('diskActivity: a rate shows MB/s, 0 shows idle, null shows nothing', async () => {
  const s = await sample();
  const one = (rateMBs) => STYLES.disks({ ...s, disks: [{ name: 'C:', label: 'A', sizeGB: 1000, usedGB: 500, rateMBs }] }, boxFor(8, 4), VIEW).html;
  assert.ok(one(12).includes('12 MB/s'));
  assert.ok(one(0).includes('idle'));
  assert.ok(!one(null).includes('idle') && !one(null).includes('MB/s'));
});

test('coresGrid: 16 cores in a 4x4 cell render 16 squares', async () => {
  const html = STYLES.cores(await sample(), boxFor(4, 4), VIEW).html;
  assert.equal((html.match(/class="pcs-core"/g) || []).length, 16);
});

test('textFloor: no font size under 2vmin and weights within 300-600', async () => {
  const s = await sample();
  for (const st of STYLE_NAMES) for (const [gw, gh] of SIZES) {
    const box = boxFor(gw, gh), html = all(STYLES[st](s, box, VIEW)), where = `${st} ${gw}x${gh}`;
    for (const [, v] of html.matchAll(/font-size:([\d.]+)vmin/g)) assert.ok(+v >= 2, `${where}: ${v}vmin`);
    for (const [, v] of html.matchAll(/font-size:([\d.]+)px/g)) assert.ok(+v >= 2 * box.u - 0.01, `${where}: ${v}px`);
    for (const [, v] of html.matchAll(/font-size="([\d.]+)"/g)) assert.ok(+v >= 2 * box.u - 0.01, `${where}: svg ${v}`);
    assert.doesNotMatch(html, /font-size:[\d.]+em/, `${where}: em sizes need a max(2vmin, …)`);
    for (const [, v] of html.matchAll(/font-weight:(\d+)/g)) assert.ok(+v >= 300 && +v <= 600, `${where}: weight ${v}`);
  }
});

test('the CSS gives <b> in PC stats a 600 weight and keeps strip cells in a row for Gauges', async () => {
  const css = await readFile(new URL('../../web/widgets/widgets.css', import.meta.url), 'utf8');
  assert.match(css, /\.pcs b\s*\{\s*font-weight:\s*600;/);
  assert.doesNotMatch(css, /\.pcs-strip > div\s*\{[^}]*flex-direction:\s*column/);
});

test('captions shorten instead of cutting: a 6x2 Gauges strip says "23%", a 9x2 one "23% load"', async () => {
  const s0 = await sample(), s = { ...s0, cpu: { ...s0.cpu, load: 23 }, gpu: { ...s0.gpu, load: 41 } }; // two-digit loads, as on the tablet
  assert.doesNotMatch(STYLES.gauges(s, boxFor(6, 2), VIEW).html, /% load/);
  assert.match(STYLES.gauges(s, boxFor(9, 2), VIEW).html, /% load/);
});

test('the PC name shows only when it fits on one line', async () => {
  const s = await sample(), long = { ...VIEW, name: 'BLADE-GODHEIM' };
  assert.ok(STYLES.meters(s, boxFor(4, 4), long).html.includes('BLADE-GODHEIM'));
  assert.ok(!STYLES.meters(s, boxFor(2, 4), long).html.includes('BLADE-GODHEIM'));
});

test('Network leaves out "last 5 min" below 4 wide', async () => {
  const s = await sample();
  assert.ok(!STYLES.network(s, boxFor(3, 4), VIEW).html.includes('last 5 min'));
  assert.ok(STYLES.network(s, boxFor(4, 4), VIEW).html.includes('last 5 min'));
});

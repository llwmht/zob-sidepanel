import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRAMES, zoomOf, pageStyle, pageBackdrop, messageHtml } from '../../web/widgets/web-page/frames.js';
import { boxFor } from '../../web/widgets/draw.js';

const SIZES = [[2, 1], [3, 1], [6, 1], [9, 1], [2, 2], [3, 2], [6, 2], [3, 4], [4, 4], [8, 4], [12, 8], [2, 8]];
const OPTS = {
  plain: { host: 'garden.local', title: '', locked: false, loaded: '14:32', reload: true },
  locked: { host: 'garden.local', title: 'Garden sensors', locked: true, loaded: '' },
  long: { host: 'a-very-long-host-name.example.co.uk', title: 'A title that is far too long to fit in any cell of the panel', locked: true, loaded: '09:05' },
  nasty: { host: '<&"x>.com', title: '<b>&"\'', locked: false, loaded: '14:32' },
};

test('zoomOf: 50-150, invalid is 100', () => {
  assert.deepEqual([undefined, 'abc', 30, 200, 75, '60', null, ''].map(zoomOf), [100, 100, 50, 150, 75, 60, 100, 100]);
});

test('every frame at every size and option: one slot, clean, text 2vmin or more', () => {
  for (const name of Object.keys(FRAMES)) for (const [gw, gh] of SIZES) for (const [k, o] of Object.entries(OPTS)) {
    const where = `${name} ${gw}x${gh} ${k}`, { html, glass } = FRAMES[name](o, boxFor(gw, gh), {});
    assert.equal(html.split('data-slot').length - 1, 1, where);
    assert.doesNotMatch(html, /NaN|undefined|null|Infinity|<iframe/, where);
    for (const [, v] of html.matchAll(/font-size:([\d.]+)vmin/g)) assert.ok(+v >= 2, `${where}: ${v}vmin`);
    assert.equal(glass, name !== 'bare', where);
    assert.doesNotMatch(html, /<b>|<&|"x>/, `${where}: unescaped`);
  }
});

test('Browser: reload button from 12vmin high, lock only when locked, Loaded only when wide and loaded', () => {
  const html = (o, gw, gh) => FRAMES.browser(o, boxFor(gw, gh), {}).html;
  assert.match(html(OPTS.plain, 4, 4), /data-reload/);
  assert.doesNotMatch(html(OPTS.plain, 4, 1), /data-reload/);
  assert.doesNotMatch(html(OPTS.plain, 4, 4), /<rect x="5"/);
  assert.match(html(OPTS.locked, 4, 4), /<rect x="5"/);
  assert.match(html(OPTS.plain, 8, 4), /Loaded 14:32/);
  assert.doesNotMatch(html(OPTS.plain, 2, 4), /Loaded/);
  assert.doesNotMatch(html(OPTS.locked, 8, 4), /Loaded/);
});

test('Browser: no reload button without an https page to reload (opts.reload false)', () => {
  assert.doesNotMatch(FRAMES.browser({ ...OPTS.plain, reload: false }, boxFor(4, 4), {}).html, /data-reload/);
  assert.doesNotMatch(FRAMES.browser(OPTS.locked, boxFor(8, 4), {}).html, /data-reload/);
});

test('Caption: the title, or the host when empty; escaped', () => {
  const html = (o) => FRAMES.caption(o, boxFor(4, 4), {}).html;
  assert.match(html(OPTS.locked), />Garden sensors</);
  assert.match(html(OPTS.plain), />garden\.local</);
  assert.match(html(OPTS.nasty), /&lt;b&gt;&amp;&quot;&#39;/);
  assert.match(html(OPTS.nasty), /&lt;&amp;&quot;x&gt;\.com/);
});

test('pageStyle: zoom, dark and locked', () => {
  assert.match(pageStyle({ zoom: 50 }), /width:200%;height:200%;transform:scale\(0\.5\)/);
  assert.match(pageStyle({ zoom: 'x' }), /width:100%;.*scale\(1\)/);
  assert.match(pageStyle({ zoom: 100, dark: true }), /filter:invert\(1\) hue-rotate\(180deg\)/);
  assert.doesNotMatch(pageStyle({ zoom: 100 }), /filter|pointer-events/);
  assert.match(pageStyle({ zoom: 100, locked: true }), /pointer-events:none/);
});

test('pageStyle: the iframe has no background, the backdrop is white or black once inverted', () => {
  assert.doesNotMatch(pageStyle({ zoom: 100 }), /background/);
  assert.doesNotMatch(pageStyle({ zoom: 100, dark: true }), /background/);
  assert.equal(pageBackdrop(false), '#fff');
  assert.equal(pageBackdrop(true), '#000');
});

test('Browser: the reload button is labelled', () => {
  assert.match(FRAMES.browser(OPTS.plain, boxFor(4, 4), {}).html, /data-reload aria-label="Reload"/);
});

test('messageHtml: two lines from 16vmin high, one under, a row under 9vmin; escaped', () => {
  const lines = ["Can't show <x>", "The site doesn't allow being framed"];
  const m = (h) => messageHtml(lines, { w: 800, h: h * 8, u: 8 });
  assert.match(m(20), /doesn&#39;t allow being framed/);
  assert.match(m(20), /flex-direction:column/);
  assert.doesNotMatch(m(12), /allow being framed/);
  assert.match(m(12), /flex-direction:column/);
  assert.match(m(6), /flex-direction:row/);
  assert.match(m(6), /Can&#39;t show &lt;x&gt;/);
  assert.doesNotMatch(messageHtml([], { w: 800, h: 160, u: 8 }), /undefined/);
  assert.doesNotMatch(messageHtml(['Only https pages can be shown'], { w: 800, h: 160, u: 8 }), /undefined/);
});

test('messageHtml: lines wrap to 2 in the column, one line with an ellipsis in the row; exact boundaries', () => {
  const lines = ['Set an https address in the editor', 'Second line'];
  const m = (h) => messageHtml(lines, { w: 800, h: h * 8, u: 8 });
  assert.match(m(12), /-webkit-line-clamp:2/);
  assert.doesNotMatch(m(12), /white-space:nowrap/);
  assert.match(m(8.9), /white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  assert.doesNotMatch(m(8.9), /line-clamp/);
  assert.match(m(16), /Second line/);
  assert.doesNotMatch(m(15.9), /Second line/);
  assert.match(m(9), /flex-direction:column/);
  assert.match(m(8.9), /flex-direction:row/);
});

test('messageHtml: the first line takes the rows a tall slot leaves, 2 to 4', () => {
  const m = (h, lines = ['Only https pages can be shown']) => messageHtml(lines, { w: 160, h: h * 8, u: 8 });
  assert.match(m(12), /-webkit-line-clamp:2;/);
  assert.match(m(13), /-webkit-line-clamp:3;/);
  assert.match(m(40), /-webkit-line-clamp:4;/);
  // with the second line shown its 2 rows come off first
  const both = m(16, ["Can't show x", "The site doesn't allow being framed"]);
  assert.equal((both.match(/-webkit-line-clamp:2;/g) || []).length, 2);
  assert.match(m(20, ['a', 'b']), /-webkit-line-clamp:3;[^]*-webkit-line-clamp:2;/);
});

test('addressOf: https shows the page, http gets its own message, anything else none', async () => {
  const { addressOf } = await import('../../web/widgets/web-page/widget.js');
  assert.deepEqual(addressOf(' https://Garden.local:8443/x?y=1 '), { kind: 'https', url: 'https://garden.local:8443/x?y=1', host: 'garden.local:8443' });
  assert.equal(addressOf('http://garden.local/').kind, 'http');
  assert.equal(addressOf('HTTP://garden.local/').host, 'garden.local');
  for (const v of ['', 'https://', 'garden.local', 'ftp://garden.local/', 'javascript:alert(1)', 'file:///c:/x', undefined, 42]) {
    assert.deepEqual(addressOf(v), { kind: 'none', url: '', host: '' }, String(v));
  }
});

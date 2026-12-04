import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseOpml, foldersOf } from '../../web/editor/opml.js';

const wrap = (body) => `<?xml version="1.0"?><opml version="2.0"><head><title>t</title></head><body>${body}</body></opml>`;

test('Feedly shape: nested folders, &amp; in URLs, one-feed folder, outlines outside any folder', () => {
  const e = parseOpml(wrap(`
    <outline text="Tech" title="Tech">
      <outline type="rss" text="A" title="A feed" xmlUrl="https://a.example/feed?x=1&amp;y=2" htmlUrl="https://a.example"/>
      <outline text="Deep"><outline type="rss" text="B" xmlUrl='https://b.example/rss'/></outline>
    </outline>
    <outline text="Solo"><outline type="rss" title="C" xmlUrl="https://c.example/rss"></outline></outline>
    <outline type="rss" text="Loose" xmlUrl="https://d.example/rss"/>`));
  assert.deepEqual(e, [
    { folder: 'Tech', title: 'A feed', url: 'https://a.example/feed?x=1&y=2' },
    { folder: 'Deep', title: 'B', url: 'https://b.example/rss' },
    { folder: 'Solo', title: 'C', url: 'https://c.example/rss' },
    { folder: null, title: 'Loose', url: 'https://d.example/rss' },
  ]);
  assert.deepEqual(foldersOf(e), [{ name: 'Tech', count: 1 }, { name: 'Deep', count: 1 }, { name: 'Solo', count: 1 }]);
});

test('entities, text/title fallbacks, outside body ignored, junk and empty input', () => {
  const e = parseOpml(`<outline xmlUrl="https://out.example/"/>` + wrap(`<outline text="F &lt;1&gt; &#65;&#x42;"><outline text="T &quot;q&quot; &apos;" xmlUrl="https://x.example/?a=1&amp;b=%5E"/></outline>`));
  assert.deepEqual(e, [{ folder: 'F <1> AB', title: 'T "q" \'', url: 'https://x.example/?a=1&b=%5E' }]);
  assert.deepEqual(parseOpml(''), []);
  assert.deepEqual(parseOpml(null), []);
  assert.deepEqual(parseOpml('not xml <outline'), []);
  assert.deepEqual(parseOpml(wrap('<outline text="empty"/>')), []);
});

test('linear time on a hostile file', () => {
  const t = Date.now();
  parseOpml(wrap('<outline text="' + 'a'.repeat(200000) + '" '.repeat(1) + '<outline '.repeat(50000)));
  parseOpml(wrap('<outline xmlUrl="x" '.repeat(50000)));
  assert.ok(Date.now() - t < 2000);
});

test('suggested.opml: 25 feeds in 5 folders', () => {
  const e = parseOpml(readFileSync(new URL('../../docs/feeds/suggested.opml', import.meta.url), 'utf8'));
  assert.equal(e.length, 25);
  assert.deepEqual(foldersOf(e), [
    { name: 'Markets US', count: 5 }, { name: 'Markets Europe', count: 4 }, { name: 'Investing', count: 2 },
    { name: 'Crypto', count: 6 }, { name: 'AI', count: 8 }]);
  assert.equal(e[4].url, 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC&region=US&lang=en-US');
  assert.ok(e.every((x) => /^https:\/\//.test(x.url) && x.title));
});

const fast = (fn) => { const t = Date.now(); const r = fn(); assert.ok(Date.now() - t < 200, 'slow'); return r; };

test('attributes parse in linear time: an 80k bare token, 10 000 attributes', () => {
  assert.deepEqual(fast(() => parseOpml(wrap('<outline ' + 'a'.repeat(80000) + '>'))), []);
  const many = Array.from({ length: 10000 }, (_, i) => `a${i}="x"`).join(' ');
  assert.equal(fast(() => parseOpml(wrap(`<outline ${many} xmlUrl="https://z.example/"/>`))).length, 1);
});

test('comments and CDATA are skipped', () => {
  const e = parseOpml(wrap('<!-- <outline xmlUrl="https://no.example/"/> --><![CDATA[<outline xmlUrl="https://no2.example/"/>]]><outline xmlUrl="https://yes.example/"/>'));
  assert.deepEqual(e.map((x) => x.url), ['https://yes.example/']);
});

test('a close tag with long padding still closes its folder', () => {
  const e = parseOpml(wrap('<outline text="F"><outline xmlUrl="https://a.example/"/></outline' + ' '.repeat(100) + '><outline xmlUrl="https://b.example/"/>'));
  assert.deepEqual(e.map((x) => x.folder), ['F', null]);
});

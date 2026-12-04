import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFeedUrl, choicesOf, addFeeds } from '../../web/editor/feed-list.js';

test('normalizeFeedUrl accepts http(s), stores http and feed:// as https, rejects the rest', () => {
  assert.equal(normalizeFeedUrl(' https://a.example/rss '), 'https://a.example/rss');
  assert.equal(normalizeFeedUrl('HTTP://a.example/x'), 'https://a.example/x');
  assert.equal(normalizeFeedUrl('http://a.example/rss?x=http://b'), 'https://a.example/rss?x=http://b');
  assert.equal(normalizeFeedUrl('feed:http://a.example/rss'), 'https://a.example/rss');
  assert.equal(normalizeFeedUrl('feed://a.example/rss'), 'https://a.example/rss');
  assert.equal(normalizeFeedUrl('feed:https://a.example/rss'), 'https://a.example/rss');
  for (const bad of ['', 'a.example', 'ftp://a.example', 'javascript:alert(1)', 'https://', 'https://a b', null]) assert.equal(normalizeFeedUrl(bad), null);
});

test('choicesOf: All feeds first, then each folder, unfoldered feeds only under All', () => {
  const e = [{ folder: 'A', url: 'u1' }, { folder: 'A', url: 'u2' }, { folder: null, url: 'u3' }, { folder: 'B', url: 'u4' }];
  assert.deepEqual(choicesOf(e), [
    { label: 'All feeds (4)', urls: ['u1', 'u2', 'u3', 'u4'] },
    { label: 'A (2)', urls: ['u1', 'u2'] },
    { label: 'B (1)', urls: ['u4'] }]);
  assert.deepEqual(choicesOf([]), []);
});

test('addFeeds de-duplicates and caps, counting what was left out', () => {
  assert.deepEqual(addFeeds(['a', 'b'], ['b', 'c', 'c', 'd'], 10), { list: ['a', 'b', 'c', 'd'], left: 0 });
  assert.deepEqual(addFeeds(['a'], ['b', 'c', 'd'], 3), { list: ['a', 'b', 'c'], left: 1 });
  assert.deepEqual(addFeeds(['a', 'b'], ['a'], 2), { list: ['a', 'b'], left: 0 });
});

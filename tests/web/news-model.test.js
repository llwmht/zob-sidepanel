import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FEEDS, feedsOf, merge, isNew, age, hostOf, colorOf } from '../../web/widgets/news/model.js';

const NOW = 1e12, H = 36e5, D = 864e5;
const it = (id, link, ago) => ({ id, title: id, link, summary: '', hasContent: false, ...(ago == null ? {} : { published: NOW - ago }) });

test('feedsOfAcceptsArrayOrText', () => {
  assert.deepEqual(feedsOf({ feeds: [' https://a.test/f ', '', 'https://a.test/f', 'https://b.test/f'] }), ['https://a.test/f', 'https://b.test/f']);
  assert.deepEqual(feedsOf({ feeds: 'https://a.test/f, https://b.test/f\nhttps://a.test/f' }), ['https://a.test/f', 'https://b.test/f']);
  assert.deepEqual(feedsOf({}), []);
  assert.deepEqual(feedsOf(null), []);
  assert.equal(feedsOf({ feeds: Array.from({ length: 60 }, (_, i) => 'https://x.test/' + i) }).length, MAX_FEEDS);
});
test('mergeSortsNewestFirstDropsOldAndDuplicates', () => {
  const feeds = ['https://a.test/f', 'https://b.test/f'];
  const rows = [
    { title: 'Alpha', items: [it('1', 'https://x/1', 2 * H), it('2', 'https://x/2', 10 * D)], fetchedAt: NOW },
    { items: [it('3', 'https://x/1', H), it('4', 'https://x/4', 3 * H), it('5', 'https://x/5')], fetchedAt: NOW },
  ];
  const m = merge(rows, feeds, NOW, 7);
  assert.deepEqual(m.items.map((i) => i.id), ['1', '4', '5']);
  assert.equal(m.items[0].source, 'Alpha');
  assert.equal(m.items[0].feed, feeds[0]);
  assert.equal(m.items[1].source, 'b.test');
  assert.equal(m.error, null);
});
test('mergeNotesErrorsAndLoading', () => {
  const feeds = ['https://a.test/f?token=s3cret', 'https://b.test/f', 'https://c.test/f'];
  const m = merge([{ error: 'Too large' }, { loading: true }, { items: [it('1', 'l', H)], fetchedAt: NOW - 90 * 60000 }], feeds, NOW, 7);
  assert.deepEqual(m.notes, ['a.test: Too large']);
  assert.equal(m.loading, true);
  assert.equal(m.error, null);
  assert.equal(m.ageMin, 90);
  const e = merge([{ error: 'Offline' }], feeds.slice(0, 1), NOW, 7);
  assert.equal(e.error, 'Offline');
  assert.deepEqual(e.items, []);
  assert.deepEqual(merge(null, [], NOW, 7).items, []);
});
test('isNew', () => {
  assert.equal(isNew({ published: 5 }, 4), true);
  assert.equal(isNew({ published: 4 }, 4), false);
  assert.equal(isNew({}, 4), false);
});
test('age', () => {
  assert.equal(age(NOW - 12 * 60000, NOW), '12 min');
  assert.equal(age(NOW - 3 * H, NOW), '3 h');
  assert.equal(age(NOW - 2 * D, NOW), '2 d');
  assert.equal(age(NOW + 5000, NOW), '0 min');
});
test('hostOfNeverLeaksQuery', () => {
  assert.equal(hostOf('https://news.test/rss?token=abc'), 'news.test');
  assert.ok(!hostOf('not a url?token=abc').includes('token'));
  assert.equal(hostOf(''), '');
});
test('colorOfIsStable', () => {
  assert.equal(colorOf('Alpha'), colorOf('Alpha'));
  assert.notEqual(colorOf('Alpha'), colorOf('Beta'));
  assert.ok(colorOf('x') >= 0 && colorOf('x') < 360);
});

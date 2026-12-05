import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorOf } from '../../web/editor/gallery.js';

test('a widget credit reads "by Name", from a string or an object, else nothing', () => {
  assert.equal(authorOf({}), '');
  assert.equal(authorOf({ author: ' Ada ' }), 'by Ada');
  assert.equal(authorOf({ author: { name: 'Ada', url: 'https://a.example' } }), 'by Ada');
  assert.equal(authorOf({ author: 42 }), '');
  assert.equal(authorOf({ author: { url: 'https://a.example' } }), '');
  assert.equal(authorOf({ author: '   ' }), '');
  assert.equal(authorOf({ author: 'x'.repeat(80) }), 'by ' + 'x'.repeat(60));
});

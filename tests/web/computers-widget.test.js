import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySelect, shown } from '../../web/widgets/computers/widget.js';

const LIST = Object.freeze([
  Object.freeze({ id: 'desk', name: 'Desk PC', online: true, selected: true }),
  Object.freeze({ id: 'laptop', name: 'Laptop', online: true, selected: false }),
  Object.freeze({ id: 'studio', name: 'Studio', online: false, selected: false }),
]);
const selected = (list) => list.filter((p) => p.selected).map((p) => p.id);

test('applySelect selects the tapped PC only, online or not, and leaves the input alone', () => {
  const copy = JSON.stringify(LIST);
  assert.deepEqual(selected(applySelect(LIST, 'laptop')), ['laptop']);
  assert.deepEqual(selected(applySelect(LIST, 'studio')), ['studio']);
  assert.deepEqual(applySelect(LIST, 'studio')[2], { ...LIST[2], selected: true });
  assert.equal(JSON.stringify(LIST), copy);
});

test('applySelect keeps the list when the id is not in it', () => {
  assert.equal(applySelect(LIST, 'gone'), LIST);
  assert.deepEqual(applySelect([], 'desk'), []);
});

test('shown: the answer as it is with no select pending, the tapped PC selected while one is', () => {
  assert.equal(shown(LIST, null), LIST);
  assert.deepEqual(selected(shown(LIST, 'laptop')), ['laptop']);
  assert.equal(shown(null, 'laptop'), null);
});

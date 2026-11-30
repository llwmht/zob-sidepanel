import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { isValidWidgetType } from '../../web/panel/widget-type.js';

const root = new URL('../../web/widgets/', import.meta.url);
const folders = existsSync(root) ? readdirSync(root).filter((n) => statSync(new URL(n, root)).isDirectory()) : [];

test('at least one widget exists', () => {
  assert.ok(folders.length > 0);
});

for (const name of folders) {
  test('widget ' + name + ' follows the contract', () => {
    assert.ok(isValidWidgetType(name), 'folder name is a valid widget type');
    const manifest = JSON.parse(readFileSync(new URL(name + '/manifest.json', root), 'utf8'));
    assert.equal(typeof manifest.name, 'string');
    assert.equal(typeof manifest.description, 'string', 'everyManifestHasDescription');
    assert.ok(manifest.description.length > 0 && !/\.$/.test(manifest.description), 'one line, no trailing period');
    assert.ok(Number.isInteger(manifest.defaultSize.w) && Number.isInteger(manifest.defaultSize.h));
    assert.equal(typeof manifest.settings, 'object');
    for (const [key, s] of Object.entries(manifest.settings)) {
      assert.ok(['boolean', 'string', 'number', 'choice'].includes(s.type), key + ' has a known type');
      if (s.type === 'choice') {
        assert.ok(Array.isArray(s.options) && s.options.length > 0, key + ' has options');
        assert.ok(s.options.every((o) => Array.isArray(o) && o.length === 2 && o.every((x) => typeof x === 'string')), key + ' options are [value, label]');
        assert.ok(s.options.some(([v]) => v === s.default), key + ' default is an option');
      }
      assert.equal(typeof s.label, 'string', key + ' has a label');
    }
    assert.ok(existsSync(new URL(name + '/widget.js', root)), 'widget.js exists');
  });
}

test('webPageHasNoGlass', () => {
  assert.equal(JSON.parse(readFileSync(new URL('web-page/manifest.json', root), 'utf8')).glass, false);
  assert.equal(JSON.parse(readFileSync(new URL('clock/manifest.json', root), 'utf8')).glass, undefined);
});

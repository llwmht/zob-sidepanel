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
      assert.ok(['boolean', 'string', 'number', 'choice', 'place', 'symbols', 'cities', 'when', 'feeds'].includes(s.type), key + ' has a known type');
      if (s.type === 'choice') {
        assert.ok(Array.isArray(s.options) && s.options.length > 0, key + ' has options');
        assert.ok(s.options.every((o) => Array.isArray(o) && o.length === 2 && o.every((x) => typeof x === 'string')), key + ' options are [value, label]');
        assert.ok(s.options.some(([v]) => v === s.default), key + ' default is an option');
      }
      if (s.type === 'place') {
        const f = s.fields || {};
        for (const k of ['latitude', 'longitude']) assert.equal(manifest.settings[f[k]] && manifest.settings[f[k]].type, 'number', key + ' writes a number ' + k + ' setting');
        if (f.label) assert.equal(manifest.settings[f.label] && manifest.settings[f.label].type, 'string', key + ' writes a string label setting');
      }
      assert.equal(typeof s.label, 'string', key + ' has a label');
    }
    assert.ok(existsSync(new URL(name + '/widget.js', root)), 'widget.js exists');
  });
}

// Helps the review of a new widget (CONTRIBUTING.md), does not replace it: widgets reach the app through `ctx` only.
test('widgets run plain code and use the app through ctx only', () => {
  const banned = /shared\/bridge\.js|sidepanelNative|getLayout|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(/;
  for (const f of readdirSync(root, { recursive: true }).filter((n) => /\.(js|html)$/.test(n))) {
    const hit = banned.exec(readFileSync(new URL(f.replace(/\\/g, '/'), root), 'utf8'));
    assert.equal(hit && hit[0], null, f);
  }
});

test('webPageSetsItsOwnGlass', () => {
  // The widget marks its cell from the chosen frame (Bare has no glass), so the manifest no longer says "glass": false.
  assert.equal(JSON.parse(readFileSync(new URL('web-page/manifest.json', root), 'utf8')).glass, undefined);
  assert.equal(JSON.parse(readFileSync(new URL('clock/manifest.json', root), 'utf8')).glass, undefined);
});

test('no Object.hasOwn: the README promises Chromium 88, which came before it (93)', () => {
  const web = new URL('../../web/', import.meta.url);
  const files = readdirSync(web, { recursive: true }).filter((f) => /\.(js|html)$/.test(f));
  assert.ok(files.length > 50, `${files.length} files read`);
  assert.deepEqual(files.filter((f) => readFileSync(new URL(f, web), 'utf8').includes('Object.hasOwn(')), []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { icon, ICON_NAMES } from '../../web/shared/icons.js';

test('everyNameReturnsSvg', () => {
  assert.equal(ICON_NAMES.length, 33);
  for (const n of ICON_NAMES) {
    const s = icon(n);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">.*<\/svg>$/, n);
  }
  assert.match(icon('play'), /class="f"/);
});

test('unknownNameReturnsEmpty', () => {
  assert.equal(icon('nope'), '');
  assert.equal(icon(undefined), '');
});

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test('noEmojiInWidgets', { todo: 'Tasks 4-5 replace emoji' }, () => {
  const bad = files('web/widgets').filter((p) => /\.(js|json)$/.test(p) && /\p{Extended_Pictographic}/u.test(readFileSync(p, 'utf8')));
  assert.deepEqual(bad, []);
});

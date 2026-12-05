import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMPLATES } from '../../web/editor/templates.js';
import { parseLayout, GRID } from '../../web/panel/layout.js';
import { MAX_SYMBOLS } from '../../web/widgets/markets/format.js';
import { MAX_FEEDS } from '../../web/widgets/news/model.js';

const manifest = (type) => JSON.parse(readFileSync(new URL(`../../web/widgets/${type}/manifest.json`, import.meta.url), 'utf8'));
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const widgets = () => TEMPLATES.flatMap((t) => t.widgets.map((w) => ({ t: t.key, ...w })));

test('13 templates in the spec order', () => {
  assert.deepEqual(TEMPLATES.map((t) => t.key), ['home', 'my-day', 'weather', 'news', 'markets', 'crypto', 'world',
    'bedside', 'kitchen', 'photo-frame', 'pc', 'gaming', 'spotify']);
  assert.deepEqual(TEMPLATES.map((t) => t.name), ['Home', 'My day', 'Weather', 'News', 'Markets', 'Crypto', 'World',
    'Bedside', 'Kitchen', 'Photo frame', 'PC', 'Gaming setup', 'Spotify']);
  for (const t of TEMPLATES) assert.ok(t.description && t.duration >= 5 && t.widgets.length > 0, t.key);
});

test('each template is a page the panel accepts, inside the grid, without overlaps or duplicate ids', () => {
  for (const t of TEMPLATES) {
    const { error } = parseLayout(JSON.stringify({ schema: 1, pages: [{ id: t.name, duration: t.duration, widgets: t.widgets }] }));
    assert.equal(error, null, t.key);
    for (const w of t.widgets) {
      assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w <= GRID.cols && w.y + w.h <= GRID.rows, t.key + '/' + w.id);
    }
    t.widgets.forEach((a, i) => t.widgets.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), t.key + ': ' + a.id + ' overlaps ' + b.id)));
    assert.equal(new Set(t.widgets.map((w) => w.id)).size, t.widgets.length, t.key);
  }
});

test('styles and setting keys exist in each manifest', () => {
  for (const w of widgets()) {
    const m = manifest(w.type);
    assert.ok(m.settings.style.options.some((o) => o[0] === w.settings.style), w.t + '/' + w.id + ' style ' + w.settings.style);
    for (const k of Object.keys(w.settings)) assert.ok(k in m.settings, w.t + '/' + w.id + ' setting ' + k);
  }
});

test('nothing private: no web page, no calendar link or name, Paris only', () => {
  for (const w of widgets()) {
    assert.notEqual(w.type, 'web-page', w.t);
    for (const [k, v] of Object.entries(w.settings)) {
      if (/^cal\dUrl$|^cal\dName$/.test(k)) assert.ok(!v, w.t + '/' + w.id + ' ' + k);
    }
    if ('latitude' in w.settings || 'longitude' in w.settings) {
      assert.deepEqual([w.settings.latitude, w.settings.longitude], [48.8566, 2.3522], w.t + '/' + w.id);
    }
    if (w.type === 'weather') assert.equal(w.settings.label, 'Paris', w.t + '/' + w.id);
  }
});

test('lists within limits; every news widget has its own https feeds', () => {
  for (const w of widgets()) {
    if (w.type === 'markets') {
      const n = w.settings.symbols.split(',').map((s) => s.trim()).filter(Boolean).length;
      assert.ok(n >= 1 && n <= MAX_SYMBOLS, w.t + '/' + w.id + ' ' + n + ' symbols');
    }
    if (w.type === 'news') {
      const f = w.settings.feeds;
      assert.ok(Array.isArray(f) && f.length >= 1 && f.length <= MAX_FEEDS, w.t + '/' + w.id);
      for (const u of f) assert.match(u, /^https:\/\/[^\s]+$/, w.t + '/' + w.id);
    }
  }
});

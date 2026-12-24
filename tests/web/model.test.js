import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  moveWidget, resizeWidget, findFreeSpot, addWidget, removeWidget,
  addPage, addPageFrom, removePage, movePage, coerceSetting, createHistory,
  duplicateWidget, duplicatePage, moveWidgetToPage,
} from '../../web/editor/model.js';

const w = (over = {}) => ({ id: 'a', type: 'clock', x: 2, y: 2, w: 4, h: 3, settings: {}, ...over });

test('move clamps into the grid on every edge', () => {
  assert.deepEqual([moveWidget(w(), -3, -1).x, moveWidget(w(), -3, -1).y], [0, 0]);
  assert.deepEqual([moveWidget(w(), 20, 20).x, moveWidget(w(), 20, 20).y], [8, 5]);
  assert.deepEqual([moveWidget(w(), 5, 1).x, moveWidget(w(), 5, 1).y], [5, 1]);
});

test('move rounds fractional positions', () => {
  const m = moveWidget(w(), 3.6, 1.2);
  assert.deepEqual([m.x, m.y], [4, 1]);
});

test('resize keeps at least 1x1 and stays inside the grid', () => {
  assert.deepEqual([resizeWidget(w(), 0, -2).w, resizeWidget(w(), 0, -2).h], [1, 1]);
  assert.deepEqual([resizeWidget(w(), 50, 50).w, resizeWidget(w(), 50, 50).h], [10, 6]);
});

test('move and resize do not mutate the input', () => {
  const orig = w();
  moveWidget(orig, 0, 0); resizeWidget(orig, 1, 1);
  assert.deepEqual(orig, w());
});

test('findFreeSpot finds the first free top-left position', () => {
  const page = { widgets: [w({ x: 0, y: 0, w: 6, h: 8 })] };
  assert.deepEqual(findFreeSpot(page, 3, 2), { x: 6, y: 0 });
  assert.deepEqual(findFreeSpot({ widgets: [] }, 3, 2), { x: 0, y: 0 });
});

test('findFreeSpot falls back to the corner when the page is full', () => {
  const page = { widgets: [w({ x: 0, y: 0, w: 12, h: 8 })] };
  assert.deepEqual(findFreeSpot(page, 2, 2), { x: 0, y: 0 });
});

test('addWidget gives unique ids and clamps the default size', () => {
  const page = { widgets: [] };
  const a = addWidget(page, 'clock', { w: 20, h: 3 });
  const b = addWidget(page, 'clock', { w: 2, h: 2 });
  assert.equal(page.widgets.length, 2);
  assert.notEqual(a.id, b.id);
  assert.equal(a.w, 12);
  assert.deepEqual(a.settings, {});
});

test('removeWidget removes by id', () => {
  const page = { widgets: [w({ id: 'a' }), w({ id: 'b' })] };
  removeWidget(page, 'a');
  assert.deepEqual(page.widgets.map((x) => x.id), ['b']);
});

test('pages: add, never remove the last, move', () => {
  const layout = { pages: [{ id: 'p1', duration: 30, widgets: [] }] };
  assert.equal(removePage(layout, 0), false);
  const p = addPage(layout);
  assert.equal(layout.pages.length, 2);
  assert.notEqual(p.id, 'p1');
  movePage(layout, 1, -1);
  assert.equal(layout.pages[0].id, p.id);
  movePage(layout, 0, -1); // already first: no change
  assert.equal(layout.pages[0].id, p.id);
  assert.equal(removePage(layout, 0), true);
  assert.deepEqual(layout.pages.map((x) => x.id), ['p1']);
});

test('coerceSetting follows the manifest type', () => {
  assert.equal(coerceSetting({ type: 'boolean' }, true), true);
  assert.equal(coerceSetting({ type: 'boolean' }, 'on'), true);
  assert.equal(coerceSetting({ type: 'boolean' }, ''), false);
  assert.equal(coerceSetting({ type: 'number', default: 5 }, '12.75'), 12.75);
  assert.equal(coerceSetting({ type: 'number', default: 5 }, 'abc'), 5);
  assert.equal(coerceSetting({ type: 'number', default: null }, ''), null);
  assert.equal(coerceSetting({ type: 'string' }, '  hi '), 'hi');
  const choice = { type: 'choice', default: 'list', options: [['list', 'List'], ['tiles', 'Tiles']] };
  assert.equal(coerceSetting(choice, 'tiles'), 'tiles');
  assert.equal(coerceSetting(choice, 'nope'), 'list');
  assert.equal(coerceSetting(choice, undefined), 'list');
});

test('historyUndoes', () => {
  const h = createHistory();
  assert.equal(h.canUndo, false);
  assert.equal(h.undo(), null);
  const layout = { pages: [{ id: 'p1', widgets: [w()] }] };
  h.push(layout);
  layout.pages[0].widgets[0].x = 9; // later edits must not reach the saved copy
  h.push(layout);
  assert.equal(h.canUndo, true);
  assert.equal(h.undo().pages[0].widgets[0].x, 9);
  assert.equal(h.undo().pages[0].widgets[0].x, 2);
  assert.equal(h.canUndo, false);
  assert.equal(h.undo(), null);
});

test('historyCapsAt50', () => {
  const h = createHistory();
  for (let i = 0; i < 60; i++) h.push({ n: i });
  let n = 0;
  let last = null;
  while (h.canUndo) { last = h.undo(); n++; }
  assert.equal(n, 50);
  assert.equal(last.n, 10);
  const small = createHistory(2);
  small.push({ n: 1 }); small.push({ n: 2 }); small.push({ n: 3 });
  assert.equal(small.undo().n, 3);
  assert.equal(small.undo().n, 2);
  assert.equal(small.undo(), null);
});

test('historyDropsAStepThatChangedNothing', () => {
  const h = createHistory();
  const layout = { pages: [{ id: 'p1', widgets: [w()] }] };
  h.push(layout);
  h.dropIfSame(layout); // a no-op edit, or a slider dragged back to its start
  assert.equal(h.canUndo, false);
  h.push(layout);
  layout.pages[0].widgets[0].x = 5;
  h.dropIfSame(layout);
  assert.equal(h.canUndo, true, 'a real change keeps its step');
  h.dropIfSame(layout); // and stays on a second call
  assert.equal(h.undo().pages[0].widgets[0].x, 2);
});

test('the style picker is keyed by widget, size and every setting but the style', async () => {
  const { pickerKey } = await import('../../web/editor/style-picker.js');
  assert.equal(pickerKey({ id: 'markets-1', w: 4, h: 4 }, { style: 'tiles', symbols: 'AAPL', period: '1mo' }), 'markets-1|4×4|{"period":"1mo","symbols":"AAPL"}');
});

const TPL = { key: 'weather', name: 'Weather', duration: 45, widgets: [{ id: 'band', type: 'weather', x: 0, y: 0, w: 12, h: 4, settings: { style: 'band', latitude: 48.8566 } }] };

test('a page from a template: appended, its name, duration, no wallpaper key, widgets copied deep', () => {
  const layout = { pages: [{ id: 'home', duration: 30, widgets: [] }] };
  const p = addPageFrom(layout, TPL);
  assert.equal(layout.pages[1], p);
  assert.deepEqual([p.id, p.duration, 'wallpaper' in p], ['Weather', 45, false]); // like a blank page: no wallpaper key
  p.widgets[0].settings.style = 'now';
  p.widgets[0].x = 3;
  assert.equal(TPL.widgets[0].settings.style, 'band');
  assert.equal(TPL.widgets[0].x, 0);
});

test('a taken name gets 2, then 3', () => {
  const layout = { pages: [{ id: 'Weather', duration: 30, widgets: [] }] };
  assert.equal(addPageFrom(layout, TPL).id, 'Weather 2');
  assert.equal(addPageFrom(layout, TPL).id, 'Weather 3');
});

test('a duplicated widget: a new id, the first free spot, the same size and settings copied deep', () => {
  const page = { widgets: [w({ id: 'clock-1', x: 0, y: 0, w: 6, h: 4, settings: { style: 'flip', cities: ['Paris'] } })] };
  const copy = duplicateWidget(page, 'clock-1');
  assert.equal(page.widgets[1], copy);
  assert.deepEqual(copy, { id: 'clock-2', type: 'clock', x: 6, y: 0, w: 6, h: 4, settings: { style: 'flip', cities: ['Paris'] } });
  copy.settings.cities.push('Tokyo');
  assert.deepEqual(page.widgets[0].settings.cities, ['Paris']);
  assert.equal(duplicateWidget(page, 'clock-1').id, 'clock-3');
});

test('a widget is not duplicated when the page has no room for it', () => {
  const page = { widgets: [w({ x: 0, y: 0, w: 12, h: 5 })] };
  assert.equal(duplicateWidget(page, 'a'), null);
  assert.equal(page.widgets.length, 1);
  assert.equal(duplicateWidget(page, 'nope'), null);
});

test('a duplicated page: right after its original, named after it, with its wallpaper and widgets copied deep', () => {
  const wallpaper = { kind: 'generated', name: 'bloom', seed: 7 };
  const layout = { pages: [{ id: 'Home', duration: 45, wallpaper, widgets: [w({ settings: { style: 'flip' } })] }, { id: 'Home 2', duration: 30, widgets: [] }] };
  const copy = duplicatePage(layout, 0);
  assert.deepEqual(layout.pages.map((p) => p.id), ['Home', 'Home 3', 'Home 2']);
  assert.equal(layout.pages[1], copy);
  assert.deepEqual([copy.duration, copy.wallpaper, copy.widgets], [45, wallpaper, layout.pages[0].widgets]);
  copy.widgets[0].settings.style = 'analog';
  copy.wallpaper.name = 'chrome';
  assert.equal(layout.pages[0].widgets[0].settings.style, 'flip');
  assert.equal(layout.pages[0].wallpaper.name, 'bloom');
});

test('a widget moved to another page keeps its place when it is free there, and its settings', () => {
  const layout = { pages: [{ id: 'p1', widgets: [w({ id: 'a' }), w({ id: 'b', x: 8 })] }, { id: 'p2', widgets: [w({ id: 'c', x: 8, y: 5 })] }] };
  const moved = moveWidgetToPage(layout, 0, 'a', 1);
  assert.deepEqual(layout.pages.map((p) => p.widgets.map((x) => x.id)), [['b'], ['c', 'a']]);
  assert.deepEqual(moved, w({ id: 'a' }));
  assert.equal(layout.pages[1].widgets[1], moved);
});

test('a widget moved onto a taken place goes to the first free spot, with a new id if its own is taken there', () => {
  const layout = { pages: [{ id: 'p1', widgets: [w({ id: 'clock-1' })] }, { id: 'p2', widgets: [w({ id: 'clock-1', x: 0, y: 0, w: 6, h: 8 })] }] };
  const moved = moveWidgetToPage(layout, 0, 'clock-1', 1);
  assert.deepEqual([moved.id, moved.x, moved.y, moved.w, moved.h], ['clock-2', 6, 0, 4, 3]);
  assert.deepEqual(layout.pages.map((p) => p.widgets.length), [0, 2]);
});

test('a widget stays where it is when the other page has no room, or is the same page', () => {
  const layout = { pages: [{ id: 'p1', widgets: [w()] }, { id: 'p2', widgets: [w({ id: 'full', x: 0, y: 0, w: 12, h: 8 })] }] };
  const before = JSON.stringify(layout);
  assert.equal(moveWidgetToPage(layout, 0, 'a', 1), null);
  assert.equal(moveWidgetToPage(layout, 0, 'a', 0), null);
  assert.equal(moveWidgetToPage(layout, 0, 'a', 5), null);
  assert.equal(JSON.stringify(layout), before);
});

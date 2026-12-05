# Page Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The editor's Add Page opens a sheet offering a blank page or one of 13 templates, each with a live miniature.

**Architecture:** The templates are data in a new editor module (`web/editor/templates.js`). `model.js` copies one into the
layout (`addPageFrom`). `gallery.js` gets a second sheet, Add Page, sharing the Add Widget sheet's scaffolding, with a
whole-page miniature per card. No shell (Android) change.

**Tech Stack:** plain ES2019 modules, no build; tests with `node --test` (`tests/web/`).

**Spec:** `docs/superpowers/specs/2026-12-05-page-templates-design.md`

## Global Constraints

- Editor code: plain ES2019 modules, no build step, no new dependency. UI text in English.
- Grid 12 × 8 (`GRID` in `web/panel/layout.js`); a page needs at least one widget; widget ids unique within a page.
- The repository is public: no calendar links or names, no `web-page` widget, no coordinates other than Paris
  (`latitude: 48.8566, longitude: 2.3522`; weather also `label: 'Paris'`), in any template.
- Blank page stays, first in the sheet. A new install keeps today's default layout (`web/panel/default-layout.json` untouched).
- Adding a template is one undo step; the new page is appended, selected, and the page panel shown.
- Markets `symbols` at most 20 (`MAX_SYMBOLS`), news `feeds` at most 40 (`MAX_FEEDS`).

## Review Focus

- The same template added twice, or a template whose name matches a page the owner renamed: the new page is named
  `<Name> 2` (then 3…), and editing it leaves both the other page and the template untouched (Task 2 test).
- A news widget in a template shows articles once added, not only in its miniature (miniatures swap in sample
  feeds): every news widget has at least one https feed (Task 1 test).
- Cancel, Escape or a click on the scrim adds nothing and leaves undo unchanged (Task 3 manual check).
- Add Page while the Add Widget sheet is open (or the reverse) opens nothing: one sheet at a time (Task 3 manual check).
- Every template, as the only page of a layout, passes the panel's `parseLayout` (Task 1 test), so Preview and Save
  never refuse it.

---

### Task 1: The templates

**Files:**
- Create: `web/editor/templates.js`
- Test: `tests/web/templates.test.js`

**Interfaces:**
- Produces: `export const TEMPLATES` — an array of 13 `{ key: string, name: string, description: string, duration: number, widgets: Widget[] }`,
  where `Widget` is a layout widget `{ id, type, x, y, w, h, settings }`. Order and keys: `home, my-day, weather, news,
  markets, crypto, world, bedside, kitchen, photo-frame, pc, gaming, spotify`. Names: `Home, My day, Weather, News,
  Markets, Crypto, World, Bedside, Kitchen, Photo frame, PC, Gaming setup, Spotify`.

- [ ] **Step 1: Write the failing tests** in `tests/web/templates.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMPLATES } from '../../web/editor/templates.js';
import { parseLayout, GRID } from '../../web/panel/layout.js';

const manifest = (type) => JSON.parse(readFileSync(new URL(`../../web/widgets/${type}/manifest.json`, import.meta.url), 'utf8'));
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('13 templates in the spec order', () => {
  assert.deepEqual(TEMPLATES.map((t) => t.key), ['home', 'my-day', 'weather', 'news', 'markets', 'crypto', 'world',
    'bedside', 'kitchen', 'photo-frame', 'pc', 'gaming', 'spotify']);
  for (const t of TEMPLATES) assert.ok(t.name && t.description && t.duration >= 5, t.key);
});

test('each template is a page the panel accepts, inside the grid, without overlaps or duplicate ids', () => { … });
  // parseLayout(JSON.stringify({schema: 1, pages: [{id: t.name, duration: t.duration, widgets: t.widgets}]})).error === null
  // every w: 0 <= x, x + w <= GRID.cols, 0 <= y, y + h <= GRID.rows; no pair overlaps; ids unique

test('styles and setting keys exist in each manifest', () => { … });
  // settings.style is one of manifest.settings.style.options[i][0]; every settings key is in manifest.settings

test('nothing private: no web page, no calendar link or name, Paris only', () => { … });
  // no widget of type 'web-page'; every calendar widget has no cal<N>Url and no cal<N>Name with a value;
  // every latitude is 48.8566 and every longitude 2.3522; weather widgets have label 'Paris'

test('lists within limits; every news widget has its own https feeds', () => { … });
  // markets: symbols split on ',' has 1..20 entries; news: feeds is a non-empty array of at most 40 'https://' URLs
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test tests/web/templates.test.js`
Expected: FAIL, cannot find module `web/editor/templates.js`.

- [ ] **Step 3: Write `web/editor/templates.js`**

One `TEMPLATES` array, the 13 pages exactly as the spec's tables give them (types, styles, positions, durations,
symbols, titles, cities, countdown default). Widget ids short and readable (`clock`, `moon`, `calendar`…). Settings:
write each setting the template relies on (style, title, feeds, symbols, period, place fields); leave the rest to the
manifests' defaults. Feeds:
- News: `Markets` = suggested Markets US + Markets Europe (from `docs/feeds/suggested.opml`); `Tech & AI` = suggested AI;
  `Motorcycles`, `Watches`, `Cars` = the spec appendix's lists.
- My day and Kitchen: suggested Markets US + AI. Crypto: suggested Crypto. Photo frame: suggested AI.
Share each feed list as one const in the module rather than repeating it.
Descriptions: one short English line each, from the spec's "For" column.

- [ ] **Step 4: Run the tests to see them pass**

Run: `node --test tests/web/templates.test.js`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add web/editor/templates.js tests/web/templates.test.js
git commit -m "feat(editor): thirteen page templates"
```

### Task 2: Adding a page from a template

**Files:**
- Modify: `web/editor/model.js` (next to `addPage`)
- Test: `tests/web/model.test.js`

**Interfaces:**
- Consumes: a template `{ name, duration, widgets }` (Task 1).
- Produces: `export function addPageFrom(layout, template)` → the new page `{ id, duration, wallpaper: null, widgets }`,
  appended to `layout.pages`. `id` is `template.name`, or `template.name + ' ' + n` with the smallest `n >= 2` not
  taken by a page id. Widgets are deep copies.

- [ ] **Step 1: Write the failing tests** in `tests/web/model.test.js` (import `addPageFrom`)

```js
const TPL = { key: 'weather', name: 'Weather', duration: 45, widgets: [{ id: 'band', type: 'weather', x: 0, y: 0, w: 12, h: 4, settings: { style: 'band', latitude: 48.8566 } }] };

test('a page from a template: appended, its name, duration, no wallpaper, widgets copied deep', () => {
  const layout = { pages: [{ id: 'home', duration: 30, widgets: [] }] };
  const p = addPageFrom(layout, TPL);
  assert.equal(layout.pages[1], p);
  assert.deepEqual([p.id, p.duration, p.wallpaper], ['Weather', 45, null]);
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
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test tests/web/model.test.js`
Expected: FAIL, `addPageFrom` is not exported.

- [ ] **Step 3: Implement `addPageFrom(layout, template)` in `web/editor/model.js`**

Deep copy with `JSON.parse(JSON.stringify(...))` (widgets are plain JSON).

- [ ] **Step 4: Run the web suite**

Run: `node --test tests/web/`
Expected: all pass (the existing `addPage` tests unchanged).

- [ ] **Step 5: Commit**

```bash
git add web/editor/model.js tests/web/model.test.js
git commit -m "feat(editor): add a page from a template"
```

### Task 3: The Add Page sheet

**Files:**
- Modify: `web/editor/gallery.js` (sheet scaffolding shared by both sheets; `pageMiniature`; `openPageSheet`)
- Modify: `web/editor/editor.js:115-121` (the sidebar's Add Page item)
- Modify: `web/editor/editor.css` (after the widget gallery sheet rules, ~line 193)

**Interfaces:**
- Consumes: `TEMPLATES` (Task 1), `addPageFrom(layout, template)` (Task 2), `addPage(layout)` (existing).
- Produces:
  - `export function pageMiniature(ed, pv, widgets)` → unmount function. Like `miniature`, but renders every widget of
    the page and scales the whole frame (`ed.state.device` width × height) to fit `pv`, no cell crop.
  - `export function openPageSheet(ed, onPick)` — `onPick(template | null)` is called once on a card's click
    (`null` for Blank page), after the sheet has closed.
  - `openGallery(ed)` keeps its behaviour; both sheets share one internal `openSheet(title, fill)` with the existing
    close, Escape, Tab trap, focus return, `.sheet` single-instance guard and unmount on close.

- [ ] **Step 1: Share the sheet and add `openPageSheet` and `pageMiniature` in `web/editor/gallery.js`**

Cards: Blank page first (no miniature: an empty `.pv` with a plus icon from `icon('plus')`, name "Blank page",
description "Start from an empty page"), then one card per template: `.pv` with `pageMiniature`, `.n` the name,
`.d` the description. Page cards use a 16:10 preview (class `page` on the gallery: `.gallery.page .card .pv { aspect-ratio: 16 / 10; }`).
First card focused when the sheet opens. Miniatures must not block opening: start them after the sheet is in the DOM.

- [ ] **Step 2: Wire the sidebar in `web/editor/editor.js`**

Add Page calls `openPageSheet(ed, (tpl) => ed.change(() => { tpl ? addPageFrom(state.layout, tpl) : addPage(state.layout); state.page = state.layout.pages.length - 1; state.selected = null; state.panel = 'page'; }))`.

- [ ] **Step 3: Run the web suite**

Run: `node --test tests/web/`
Expected: all pass.

- [ ] **Step 4: Check by hand in the editor with a stubbed tablet API**

Serve `web/` (`python -m http.server 8813 --bind 127.0.0.1 --directory web`), open `/editor/index.html`, stub `fetch`
for `/api/layout` (a two-page layout), `/api/widgets` (manifests of every type under `web/widgets/`), `/api/device`
(`{width: 1920, height: 1200}`), then `import('/editor/editor.js?stub=' + Date.now())`. Check:
1. Add Page opens a sheet titled "Add Page" with 14 cards, Blank page first; the miniatures appear after the sheet.
2. A template card adds a page named after it, selected, page panel shown; the stage shows its widgets.
3. Undo removes that page in one step.
4. Blank page adds an empty page as before (`page-N`).
5. Cancel, Escape and a click on the scrim add nothing; undo stays as it was.
6. With the Add Widget sheet open, Add Page opens nothing (and the reverse).
7. Tab stays inside the sheet; focus returns to Add Page on close.

- [ ] **Step 5: Commit**

```bash
git add web/editor/gallery.js web/editor/editor.js web/editor/editor.css
git commit -m "feat(editor): Add Page offers a blank page or a template"
```

### Task 4: Docs and the K1 check

**Files:**
- Modify: `README.md` (after the "Edit from another device" paragraph, ~line 47: Add Page offers templates)
- Modify: `docs/device-checks.md` (CRLF line endings: keep them) — a "Page templates" section

**Interfaces:** none.

- [ ] **Step 1: Write the docs**

README: one or two sentences where the editor's pages are described. `docs/device-checks.md`: a short section with
the K1 check below.

- [ ] **Step 2: K1 check (owner's tablet; do not Save)**

Install the debug build (`adb install -r`, keeps the owner's layout). In the real editor: Add Page → Home, then
Add Page → Kitchen; **Preview on Tablet**; on the K1 both pages show, the calendar asks for a link, the weather is
Paris, the news widgets load articles. Then **Discard**. Check the tablet's `files/layout.json` md5 is still the
owner's (`74f3225b7e4126b133db2575b4f6ce23`); if not, push `layout-v13.json` back.

- [ ] **Step 3: Commit**

```bash
git add README.md docs/device-checks.md
git commit -m "docs: page templates"
```

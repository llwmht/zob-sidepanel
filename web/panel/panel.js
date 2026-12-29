// Panel runtime: loads the layout, mounts widgets on the grid, rotates and swipes between pages.
import { bridge } from '../shared/bridge.js';
import { parseLayout, readStored } from './layout.js';
import { createRotation, ruleHolds } from './rotation.js';
import { renderPage, loadManifests } from '../shared/render.js';
import { isNight, burnInOffset } from './night.js';
import { createGlassLayer } from '../shared/glass-layer.js';
import { nextSlide } from '../shared/look.js';
import { dirOf, createSlider } from './slide.js';
import { createOverlay } from './overlay.js';

const BANNER_MS = 30000;
const SWIPE_PX = 60;
const WARM_MS = 5000; // how long before automatic rotation shows a page its widgets fetch their data
const PC_POLL_MS = 10000;

function showBanner(text) {
  const b = document.getElementById('banner');
  b.textContent = text;
  b.hidden = false;
  setTimeout(() => { b.hidden = true; }, BANNER_MS);
}

/** {layout, own}: `own` is false for the default layout, whose settings are not the owner's. */
async function loadLayout() {
  let stored = null;
  try { stored = await readStored(bridge.call); } catch (e) { showBanner('Layout not loaded: ' + e.message + '. Showing the default layout'); }
  if (typeof stored === 'string') {
    const parsed = parseLayout(stored);
    if (parsed.layout) return { layout: parsed.layout, own: true };
    showBanner('Layout ignored: ' + parsed.error + '. Showing the default layout');
  }
  const fallback = parseLayout(await (await fetch('default-layout.json')).text());
  return { layout: fallback.layout, own: false };
}

// Read by widgets through ctx.active(): polling widgets only refresh while they can be seen.
let currentIndex = 0;
let dimmed = null;
let glassLayer = null;
let overlay = null; // the reader overlay (overlay.js); widgets reach it through ctx.overlay
let wallpapers = null; // {look, pages, slide}: the tablet's look, each page's own wallpaper, the slideshow's current one
let shownWallpaper = '';
let fadeTimer = 0;
const FADE_MS = 600; // matches the #glass-host transition in panel.css
// Whether the selected computer answers, for the pages shown only then; null while not known (they show).
let pcOnline = null;

/** Keeps pcOnline fresh from the app's `pc.list`, which answers from what it knows and probes in the background. */
function watchPc() {
  const ask = () => {
    if (dimmed || document.visibilityState !== 'visible') return; // nothing rotates into view: leave the computers alone
    bridge.call('pc.list')
      .then((list) => { pcOnline = Array.isArray(list) ? list.some((pc) => pc.selected && pc.online) : null; })
      .catch(() => { pcOnline = null; }); // outside the app
  };
  ask();
  setInterval(ask, PC_POLL_MS);
}

// Per page: callbacks widgets registered with ctx.onWarm(fn), called when the page is about to be shown.
const warmers = [];

// Per page: callbacks widgets registered with ctx.onShow(fn), called the moment the page can be seen.
const showers = [];

/** Lets the widgets of page `i` fetch once before it shows. Not at night or with the screen off: nothing will be seen. */
function warm(i) {
  if (dimmed || document.visibilityState !== 'visible') return;
  for (const fn of warmers[i] || []) { try { fn(); } catch (e) { /* one widget must not stop the others */ } }
}

/** Tells the widgets of the current page that it can now be seen: shown, woken from the night, or the screen back on. */
function shown() {
  if (dimmed || document.visibilityState !== 'visible') return;
  for (const fn of showers[currentIndex] || []) { try { fn(); } catch (e) { /* one widget must not stop the others */ } }
}

/** The uploaded wallpaper, or null when there is none (404): the look then falls back to a generated one. */
function loadWallpaperImage() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/wallpaper';
  });
}

/** One glass draw for the panes on screen: the current page's cells and the page control. */
function redrawGlass() {
  if (!glassLayer || dimmed) return;
  const dots = document.getElementById('dots');
  const cells = Array.from(document.querySelectorAll('#pages .page.current > .cell'));
  glassLayer.redraw(dots.hidden ? cells : cells.concat([dots]));
}

function render(layout) {
  const root = document.getElementById('pages');
  return layout.pages.map((page, pageIndex) => {
    const el = document.createElement('section');
    el.className = 'page';
    warmers[pageIndex] = new Set();
    showers[pageIndex] = new Set();
    const makeCtx = (w) => ({
      settings: w.settings,
      fetch: (url, opts) => fetch(url, opts),
      bridge,
      active: () => pageIndex === currentIndex && !slider.running() && !dimmed && document.visibilityState === 'visible',
      onWarm: (fn) => { warmers[pageIndex].add(fn); return () => warmers[pageIndex].delete(fn); },
      onShow: (fn) => { showers[pageIndex].add(fn); return () => showers[pageIndex].delete(fn); },
      overlay: (el) => overlay.open(el),
    });
    renderPage(el, page, makeCtx);
    root.appendChild(el);
    return el;
  });
}

/** The wallpaper for page `i`: its own, else the slideshow's, else the tablet's. */
function wallpaperOf(i) {
  return wallpapers.pages[i] || wallpapers.slide || wallpapers.look.wallpaper;
}

/** Shows page i's wallpaper; a change fades the glass out and in. */
function showWallpaper(i) {
  const wp = wallpaperOf(i), key = JSON.stringify(wp);
  if (key === shownWallpaper) return;
  const first = !shownWallpaper;
  shownWallpaper = key;
  const host = document.getElementById('glass-host');
  // The glass fades back in once the new wallpaper is drawn (a large one can take a second or two on the tablet).
  const swap = () => glassLayer.setLook(Object.assign({}, wallpapers.look, { wallpaper: wp })).then(() => { if (shownWallpaper === key) host.classList.remove('fading'); });
  clearTimeout(fadeTimer);
  if (first) { swap(); return; }
  host.classList.add('fading');
  fadeTimer = setTimeout(swap, FADE_MS);
}

/** The slideshow: every `minutes`, the next wallpaper of its list for the pages without their own. */
function wireSlideshow(look) {
  const show = look.slideshow;
  if (!show.on || !show.names.length) return;
  wallpapers.slide = show.names.indexOf(look.wallpaper.name) >= 0 && look.wallpaper.kind === 'generated' ? look.wallpaper : nextSlide(show, null, Math.random());
  showWallpaper(currentIndex);
  setInterval(() => {
    wallpapers.slide = nextSlide(show, wallpapers.slide, Math.random());
    showWallpaper(currentIndex);
  }, show.minutes * 60000);
}

const cellsOf = (pageEl) => Array.from(pageEl.children).filter((c) => c.classList.contains('cell'));

// One page slide at a time (slide.js). A page wakes its widgets when it lands: their first renders would stall the
// slide on the K1. A slide cut short by another change never wakes the page it was bringing in.
const slider = createSlider({
  raf: (fn) => requestAnimationFrame(fn),
  caf: (id) => cancelAnimationFrame(id),
  cellsOf,
  glass: {
    measure: (cells) => { if (glassLayer) glassLayer.measure(cells); },
    redraw: (cells, opts) => { if (glassLayer && !dimmed) glassLayer.redraw(cells, opts); },
  },
  onLand: () => { placeNear(); redrawGlass(); shown(); },
});

// The pages a slide can bring in next, kept painted just off screen: a page never drawn takes the K1 a few hundred ms
// to paint, which would stall the first frames of its slide.
let pageList = [];
let ahead = null; // the page rotation is about to show: not always a neighbour, since rotation skips pages
function placeNear() {
  const n = pageList.length;
  const next = (currentIndex + 1) % n, prev = (currentIndex + n - 1) % n;
  pageList.forEach((el, i) => {
    const near = n > 1 && i !== currentIndex && (i === next || i === prev || i === ahead);
    el.classList.toggle('near', near);
    if (!el.classList.contains('sliding')) el.style.transform = near ? 'translateX(' + (i === next ? 100 : -100) + '%)' : '';
  });
}

/** Shows page `index`. cause: 'rotation' or 'next' (slides left), 'prev' (slides right), 'start' (no slide). */
function show(pageEls, index, cause) {
  pageList = pageEls;
  slider.end(false);
  const from = currentIndex;
  currentIndex = index;
  if (wallpapers) showWallpaper(index);
  const slides = cause !== 'start' && from !== index && pageEls[from] && !dimmed && document.visibilityState === 'visible' &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dots = document.getElementById('dots');
  if (slides) slider.start(pageEls[from], pageEls[index], dirOf(cause), dots.hidden ? [] : [dots]);
  pageEls.forEach((el, i) => el.classList.toggle('current', i === index));
  Array.from(document.querySelectorAll('#dots i')).forEach((d, i) => d.classList.toggle('on', i === index));
  if (!slides) { placeNear(); redrawGlass(); shown(); }
  return index;
}

function wireSwipes(rotation, pageEls) {
  for (const edge of document.querySelectorAll('.edge')) {
    let startX = null;
    edge.addEventListener('pointerdown', (e) => { startX = e.clientX; edge.setPointerCapture(e.pointerId); });
    edge.addEventListener('pointerup', (e) => {
      if (startX === null) return;
      const dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) < SWIPE_PX) return;
      const i = dx < 0 ? show(pageEls, rotation.next(), 'next') : show(pageEls, rotation.prev(), 'prev');
      rotation.touch();
      // The page now shown fetches at once, and its neighbours, which a next swipe would show.
      const n = pageEls.length;
      new Set([i, (i + 1) % n, (i + n - 1) % n]).forEach(warm);
    });
  }
}

async function start() {
  const { layout, own } = await loadLayout();
  // Known before the first draw, so a widget whose manifest turns glass off never shows a pane for a moment. The Web
  // page is not one: it switches its glass from its frame when it mounts (its module can load after the first draw), so a
  // Bare page can show a pane for a moment.
  await loadManifests(layout.pages.reduce((types, p) => types.concat(p.widgets.map((w) => w.type)), []));
  const pageEls = render(layout);
  const dots = document.getElementById('dots');
  dots.hidden = layout.pages.length < 2;
  dots.innerHTML = layout.pages.map(() => '<i></i>').join('');
  wallpapers = { look: layout.settings.look, pages: layout.pages.map((p) => p.wallpaper), slide: null };
  glassLayer = createGlassLayer(document.getElementById('glass-host'), { look: layout.settings.look, loadImage: loadWallpaperImage });
  shownWallpaper = JSON.stringify(layout.settings.look.wallpaper);
  wireSlideshow(layout.settings.look);
  window.addEventListener('resize', redrawGlass);
  document.getElementById('pages').addEventListener('glasschange', redrawGlass);
  const rotation = createRotation({
    pages: layout.pages.map((p) => p.duration),
    enabled: layout.rotation.enabled,
    pauseAfterTouch: layout.rotation.pauseAfterTouch,
    now: () => Date.now(),
    visible: (i) => ruleHolds(layout.pages[i].show, new Date(), pcOnline),
  });
  // Only rotation reads the rules: with it off, or a single page, the computers are left alone.
  if (layout.rotation.enabled && layout.pages.length > 1 && layout.pages.some((p) => p.show && p.show.when === 'pc')) watchPc();
  overlay = createOverlay({
    host: document.getElementById('overlay'),
    rotation,
    onChange: (open) => document.body.classList.toggle('overlay-open', open),
  });
  show(pageEls, rotation.current(), 'start');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') overlay.close(); else shown(); }); // the screen turned back on
  const touched = () => { rotation.touch(); overlay.touch(); };
  document.addEventListener('pointerdown', touched);
  // Sent by the app for every touch, including touches inside framed pages (and the reader) that the panel cannot see.
  window.addEventListener('sidepanel:touch', touched);
  wireSwipes(rotation, pageEls);
  let warmed = null; // the page last warmed up, so each upcoming page fetches once per arrival
  setInterval(() => {
    overlay.tick(); // first: a reader closed for idling releases the rotation before it ticks
    if (rotation.tick()) show(pageEls, rotation.current(), 'rotation');
    const next = rotation.upcoming(WARM_MS);
    if (next !== warmed) {
      if (next !== null) warm(next);
      ahead = next;
      // Not during a slide: painting a page would stall its frames, and the slide places the pages when it lands.
      if (!slider.running()) placeNear();
    }
    warmed = next;
  }, 1000);
  // The app remembers the schedule: the default layout must not turn the owner's off.
  if (own) bridge.call('setNight', layout.settings.night).catch(() => { /* outside the app: dim only */ });
  wireNight(layout.settings.night);
  if (layout.settings.burnInGuard) wireBurnInGuard();
}

const AWAKE_MS = 60000;
const BURN_IN_MS = 2 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/**
 * Night: a dimmed black clock at the lowest brightness during the configured hours; a touch shows the panel
 * for a minute. The schedule is also sent to the app, which turns the screen off in "off" mode.
 */
function wireNight(night) {
  const nightEl = document.getElementById('night');
  const clock = document.getElementById('night-clock');
  const nightNow = () => night.enabled && isNight(new Date(), night.from, night.to);
  // A panel (re)started at night stays awake for a minute first: after a reboot, a crash or a reload while
  // someone is using the device, the screen must not dim or turn off under their finger.
  let awakeUntil = Date.now() + AWAKE_MS;
  // dimmed starts null: the first update always sets the brightness, so a reload during the night cannot leave it at 1/255.
  const update = () => {
    const now = new Date();
    const want = nightNow() && Date.now() >= awakeUntil;
    if (want !== dimmed) {
      dimmed = want;
      nightEl.hidden = !want;
      if (want) overlay.close();
      // The wallpaper is hidden at night; the glass draws again when the panel wakes.
      document.getElementById('glass-host').style.visibility = want ? 'hidden' : '';
      if (!want) { redrawGlass(); shown(); }
      bridge.call('setBrightness', { level: want ? 1 : -1 }).catch(() => {});
      // In "off" mode the app also turns the screen off (it checks the mode and its permission itself).
      // Not from behind the drawer or another app: someone is using the tablet there.
      if (want && document.visibilityState === 'visible') bridge.call('nightScreenOff').catch(() => {});
    }
    if (want) clock.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
  };
  // Any touch during the night keeps the panel awake for another minute.
  const wake = () => { if (nightNow()) { awakeUntil = Date.now() + AWAKE_MS; update(); } };
  document.addEventListener('pointerdown', wake);
  window.addEventListener('sidepanel:touch', wake);
  // The screen came back on during the night with no touch (the power button, the charger): in "off" mode the app turns
  // it off again after a minute. A touch meanwhile wakes the panel, which asks by itself when it dims again.
  let offTimer = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(offTimer);
    if (document.visibilityState === 'visible' && dimmed) offTimer = setTimeout(() => { if (dimmed) bridge.call('nightScreenOff').catch(() => {}); }, AWAKE_MS);
  });
  update();
  setInterval(update, 5000);
}

/** Moves the panel and the night clock a few pixels every two minutes so static parts do not mark the screen. */
function wireBurnInGuard() {
  let step = 0;
  setInterval(() => {
    const o = burnInOffset(++step);
    const t = 'translate(' + o.x + 'px, ' + o.y + 'px)';
    document.getElementById('stage').style.transform = t;
    document.getElementById('night-clock').style.transform = t;
    redrawGlass();
  }, BURN_IN_MS);
}

start().catch((e) => showBanner('Panel failed to start: ' + (e && e.message ? e.message : e)));

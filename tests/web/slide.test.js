import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE_MS, ease, offsets, dirOf, createSlider } from '../../web/panel/slide.js';

test('ease goes from 0 to 1, always forward, fast first', () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  for (let i = 1; i <= 10; i++) assert.ok(ease(i / 10) > ease((i - 1) / 10), `at ${i / 10}`);
  assert.ok(ease(0.5) > 0.5);
  assert.equal(SLIDE_MS, 400);
});

test('offsets move both pages by a screen width, in the direction of the change', () => {
  assert.deepEqual(offsets(0, 1), { out: 0, in: 100 });
  assert.deepEqual(offsets(1, 1), { out: -100, in: 0 });
  assert.deepEqual(offsets(1, -1), { out: 100, in: 0 });
  assert.deepEqual(offsets(0, -1), { out: 0, in: -100 });
  assert.equal(offsets(0.5, 1).out, -100 * ease(0.5));
  assert.equal(offsets(0.5, 1).in - offsets(0.5, 1).out, 100, 'the two pages stay side by side');
  assert.deepEqual(offsets(1.3, 1), offsets(1, 1));
  assert.deepEqual(offsets(-0.2, 1), offsets(0, 1));
});

test('rotation and next go left; prev goes right (wrap-around included: the cause decides, not the index)', () => {
  assert.equal(dirOf('rotation'), 1);
  assert.equal(dirOf('next'), 1);
  assert.equal(dirOf('prev'), -1);
});

// Fakes for the slider: pages with cells, a glass spy and a manual animation-frame queue.
function page(name) {
  const classes = new Set();
  const cells = [0, 1].map((i) => ({ name: name + i, classList: { contains: (c) => c === 'cell' } }));
  return { name, style: { transform: '' }, children: cells, cells, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } };
}
function rig() {
  const frames = new Map();
  let id = 0;
  const log = { measured: [], redraws: [], landed: 0, cancelled: [] };
  const slider = createSlider({
    raf: (fn) => { frames.set(++id, fn); return id; },
    caf: (i) => { log.cancelled.push(i); frames.delete(i); },
    cellsOf: (p) => p.cells,
    glass: { measure: (cells) => log.measured.push(cells.map((c) => c.name)), redraw: (cells, opts) => log.redraws.push([cells.length, opts]) },
    onLand: () => { log.landed++; },
  });
  const frame = (now) => { const [k, fn] = [...frames][0]; frames.delete(k); fn(now); };
  return { slider, log, frame };
}

test('the arriving page is measured where it will land, not where it waits off screen', () => {
  const { slider, log } = rig();
  const a = page('a'), b = page('b');
  b.style.transform = 'translateX(100%)'; // parked off screen as a neighbour
  let seen = null;
  const spy = (cells) => { seen = b.style.transform; log.measured.push(cells); };
  const s2 = createSlider({ raf: () => 1, caf() {}, cellsOf: (p) => p.cells, glass: { measure: spy, redraw() {} }, onLand() {} });
  s2.start(a, b, 1, []);
  assert.equal(seen, '', 'no transform while measuring');
  assert.equal(b.style.transform, 'translateX(100%)', 'then placed back at the start of the slide');
  slider.end(false);
});

test('a slide runs from its first frame, draws both pages every frame and lands once', () => {
  const { slider, log, frame } = rig();
  const a = page('a'), b = page('b');
  slider.start(a, b, 1, ['dots']);
  frame(1000); // a late first frame is the slide's time zero, not a jump to the end
  assert.equal(b.style.transform, 'translateX(100%)');
  assert.ok(slider.running());
  frame(1200);
  assert.ok(a.style.transform.startsWith('translateX(-'));
  frame(1400);
  assert.equal(slider.running(), false);
  assert.equal(log.landed, 1);
  assert.equal(a.style.transform, '');
  assert.equal(b.style.transform, '');
  assert.equal(a.classList.contains('sliding'), false);
  assert.deepEqual(log.redraws.map(([n]) => n), [5, 5, 5], 'two pages of two cells, and the dots');
  assert.ok(log.redraws.every(([, o]) => o.moving));
});

test('a change during a slide ends the first one without waking the page in between', () => {
  const { slider, log, frame } = rig();
  const a = page('a'), b = page('b'), c = page('c');
  slider.start(a, b, 1, []);
  frame(0);
  frame(100);
  slider.start(b, c, 1, []);
  assert.equal(log.landed, 0, 'b never lands: its widgets stay asleep');
  assert.equal(log.cancelled.length, 1);
  assert.equal(a.style.transform, '');
  assert.equal(a.classList.contains('sliding'), false);
  assert.ok(c.classList.contains('sliding'));
  frame(200);
  frame(600);
  assert.equal(log.landed, 1, 'only c lands');
});

// A page slide: the leaving page goes out one side while the next comes in from the other (spec 2026-12-03-page-slide).

export const SLIDE_MS = 400;

const clamp = (t) => Math.min(1, Math.max(0, t));

/** Cubic ease-out: fast start, soft landing. */
export function ease(t) {
  return 1 - Math.pow(1 - clamp(t), 3);
}

/** Where both pages are at progress `t`, in percent of the screen width. dir 1: next (leaves to the left), -1: previous. */
export function offsets(t, dir) {
  const p = ease(t) * 100;
  return { out: -dir * p + 0, in: dir * (100 - p) + 0 }; // + 0 turns -0 into 0
}

/** The slide's direction from what changed the page: rotation and the right-edge swipe go to the next page. */
export function dirOf(cause) {
  return cause === 'prev' ? -1 : 1;
}

/**
 * Runs one page slide at a time. `glass`: {measure(cells), redraw(cells, {moving: true})}; `onLand()` runs when a slide
 * reaches its end (the panel draws the glass at rest and wakes the new page's widgets), never for a slide cut short.
 */
export function createSlider({ raf, caf, cellsOf, glass, onLand }) {
  let run = null; // {out, in, frame}

  /** Stops the running slide at once, both pages back in place; `land`: the new page has arrived (onLand). */
  function end(land) {
    if (!run) return;
    caf(run.frame);
    for (const el of [run.out, run.in]) { el.style.transform = ''; el.classList.remove('sliding'); }
    run = null;
    if (land) onLand();
  }

  /** Slides `outEl` away and `inEl` in (dir 1: to the left); `extra`: other glass cells drawn each frame (the dots). */
  function start(outEl, inEl, dir, extra) {
    end(false);
    const moving = cellsOf(outEl).concat(cellsOf(inEl), extra || []);
    inEl.style.transform = ''; // measured where it will land, not where it waited off screen
    glass.measure(cellsOf(inEl));
    const place = (t) => {
      const o = offsets(t, dir);
      outEl.style.transform = 'translateX(' + o.out + '%)';
      inEl.style.transform = 'translateX(' + o.in + '%)';
    };
    place(0);
    outEl.classList.add('sliding');
    inEl.classList.add('sliding');
    let t0 = null; // the first frame's time: a late first frame starts the slide, it does not skip it
    const step = (now) => {
      if (t0 === null) t0 = now;
      const t = (now - t0) / SLIDE_MS;
      place(t);
      glass.redraw(moving, { moving: true });
      if (t >= 1) end(true);
      else run.frame = raf(step);
    };
    run = { out: outEl, in: inEl, frame: raf(step) };
  }

  return { start, end, running: () => run !== null };
}

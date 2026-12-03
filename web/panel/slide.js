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

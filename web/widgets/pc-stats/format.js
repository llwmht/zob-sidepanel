// Pure helpers for the PC stats widget (tested in tests/web/pc-stats.test.js).

/** 'hot' from warn + 10, 'warn' from warn, else 'ok' (also for no reading). */
export function level(value, warn) {
  if (typeof value !== 'number') return 'ok';
  return value >= warn + 10 ? 'hot' : value >= warn ? 'warn' : 'ok';
}

export function formatTemp(c) {
  return typeof c === 'number' ? Math.round(c) + ' °C' : '—';
}

/** (9.83, 16) → "9.8 / 16 GB". */
export function formatGB(used, total) {
  return used.toFixed(1) + ' / ' + Number(total.toFixed(1)) + ' GB';
}

/** The note under the CPU tile (e.g. "Run the agent as administrator…"), or ''. */
export function cpuNote(stats) {
  return (stats && stats.cpu && stats.cpu.note) || '';
}

/**
 * SVG path through `points` spread over `w`, scaled into `h` (top = high). Nulls are skipped.
 * `range` [lo, hi] fixes the scale so two series can share one chart; default is the points' own min/max.
 */
export function sparkPath(points, w, h, range) {
  const vals = points.filter((p) => typeof p === 'number');
  if (vals.length === 0) return '';
  const lo = range ? range[0] : Math.min(...vals);
  const hi = range ? range[1] : Math.max(...vals);
  const span = hi - lo || 1;
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  let d = '';
  points.forEach((p, i) => {
    if (typeof p !== 'number') return;
    const y = h - Math.min(1, Math.max(0, (p - lo) / span)) * h;
    d += (d ? 'L' : 'M') + +(i * step).toFixed(1) + ',' + +y.toFixed(1);
  });
  return d;
}

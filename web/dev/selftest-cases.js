// What selftest.js draws and how it judges it. No DOM here: tested in tests/web/selftest.test.js.
import { defaults } from './widget-list.js';

export const SLOW_MS = 500;

/** One case per style and size: the default size, a small square and the whole page. */
export function casesFor(type, manifest) {
  const d = manifest.defaultSize || { w: 4, h: 2 };
  const sizes = [[d.w, d.h], [2, 2], [12, 8]].filter(([w, h], i, all) => all.findIndex((s) => s[0] === w && s[1] === h) === i);
  const style = manifest.settings && manifest.settings.style;
  const names = style && style.options ? style.options.map(([value]) => value) : [''];
  const out = [];
  for (const name of names) for (const [w, h] of sizes) {
    out.push({ type, style: name, w, h, settings: Object.assign(defaults(manifest), name ? { style: name } : {}) });
  }
  return out;
}

/** `{level: 'error' | 'slow' | 'ok', text}` from what one case left: thrown errors, the cell's error text, whether it drew anything, the time. */
export function verdict({ errors, cellError, empty, ms }) {
  if (cellError) return { level: 'error', text: cellError };
  if (errors.length) return { level: 'error', text: errors[0] };
  if (empty) return { level: 'error', text: 'Nothing drawn' };
  if (ms > SLOW_MS) return { level: 'slow', text: Math.round(ms) + ' ms' };
  return { level: 'ok', text: '' };
}

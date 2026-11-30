// Look settings (layout.settings.look): the wallpaper, the glass options and the solid switch.
// Malformed values fall back to their defaults and numbers are clamped to their slider ranges.
import { WALLPAPER_NAMES } from './wallpapers.js';

const preset = (refraction, edge, fringe, highlight, blur, saturation, dim, shadow) =>
  ({ refraction, edge, fringe, highlight, blur, saturation, dim, shadow });

export const GLASS_PRESETS = {
  clear: preset(0.75, 32, 0.10, 0.12, 0.8, 1.1, 0.16, 0.28),
  frosted: preset(0.8, 30, 0.08, 0.45, 14, 1.4, 0.30, 0.25),
  subtle: preset(0.5, 24, 0.04, 0.2, 4, 1.15, 0.22, 0.20),
};

const RANGES = {
  refraction: [0, 3], edge: [8, 80], fringe: [0, 0.6], highlight: [0, 1],
  blur: [0, 20], saturation: [0.8, 1.8], dim: [0, 0.7], shadow: [0, 0.6],
};
const PRESET_NAMES = ['clear', 'frosted', 'subtle', 'custom'];

export const DEFAULT_LOOK = {
  wallpaper: { kind: 'generated', name: 'strands', seed: 7 },
  glass: Object.assign({ preset: 'clear' }, GLASS_PRESETS.clear),
  solid: false,
};

const obj = (v) => (v && typeof v === 'object' ? v : {});

/** A complete look from anything; never throws, always a fresh object. */
export function parseLook(raw) {
  const src = obj(raw);
  const w = obj(src.wallpaper);
  const g = obj(src.glass);
  const glass = { preset: g.preset === undefined ? 'clear' : PRESET_NAMES.indexOf(g.preset) >= 0 ? g.preset : 'custom' };
  for (const key of Object.keys(RANGES)) {
    const v = g[key];
    const [lo, hi] = RANGES[key];
    glass[key] = typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : GLASS_PRESETS.clear[key];
  }
  return {
    wallpaper: {
      kind: w.kind === 'image' ? 'image' : 'generated',
      name: WALLPAPER_NAMES.indexOf(w.name) >= 0 ? w.name : 'strands',
      seed: Number.isSafeInteger(w.seed) && w.seed >= 0 ? w.seed : 7,
    },
    glass,
    solid: src.solid === true,
  };
}

const linear = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };

/** WCAG relative luminance of an sRGB colour with 0-255 channels. */
export function relativeLuminance(r, g, b) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** Nearest-rank percentile, p in 0..1; 0 for no values. */
export function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}

/** Pane dim that keeps white text at 4.5:1 over the pane's 90th-percentile luminance, capped at 0.7. */
export function autoDim(setting, l90) {
  return l90 > 0 ? Math.min(0.7, Math.max(setting, 1 - 0.18 / l90)) : setting;
}

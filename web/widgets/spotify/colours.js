// Three colours from a cover: vivid main, darker second, light accent. Greyscale or empty covers get GREY.
export const GREY = ['#3a3a3c', '#1c1c1e', '#d1d1d6'];

function hsl2hex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return '#' + f(0) + f(8) + f(4);
}

const BINS = 24;

/** rgba: flat RGBA bytes (canvas getImageData().data). The hue is the heaviest bin of a vivid-weighted histogram. */
export function pickColours(rgba) {
  const bins = Array.from({ length: BINS }, () => ({ w: 0, x: 0, y: 0, s: 0, l: 0 }));
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i] / 255, g = rgba[i + 1] / 255, b = rgba[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) continue;
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * Math.PI / 3;
    const wt = s * (1 - Math.abs(2 * l - 1)); // vivid mid-tones count most, near-black and near-white barely
    const k = bins[Math.floor(h / (2 * Math.PI) * BINS) % BINS];
    k.w += wt; k.x += wt * Math.cos(h); k.y += wt * Math.sin(h); k.s += wt * s; k.l += wt * l;
    total += wt;
  }
  const pixels = rgba.length / 4;
  if (!pixels || total / pixels < 0.06) return GREY; // shortcut: absolute cut-off, tune on real covers
  const k = bins.reduce((m, c) => (c.w > m.w ? c : m));
  const hue = (Math.atan2(k.y, k.x) * 180 / Math.PI + 360) % 360;
  const s = Math.max(0.8, k.s / k.w), l = Math.min(0.65, Math.max(0.5, k.l / k.w));
  return [hsl2hex(hue, s, l), hsl2hex(hue, 0.6, 0.18), hsl2hex(hue, 0.7, 0.82)];
}

const cache = new Map(); // url → promise, oldest asked first
const CACHE_MAX = 20; // a PC cover's url is the whole image (data: URL)

/** Resolves the three colours of the cover at url; GREY on any error (CORS, decode, no canvas), not cached. */
export function coverColours(url) {
  const hit = cache.get(url);
  if (hit) { cache.delete(url); cache.set(url, hit); return hit; }
  const p = new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 24;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 24, 24);
          resolve(pickColours(ctx.getImageData(0, 0, 24, 24).data));
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    } catch { resolve(null); }
  }).then((c) => {
    if (!c && cache.get(url) === p) cache.delete(url);
    return c || GREY;
  });
  cache.set(url, p);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return p;
}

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

/** rgba: flat RGBA bytes (canvas getImageData().data). The hue is the saturation-weighted circular mean. */
export function pickColours(rgba) {
  let x = 0, y = 0, w = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i] / 255, g = rgba[i + 1] / 255, b = rgba[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) continue;
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * Math.PI / 3;
    const wt = s * (1 - Math.abs(2 * l - 1)); // vivid mid-tones count most, near-black and near-white barely
    x += wt * Math.cos(h); y += wt * Math.sin(h); w += wt;
  }
  if (w < 0.5) return GREY; // shortcut: absolute threshold, tune if real covers come out grey
  const hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  return [hsl2hex(hue, 0.85, 0.55), hsl2hex(hue, 0.6, 0.18), hsl2hex(hue, 0.7, 0.82)];
}

const cache = new Map();

/** Resolves the three colours of the cover at url; GREY on any error (CORS, decode, no canvas). */
export function coverColours(url) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve) => {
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
          } catch { resolve(GREY); }
        };
        img.onerror = () => resolve(GREY);
        img.src = url;
      } catch { resolve(GREY); }
    }));
  }
  return cache.get(url);
}

// Colour weather icons drawn in a 64x64 box. Ported from protos/liquid-glass/weather.html.
const CLOUD = 'M18 50h28a11 11 0 0 0 1-22a15 15 0 0 0-28-3a11 11 0 0 0-1 25z';
const BLUE = '#64d2ff';
const sunG = (cx, cy, r) => Array.from({ length: 8 }, (_, i) => {
  const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
  return `<line x1="${cx + c * (r + 4)}" y1="${cy + s * (r + 4)}" x2="${cx + c * (r + 9)}" y2="${cy + s * (r + 9)}" stroke="#ffd60a" stroke-width="3.4" stroke-linecap="round"/>`;
}).join('') + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffd60a"/>`;
const moonG = (cx, cy, r) => `<path d="M${cx},${cy - r}A${r},${r} 0 1 0 ${cx + r * .95},${cy + r * .3}A${r * .78},${r * .78} 0 0 1 ${cx},${cy - r}z" fill="#e5e5ea"/>`;
const cloudG = (fill, t = '') => `<path d="${CLOUD}" fill="${fill}" transform="${t}"/>`;
const line = (x, y, dx, dy, stroke, w) => `<line x1="${x}" y1="${y}" x2="${x + dx}" y2="${y + dy}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
const drops = (pts, dy, w) => pts.map(([x, y]) => line(x, y, -4, dy, BLUE, w)).join('');
const flake = (x, y) => line(x - 4, y, 8, 0, '#fff', 2.6) + line(x, y - 4, 0, 8, '#fff', 2.6) + line(x - 3, y - 3, 6, 6, '#fff', 2.6) + line(x - 3, y + 3, 6, -6, '#fff', 2.6);
const GREY = '#aeb4bf';

function inner(kind) {
  switch (kind) {
    case 'sun': return sunG(32, 32, 13);
    case 'night': return moonG(32, 32, 18);
    case 'partly': return sunG(24, 23, 10) + cloudG('#f2f2f7', 'translate(6 6) scale(.88)');
    case 'partly-night': return moonG(24, 23, 13) + cloudG('#f2f2f7', 'translate(6 6) scale(.88)');
    case 'cloud': return cloudG('#e5e5ea', 'translate(-1 -6)');
    case 'fog': return cloudG('#d1d1d6', 'translate(-1 -10)') + [[16, 44, 32], [22, 51, 30], [16, 58, 26]].map(([x, y, w]) => line(x, y, w, 0, GREY, 3.4)).join('');
    case 'drizzle': return cloudG(GREY, 'translate(-1 -12)') + drops([[22, 47], [32, 51], [42, 47]], 5, 2.6);
    case 'rain': return cloudG(GREY, 'translate(-1 -12)') + drops([[22, 46], [32, 50], [42, 46]], 10, 3.6);
    case 'sleet': return cloudG(GREY, 'translate(-1 -12)') + drops([[24, 46]], 10, 3.6) + flake(40, 52);
    case 'snow': return cloudG(GREY, 'translate(-1 -12)') + flake(22, 48) + flake(32, 55) + flake(42, 48);
    case 'storm': return cloudG('#636366', 'translate(-1 -12)') + '<path d="M34 36l-9 14h7l-3 11l11-15h-7z" fill="#ffd60a"/>';
    default: return cloudG('#e5e5ea');
  }
}

export const wxIcon = (kind, px) => `<svg width="${px}" height="${px}" viewBox="0 0 64 64" style="flex:none;display:block;overflow:visible">${inner(kind)}</svg>`;
export const wxIconAt = (kind, x, y, px) => `<svg x="${x}" y="${y}" width="${px}" height="${px}" viewBox="0 0 64 64" overflow="visible">${inner(kind)}</svg>`;

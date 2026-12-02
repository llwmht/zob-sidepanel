// One inline-SVG line icon set (24 grid, stroke 1.9, round caps). Monochrome: colour comes from currentColor.
// Shapes with class="f" are filled instead of stroked (transport keys).
const P = (d, f) => '<path d="' + d + '"' + (f ? ' class="f"' : '') + '/>';
const R = (x, y, w, h, rx, f) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '"' + (f ? ' class="f"' : '') + '/>';
const CLOUD = 'M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9 3.5 3.5 0 0 1 17 15z';

const SHAPES = {
  folder: P('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'),
  mic: R(9, 3, 6, 11, 3) + P('M5 11a7 7 0 0 0 14 0M12 18v3'),
  'mic-off': R(9, 3, 6, 11, 3) + P('M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16'),
  speaker: P('M4 10v4h4l5 4V6L8 10z') + P('M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11'),
  headphones: P('M4 15v-3a8 8 0 0 1 16 0v3') + R(3, 14, 4, 6, 1.5) + R(17, 14, 4, 6, 1.5),
  lock: R(5, 11, 14, 10, 2) + P('M8 11V8a4 4 0 0 1 8 0v3'),
  power: P('M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0'),
  moon: P('M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z'),
  restart: P('M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4'),
  screen: R(3, 4, 18, 12, 2) + P('M9 20h6M12 16v4'),
  keyboard: R(2.5, 6, 19, 12, 2) + P('M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7 14h10'),
  link: P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  play: P('M7 4.5v15l12-7.5z', true),
  pause: R(6, 5, 4, 14, 1, true) + R(14, 5, 4, 14, 1, true),
  previous: P('M6 5v14M19 5l-10 7 10 7z', true),
  next: P('M18 5v14M5 5l10 7-10 7z', true),
  cloud: P(CLOUD),
  'cloud-rain': P(CLOUD) + P('M9 18l-1 2M13 18l-1 2M17 18l-1 2'),
  'cloud-sun': P('M8 19a4 4 0 1 1 1-7.9A5 5 0 0 1 18.6 13 3 3 0 0 1 18 19z') + P('M8 3v1.5M3.5 5.5l1 1M2 10h1.5'),
  sun: '<circle cx="12" cy="12" r="4"/>' + P('M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  snow: P('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5'),
  fog: P('M3 8h13M6 12h15M3 16h12M8 20h11'),
  storm: P('M17 15a3.5 3.5 0 0 0 .6-6A5 5 0 0 0 8 8.1 4 4 0 0 0 7 16') + P('M12.5 12l-2.5 4h4l-2.5 4'),
  battery: R(2.5, 7, 16, 10, 2.5) + P('M21.5 10.5v3M6 10.5v3'),
  bolt: P('M13 2L5 14h6l-1 8 8-12h-6z'),
  star: P('M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z'),
  plus: P('M12 5v14M5 12h14'),
  undo: P('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'),
  eye: P('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z') + '<circle cx="12" cy="12" r="3"/>',
  image: R(3, 4, 18, 16, 3) + '<circle cx="9" cy="10" r="1.6"/>' + P('M21 16l-5-5-8 9'),
  shuffle: P('M3 7h3.5a5 5 0 0 1 4 2l3 4a5 5 0 0 0 4 2H21M3 17h3.5a5 5 0 0 0 4-2M13.5 9a5 5 0 0 1 4-2H21M18 4l3 3-3 3M18 14l3 3-3 3'),
  glass: R(3, 5, 18, 14, 5) + P('M7 9a4 4 0 0 1 3-1.5'),
  pages: R(4, 4, 11, 11, 2.5) + P('M9 19h8a3 3 0 0 0 3-3V8'),
  gear: '<circle cx="12" cy="12" r="3"/>' + P('M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'),
};

export const ICON_NAMES = Object.keys(SHAPES);

/** SVG markup for a named icon, or '' for an unknown name. Sized by font-size (1em). */
export function icon(name) {
  return Object.prototype.hasOwnProperty.call(SHAPES, name)
    ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + SHAPES[name] + '</svg>'
    : '';
}

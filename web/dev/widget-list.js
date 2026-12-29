// Every folder of web/widgets, for the pages of web/dev: a static server cannot list folders.
// tests/web/selftest.test.js compares it with the folders.
export const WIDGET_TYPES = [
  'battery', 'calendar', 'claude-code', 'clock', 'computers', 'json-value', 'macros',
  'markets', 'news', 'pc-media', 'pc-stats', 'spotify', 'weather', 'web-page',
];

/** A widget's settings with the manifest's defaults, as the editor gives a new widget. */
export function defaults(manifest) {
  const out = {};
  for (const [key, spec] of Object.entries(manifest.settings || {})) {
    if (spec.default !== undefined && spec.default !== null && spec.default !== '') out[key] = spec.default;
  }
  return out;
}

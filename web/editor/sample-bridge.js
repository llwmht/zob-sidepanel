// Stands in for the app's bridge in the editor (a desktop browser has none): fixed, plausible answers so
// PC, Spotify, battery and markets widgets look as they do on the tablet. Actions never do anything.
// Shapes follow docs/bridge.md.

const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();

/** A smooth deterministic series of n points around `base`: two slow waves, never below 0. */
function series(n, base, swing, phase) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.max(0, Math.round((base + swing * Math.sin(i / 9 + phase) + swing * 0.3 * Math.sin(i / 4 + phase * 2)) * 10) / 10));
  return out;
}

// Album art: a plain SVG, so no network and nothing licensed.
const COVER = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1d1430"/>' +
  '<circle cx="50" cy="54" r="30" fill="#e0457b"/><circle cx="50" cy="54" r="18" fill="#ff9f6b"/><circle cx="50" cy="54" r="5" fill="#1d1430"/></svg>');

const TRACK_MS = 149000;
const position = () => Date.now() % TRACK_MS;

const QUOTES = {
  AAPL: [358.54, 0.83, 'USD'], SPY: [681.2, 0.41, 'USD'], QQQ: [612.9, 0.62, 'USD'],
  'BTC-USD': [59274, -1.12, 'USD'], 'EURUSD=X': [1.0842, -0.08, 'USD'], MSFT: [512.3, 1.04, 'USD'],
};

// Points and swing per range; pct scales with the swing so a longer period looks plausible.
const RANGES = { '1d': [40, 1], '5d': [60, 2.5], '1mo': [22, 5], '1y': [250, 12] };

function quote(symbol, range) {
  let h = 0;
  for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) % 997;
  const q = QUOTES[symbol] || [20 + h / 3, ((h % 41) - 20) / 10, 'USD'];
  const [n, mult] = RANGES[range] || RANGES['1d'];
  const [price, , currency] = q;
  const pct = q[1] * mult;
  const previousClose = price / (1 + pct / 100);
  // A wiggle that fades out over a drift from previousClose to price, so the last point lands near price.
  const swing = previousClose * 0.004 * mult;
  const s = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return previousClose + (price - previousClose) * t + swing * (Math.sin(i / 3 + h) + 0.4 * Math.sin(i * 1.7 + h)) * (1 - 0.9 * t);
  });
  s.push(price);
  return { symbol, price, previousClose, change: price - previousClose, changePercent: pct, currency, series: s };
}

function pcState() {
  const now = Date.now();
  return {
    online: true,
    name: 'Desk PC',
    agent: { version: 'sample' },
    stats: {
      cpu: { tempC: 55, load: 9, cores: [38, 12, 64, 8, 22, 5, 71, 15, 30, 9, 18, 44, 6, 27, 11, 52], clockGHz: 4.6 },
      gpu: { tempC: 52, load: 3 },
      ram: { usedGB: 15.7, totalGB: 32 },
      net: { down: 42.3, up: 3.1 },
      disks: [
        { name: 'C:', label: 'Samsung 990 Pro', sizeGB: 1000, usedGB: 688, rateMBs: 12 },
        { name: 'D:', label: 'Games', sizeGB: 2000, usedGB: 1860, rateMBs: null },
        { name: 'E:', label: 'Backup', sizeGB: 4000, usedGB: 1200, rateMBs: null },
      ],
      history: {
        cpuTemp: series(60, 54, 6, 0), gpuTemp: series(60, 50, 2, 1),
        cpuLoad: series(60, 12, 8, 2), gpuLoad: series(60, 4, 3, 3),
        netDown: series(60, 40, 15, 4), netUp: series(60, 3, 1.5, 5),
      },
    },
    media: {
      title: 'Phantom', artist: 'EsDeeKid', album: 'Rebel', app: 'Spotify', playing: true,
      positionMs: position(), durationMs: TRACK_MS, canPrevious: true, canNext: true, volume: 70, coverVersion: 'a1b2c3',
    },
    claude: {
      usage: {
        source: 'probe', updatedAt: iso(now - MIN),
        fiveHour: { percent: 11, resetsAt: iso(now + 135 * MIN) },
        sevenDay: { percent: 19, resetsAt: iso(now + 4 * 24 * 60 * MIN) },
      },
      sessions: [
        { project: 'sidepanel', state: 'working', since: iso(now - 2 * MIN) },
        { project: 'notes', state: 'waiting', since: iso(now - 7 * MIN) },
      ],
    },
    macros: [
      { id: 'folder', name: 'Projects', icon: 'folder' },
      { id: 'mic', name: 'Mic', icon: 'mic', kind: 'micToggle' },
      { id: 'speakers', name: 'Speakers', icon: 'speaker' },
      { id: 'lock', name: 'Lock', icon: 'lock' },
      { id: 'sleep', name: 'Sleep', icon: 'moon', confirm: true },
    ],
    mic: { muted: false },
  };
}

const ANSWERS = {
  battery: () => ({ level: 76, charging: true }),
  'markets.quotes': (p) => ((p && p.symbols) || []).map((s) => quote(s, p && p.range)),
  'spotify.state': () => ({
    connected: true, playing: true,
    track: { title: 'Phantom', artists: 'EsDeeKid', album: 'Rebel', imageUrl: COVER, durationMs: TRACK_MS },
    progressMs: position(),
    device: { id: 'sample', name: 'Living room', type: 'Speaker', volumePercent: 60, supportsVolume: true },
  }),
  'spotify.devices': () => [
    { id: 'sample', name: 'Living room', type: 'Speaker', active: true, volumePercent: 60, supportsVolume: true },
    { id: 'desk', name: 'Desk PC', type: 'Computer', active: false, volumePercent: 40, supportsVolume: true },
  ],
  'pc.state': pcState,
  'pc.list': () => [
    { id: 'desk', name: 'Desk PC', online: true, selected: true },
    { id: 'laptop', name: 'Laptop', online: false, selected: false },
  ],
  'pc.cover': () => COVER,
  // Actions: a harmless success, nothing is sent anywhere.
  'pc.action': () => ({ ok: true }),
  'pc.select': () => null,
};
for (const a of ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'transfer']) ANSWERS['spotify.' + a] = () => null;

export const sampleBridge = {
  call(method, params) {
    const answer = ANSWERS[method];
    return answer ? Promise.resolve(answer(params)) : Promise.reject(new Error('sample bridge: no answer for ' + method));
  },
};

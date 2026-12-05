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

// Album art: generated SVGs (no network, nothing licensed), in the colours of the style prototype.
const COVERS = [['#ff6a3d', '#7a1fa2', '#ffd166'], ['#0f4c81', '#38bdf8', '#e0f2fe'], ['#1b4332', '#95d5b2', '#f4a261'], ['#3a0ca3', '#f72585', '#4cc9f0'], ['#2b2d42', '#ef233c', '#edf2f4'], ['#5f0f40', '#fb8b24', '#e36414']];
const cover = ([a, b, c]) => 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>` +
  `<circle cx="77" cy="19" r="31" fill="${c}" opacity=".85"/><rect x="-10" y="66" width="120" height="40" fill="${b}" transform="rotate(-8 50 86)"/></svg>`);
const TRACKS = [
  ['Midnight Avenue', 'Nova Lane', 'City Lights', 214], ['Glass Harbour', 'The Tidelines', 'Low Tide', 247], ['Fern & Ember', 'Oak Theory', 'Canopy', 198],
  ['Neon Sermon', 'Kaleido', 'Afterglow', 231], ['Paper Planes at Dawn', 'Mira Sol', 'Paper Planes', 189], ['Slow Orbit', 'Satellite Club', 'Gravity Well', 262],
].map(([title, artists, album, s], i) => ({ id: 'sample' + i, uri: 'spotify:track:sample' + i, title, artists, album, imageUrl: cover(COVERS[i]), durationMs: s * 1000 }));
const COVER = TRACKS[0].imageUrl;

const TRACK_MS = TRACKS[0].durationMs;
const position = () => Date.now() % TRACK_MS;

const QUOTES = {
  AAPL: [358.54, 0.83, 'USD'], SPY: [681.2, 0.41, 'USD'], QQQ: [612.9, 0.62, 'USD'],
  'BTC-USD': [59274, -1.12, 'USD'], 'EURUSD=X': [1.0842, -0.08, 'USD'], MSFT: [512.3, 1.04, 'USD'],
};

// Points and swing per range; pct scales with the swing so a longer period looks plausible.
const RANGES = { '1d': [40, 1], '5d': [60, 2.5], '1mo': [22, 5], '1y': [250, 12] };

// Compare's rolling windows: points and step. Crypto and currencies trade around the clock, the rest only in
// NYSE hours (14:30–21:00 UTC on weekdays, summer time ignored; weekdays only for daily points), so the
// thumbnail shows the blanks the tablet would.
const WINDOWS = { '24h': [96, 15 * MIN, '1d'], '7d': [168, 60 * MIN, '5d'], '30d': [30, 1440 * MIN, '1mo'], '365d': [365, 1440 * MIN, '1y'] };
function open(symbol, ms, daily) {
  if (/-USD$|=X$/.test(symbol)) return true;
  const d = new Date(ms), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return d.getUTCDay() % 6 !== 0 && (daily || (m >= 870 && m < 1260));
}

function windowQuote(symbol, range) {
  const [n, step, like] = WINDOWS[range];
  const q = quote(symbol, like), end = Math.floor(Date.now() / step) * step, times = [];
  for (let i = n; i >= 0; i--) if (open(symbol, end - i * step, step >= 1440 * MIN)) times.push((end - i * step) / 1000);
  // The same drift as quote(), over the open points only; the change is measured from the window's first point.
  const series = times.map((_, i) => q.previousClose + (q.price - q.previousClose) * (times.length > 1 ? i / (times.length - 1) : 1)
    + q.previousClose * 0.004 * Math.sin(i / 3 + symbol.length) * (1 - 0.9 * i / Math.max(1, times.length - 1)));
  if (series.length) series[series.length - 1] = q.price;
  const first = series.length ? series[0] : q.price;
  return { ...q, previousClose: first, change: q.price - first, changePercent: (q.price - first) / first * 100, series, times };
}

function quote(symbol, range) {
  if (WINDOWS[range]) return windowQuote(symbol, range);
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
      // As the style prototype: three limits (the Fable one too) and four sessions, one of each state and two working.
      usage: {
        source: 'probe', updatedAt: iso(now - MIN), stale: false,
        fiveHour: { percent: 62, resetsAt: iso(now + 108 * MIN) },
        sevenDay: { percent: 38, resetsAt: iso(now + 53 * 60 * MIN) },
        windows: [
          { key: 'five_hour', percent: 62, resetsAt: iso(now + 108 * MIN) },
          { key: 'seven_day', percent: 38, resetsAt: iso(now + 53 * 60 * MIN) },
          { key: 'seven_day_overage_included', percent: 6, resetsAt: iso(now + 74 * 60 * MIN), updatedAt: iso(now - 40 * MIN), stale: false },
        ],
      },
      sessions: [
        { id: 's1', project: 'zob-sidepanel', state: 'permission', tool: 'Bash', detail: 'git push origin m13', since: iso(now - 2 * MIN) },
        { id: 's2', project: 'bot-dashboard', state: 'working', tool: 'Edit', detail: 'src/routes/widget.ts', since: iso(now - 11 * MIN) },
        { id: 's3', project: 'notes', state: 'waiting', detail: 'Which format do you want?', since: iso(now - 26 * MIN) },
        { id: 's4', project: 'infra', state: 'working', tool: 'Read', detail: 'terraform/main.tf', since: iso(now - 41 * MIN) },
      ],
    },
    macros: [
      { id: 'folder', name: 'Projects', icon: 'folder', kind: 'program', confirm: false },
      { id: 'github', name: 'GitHub', icon: 'web', kind: 'url', confirm: false },
      { id: 'teams', name: 'Mute Teams', icon: 'keys', kind: 'keys', confirm: false },
      { id: 'mic', name: 'Mic', icon: 'mic', kind: 'micToggle', confirm: false },
      { id: 'speakers', name: 'Speakers', icon: 'speaker', kind: 'audioOutput', confirm: false },
      { id: 'screens', name: 'Screens off', icon: 'screen', kind: 'screensOff', confirm: false },
      { id: 'lock', name: 'Lock', icon: 'lock', kind: 'lock', confirm: false },
      { id: 'sleep', name: 'Sleep', icon: 'moon', kind: 'sleep', confirm: true },
      { id: 'restart', name: 'Restart', icon: 'restart', kind: 'restart', confirm: true },
      { id: 'shutdown', name: 'Shut down', icon: 'power', kind: 'shutdown', confirm: true },
    ],
    mic: { muted: false },
  };
}

// 24 h of battery levels, one point per 5 min ending now: on battery, charged on the mains in the afternoon, on
// battery again, and charging over USB for the last 2 h.
function battery() {
  const now = Date.now(), history = [];
  let level = 92;
  for (let i = 0; i <= 288; i++) {
    const plugged = i >= 120 && i < 180 ? 'ac' : i >= 264 ? 'usb' : null;
    if (i) level += plugged ? (plugged === 'ac' ? 0.7 : 0.75) : -0.35 - (i > 180 ? 0.05 : 0);
    history.push({ t: now - (288 - i) * 5 * MIN, level: Math.round(level), plugged });
  }
  return { level: history[288].level, charging: true, status: 'charging', plugged: 'usb', temperature: 33.4, health: 'good', history };
}

// A week of fake events from `from` (a Monday), dealt round-robin to one row per feed.
function calendarEvents(p) {
  const rows = ((p && p.feeds) || [0, 1, 2]).map(() => ({ events: [], fetchedAt: Date.now(), skipped: 0 }));
  const mon = new Date((p && p.from) || Date.now());
  if (!(p && p.from)) mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  mon.setHours(0, 0, 0, 0);
  const day = (n, h, m) => { const d = new Date(mon); d.setDate(d.getDate() + n); d.setHours(h || 0, m || 0, 0, 0); return d.getTime(); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const off = Math.round((today - mon) / 864e5);
  const timed = (n, h, m, mins, title, location) => ({ start: day(n, h, m), end: day(n, h, m + mins), allDay: false, title, location });
  const all = [
    timed(0, 9, 30, 45, 'Team sync', 'Meet'), timed(1, 19, 0, 90, 'Football', 'City stadium'),
    timed(2, 14, 0, 60, 'Sprint review'), timed(2, 20, 30, 120, 'Cinema', 'Gaumont'),
    timed(off, 10, 0, 60, 'Client Durand', 'Office'), timed(off, 18, 0, 45, 'Dentist'),
    timed(4, 20, 0, 180, "Dinner at Léa's", 'Lyon'),
    { start: day(5), end: day(7), allDay: true, title: 'Weekend in Annecy', location: '' },
  ];
  all.forEach((e, i) => rows[i % rows.length].events.push(e));
  return rows;
}

// Article art: generated gradients as SVG data URIs (no network, nothing licensed).
const NEWS_HUES = [[210, 260], [20, 340], [150, 190]];
const newsImage = (n, src) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${NEWS_HUES[src][0] + n * 9},70%,45%)"/><stop offset="1" stop-color="hsl(${NEWS_HUES[src][1] + n * 9},65%,30%)"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/></svg>`);
const NEWS_SOURCES = ['Harbor Daily', 'Open Circuit', 'The Field Notes'];
const NEWS_TITLES = ['City council approves new tram line', 'Local bakery wins national award', 'Chip makers announce open standard', 'Storm warning for the northern coast', 'Ten trails worth the weekend', 'Library extends its opening hours', 'Researchers map a quiet volcano', 'New firmware brings tablets longer battery life', 'Farmers market returns to the old square', 'Why small teams ship faster', 'Rail strike ends after three days', 'A beginner guide to sourdough'];

// 12 invented items over 3 sources, dealt round-robin to one row per feed (3 rows when no feeds are given).
function newsItems(p) {
  const feeds = (p && p.feeds && p.feeds.length) ? p.feeds : ['sample-0', 'sample-1', 'sample-2'];
  const rows = feeds.map((f, i) => ({ title: NEWS_SOURCES[i % 3], items: [], fetchedAt: Date.now() }));
  NEWS_TITLES.forEach((title, n) => {
    const row = rows[n % rows.length];
    row.items.push({
      id: 'a' + n, title, link: `https://news.example/${n}`, published: Date.now() - (n * 47 + 12) * MIN,
      summary: `${title}. A short invented summary for the preview.`, image: newsImage(n, n % 3), hasContent: n % 3 !== 2,
    });
  });
  return rows;
}

function newsArticle(p) {
  const n = Math.max(0, parseInt(String(p && p.id || '').replace(/\D/g, ''), 10) || 0) % NEWS_TITLES.length;
  return {
    title: NEWS_TITLES[n], link: `https://news.example/${n}`, published: Date.now() - (n * 47 + 12) * MIN, source: NEWS_SOURCES[n % 3],
    html: '<p>This is an invented article for the editor preview. It has a few paragraphs to show how long text wraps.</p><p>Second paragraph with <strong>bold</strong> and <a href="https://news.example/">a link</a>.</p><blockquote>A short quote, set apart.</blockquote><p>Last paragraph.</p>',
    image: newsImage(n, n % 3),
  };
}

const ANSWERS = {
  battery,
  'calendar.events': calendarEvents,
  'news.items': newsItems,
  'news.article': newsArticle,
  openUrl: () => true,
  'markets.quotes': (p) => ((p && p.symbols) || []).map((s) => quote(s, p && p.range)),
  'spotify.state': () => ({
    connected: true, playing: true, shuffle: true, repeat: 'context',
    track: TRACKS[0],
    progressMs: position(),
    device: { id: 'desk', name: 'Desk speakers', type: 'Speaker', volumePercent: 64, supportsVolume: true },
  }),
  'spotify.devices': () => [
    { id: 'desk', name: 'Desk speakers', type: 'Speaker', active: true, volumePercent: 64, supportsVolume: true },
    { id: 'blade', name: 'BLADE-GODHEIM', type: 'Computer', active: false, volumePercent: 40, supportsVolume: true },
    { id: 'shield', name: 'SHIELD Tablet', type: 'Tablet', active: false, volumePercent: 50, supportsVolume: true },
    { id: 'tv', name: 'Living room TV', type: 'TV', active: false, volumePercent: 30, supportsVolume: false },
  ],
  'spotify.queue': () => TRACKS.slice(1),
  // durationMs is not part of a recent item (docs/bridge.md).
  'spotify.recent': () => [5, 3, 2, 4, 1].map((i, n) => (({ durationMs, ...t }) => ({ ...t, playedAt: iso(Date.now() - [3, 8, 14, 22, 60][n] * MIN) }))(TRACKS[i])),
  'spotify.liked': () => false,
  'pc.state': pcState,
  'pc.list': () => [
    { id: 'desk', name: 'Desk PC', online: true, selected: true, cpu: 23, ram: 58, playing: { title: 'Phantom', artist: 'EsDeeKid' }, seenAt: Date.now() },
    { id: 'laptop', name: 'Laptop', online: true, selected: false, seenAt: Date.now() },
    { id: 'studio', name: 'Studio', online: false, selected: false, seenAt: Date.now() - 120 * MIN },
  ],
  'pc.cover': () => COVER,
  // Actions: a harmless success, nothing is sent anywhere.
  'pc.action': () => ({ ok: true }),
  'pc.select': () => null,
  'web.framing': () => ({ framing: 'allowed' }),
  // The browser's own fetch: works in the preview for sites that allow CORS; the tablet's net.fetch has no such limit.
  'net.fetch': async (p) => {
    const url = String((p && p.url) || '');
    if (!/^https:\/\//i.test(url)) throw new Error('Only https');
    const r = await fetch(url);
    return { status: r.status, contentType: r.headers.get('content-type') || '', text: await r.text() };
  },
};
for (const a of ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'transfer', 'shuffle', 'repeat', 'addToQueue', 'like']) ANSWERS['spotify.' + a] = () => null;

export const sampleBridge = {
  call(method, params) {
    const answer = ANSWERS[method];
    return answer ? Promise.resolve(answer(params)) : Promise.reject(new Error('sample bridge: no answer for ' + method));
  },
};

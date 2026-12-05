// Page templates offered by Add Page: the owner's own pages with nothing private left in them, and new ones.
// The repository is public: no calendar links or names, no web pages, Paris as the only place.
// Feeds: the suggested ones (docs/feeds/suggested.opml) and the owner's checked feeds (2026-12-05).

const PARIS = { latitude: 48.8566, longitude: 2.3522 };
const PARIS_WX = { label: 'Paris', ...PARIS };

const MARKETS_US = [
  'https://www.cnbc.com/id/100003114/device/rss/rss.html',
  'https://www.cnbc.com/id/20910258/device/rss/rss.html',
  'https://feeds.content.dowjones.io/public/rss/mw_topstories',
  'https://seekingalpha.com/market_currents.xml',
  'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC&region=US&lang=en-US',
];
const MARKETS_EUROPE = [
  'https://www.ft.com/rss/home',
  'https://www.tradingsat.com/rssbourse.xml',
  'https://fr.investing.com/rss/news.rss',
  'https://www.abcbourse.com/rss/displaynewsrss',
];
const CRYPTO = [
  'https://www.coindesk.com/arc/outboundfeeds/rss/',
  'https://cointelegraph.com/rss',
  'https://decrypt.co/feed',
  'https://www.theblock.co/rss.xml',
  'https://cryptoast.fr/feed/',
  'https://journalducoin.com/feed/',
];
const AI = [
  'https://techcrunch.com/category/artificial-intelligence/feed/',
  'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
  'https://www.technologyreview.com/topic/artificial-intelligence/feed',
  'https://news.ycombinator.com/rss',
  'https://simonwillison.net/atom/everything/',
  'https://www.numerama.com/feed/',
  'https://www.frandroid.com/feed',
  'https://www.journaldugeek.com/feed/',
];
const MOTORCYCLES = [
  'https://www.asphaltandrubber.com/feed/',
  'https://www.lerepairedesmotards.com/rss/actu.xml',
  'https://www.highside-moto.com/feed/',
  'https://www.bikeexif.com/feed',
  'https://feeds.feedburner.com/motorlivetv',
  'https://www.moto-net.com/rss_actu.xml',
  'https://www.motoservices.com/lastnews.rss',
  'https://www.ebike-generation.com/rss/ebike_pushcrew.php',
  'https://www.motomag.com/feed/',
  'https://www.ridermagazine.com/feed/',
  'https://silodrome.com/feed/',
  'https://www.caradisiac.com/rss.xml?section=moto',
  'https://www.returnofthecaferacers.com/feed/',
  'https://www.emoto.com/actualites.rss',
];
const WATCHES = [
  'https://www.acollectedman.com/blogs/journal.atom',
  'https://www.montres-de-luxe.com/xml/syndication.rss',
  'https://www.hodinkee.com/blog/atom.xml',
  'https://feeds.feedburner.com/wornandwound',
  'https://lepetitpoussoir.fr/feed',
  'https://www.monochrome.nl/feed/',
  'https://escapementmagazine.com/feed/',
  'https://watchesbysjx.com/feed',
  'https://twobrokewatchsnobs.com/feed/',
  'https://www.fratellowatches.com/feed/',
  'https://www.my-watchsite.fr/blog/feed/',
  'https://timeandtidewatches.com/feed/',
  'https://www.deployant.com/feed/',
  'https://www.lesrhabilleurs.com/feed/',
  'https://feeds.feedburner.com/watchreportblog',
  'https://www.lecalibre.com/feed/',
];
const CARS = [
  'https://www.caradisiac.com/rss.xml',
  'https://www.carscoops.com/feed/',
  'https://feeds.feedburner.com/AutomobilePropre',
  'https://www.just-auto.com/feed/',
  'https://feeds.feedburner.com/AutoRentalNews',
  'https://www.turbo.fr/rss/news.xml',
];

const w = (id, type, x, y, width, height, settings) => ({ id, type, x, y, w: width, h: height, settings });
const page = (key, name, description, duration, widgets) => ({ key, name, description, duration, widgets });

export const TEMPLATES = [
  page('home', 'Home', 'The time, the moon, the year and your day', 30, [
    w('clock', 'clock', 0, 0, 5, 5, { style: 'dayRing', seconds: true, date: true }),
    w('moon', 'clock', 5, 0, 5, 2, { style: 'moon', ...PARIS }),
    w('battery', 'battery', 10, 0, 2, 2, { style: 'gauge' }),
    w('year', 'clock', 0, 5, 5, 3, { style: 'year' }),
    w('calendar', 'calendar', 5, 2, 7, 6, { style: 'today' }),
  ]),
  page('my-day', 'My day', 'Everything for the morning on one page', 30, [
    w('clock', 'clock', 0, 0, 5, 3, { style: 'digital', date: true }),
    w('weather', 'weather', 5, 0, 7, 3, { style: 'hourly', ...PARIS_WX }),
    w('agenda', 'calendar', 0, 3, 5, 5, { style: 'agenda' }),
    w('headlines', 'news', 5, 3, 7, 5, { style: 'headlines', title: 'Headlines', feeds: [...MARKETS_US, ...AI] }),
  ]),
  page('weather', 'Weather', 'The days ahead, the hours and the sky', 30, [
    w('band', 'weather', 0, 0, 12, 4, { style: 'band', ...PARIS_WX }),
    w('heatmap', 'weather', 0, 4, 8, 4, { style: 'heatmap', ...PARIS_WX }),
    w('clock', 'weather', 8, 4, 4, 4, { style: 'clock', ...PARIS_WX }),
  ]),
  page('news', 'News', 'Markets, tech and your favourite topics', 60, [
    w('markets', 'news', 0, 0, 12, 1, { style: 'ticker', title: 'Markets', feeds: [...MARKETS_US, ...MARKETS_EUROPE] }),
    w('tech', 'news', 0, 1, 8, 4, { style: 'hero', title: 'Tech & AI', feeds: AI }),
    w('motorcycles', 'news', 8, 1, 4, 7, { style: 'list', title: 'Motorcycles', feeds: MOTORCYCLES }),
    w('watches', 'news', 0, 5, 4, 3, { style: 'headlines', title: 'Watches', feeds: WATCHES }),
    w('cars', 'news', 4, 5, 4, 3, { style: 'cards', title: 'Cars', feeds: CARS }),
  ]),
  page('markets', 'Markets', 'Indices, big stocks, gold, the euro and bitcoin', 60, [
    w('ticker', 'markets', 0, 0, 12, 1, { style: 'ticker', period: '1d', symbols: '^GSPC, ^NDX, ^DJI, ^FCHI, ^STOXX50E, ^GDAXI, ^N225, BTC-USD, ETH-USD, GC=F, EURUSD=X, AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA' }),
    w('spotlight', 'markets', 0, 1, 12, 3, { style: 'spotlight', period: '1d', symbols: '^GSPC, ^NDX, ^FCHI, BTC-USD, AAPL, MSFT, NVDA, AMZN, GOOGL, TSLA' }),
    w('compare', 'markets', 0, 4, 8, 4, { style: 'compare', period: '1mo', symbols: '^GSPC, ^NDX, ^FCHI, BTC-USD' }),
    w('range', 'markets', 8, 4, 4, 4, { style: 'range', period: '1d', symbols: 'AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA' }),
  ]),
  page('crypto', 'Crypto', 'The main coins and crypto news', 60, [
    w('ticker', 'markets', 0, 0, 12, 1, { style: 'ticker', period: '1d', symbols: 'BTC-USD, ETH-USD, SOL-USD, XRP-USD, BNB-USD, DOGE-USD, ADA-USD' }),
    w('tiles', 'markets', 0, 1, 8, 4, { style: 'tiles', period: '1d', symbols: 'BTC-USD, ETH-USD, SOL-USD, XRP-USD, BNB-USD, DOGE-USD' }),
    w('bitcoin', 'markets', 8, 1, 4, 4, { style: 'focus', period: '1mo', symbols: 'BTC-USD' }),
    w('news', 'news', 0, 5, 12, 3, { style: 'list', title: 'Crypto news', feeds: CRYPTO }),
  ]),
  page('world', 'World', 'Clocks around the world and market opens', 30, [
    w('cities', 'clock', 0, 0, 12, 3, { style: 'world', cities: 'New York, London, Paris, Tokyo, Sydney' }),
    w('timeline', 'clock', 0, 3, 12, 2, { style: 'timeline' }),
    w('ticker', 'markets', 0, 5, 12, 1, { style: 'ticker', period: '1d', symbols: '^GSPC, ^NDX, ^DJI, ^FTSE, ^FCHI, ^GDAXI, ^N225, ^HSI' }),
    w('tiles', 'markets', 0, 6, 12, 2, { style: 'tiles', period: '1d', symbols: '^GSPC, ^FCHI, ^GDAXI, ^N225, ^HSI, EURUSD=X' }),
  ]),
  page('bedside', 'Bedside', 'A big clock, the moon and the coming days, readable from afar', 30, [
    w('clock', 'clock', 0, 0, 8, 5, { style: 'flip', date: true }),
    w('moon', 'clock', 8, 0, 4, 5, { style: 'moon', ...PARIS }),
    w('week', 'weather', 0, 5, 8, 3, { style: 'week', ...PARIS_WX }),
    w('battery', 'battery', 8, 5, 4, 3, { style: 'ring' }),
  ]),
  page('kitchen', 'Kitchen', 'A timer, a countdown, the weather and the day', 30, [
    w('timer', 'clock', 0, 0, 4, 4, { style: 'timer' }),
    w('countdown', 'clock', 4, 0, 4, 4, { style: 'countdown' }),
    w('weather', 'weather', 8, 0, 4, 4, { style: 'now', ...PARIS_WX }),
    w('today', 'calendar', 0, 4, 5, 4, { style: 'today' }),
    w('news', 'news', 5, 4, 7, 4, { style: 'photo', feeds: [...MARKETS_US, ...AI] }),
  ]),
  page('photo-frame', 'Photo frame', 'News photos in turn, with the time and the weather', 60, [
    w('photo', 'news', 0, 0, 9, 8, { style: 'photo', feeds: AI }),
    w('clock', 'clock', 9, 0, 3, 4, { style: 'analog' }),
    w('weather', 'weather', 9, 4, 3, 4, { style: 'now', ...PARIS_WX }),
  ]),
  page('pc', 'PC', 'Claude Code, the music and the PC at a glance (needs the PC agent)', 45, [
    w('claude', 'claude-code', 0, 0, 4, 4, { style: 'ringsOnly' }),
    w('sessions', 'claude-code', 4, 0, 4, 4, { style: 'sessions' }),
    w('media', 'pc-media', 8, 0, 4, 4, { style: 'ring' }),
    w('stats', 'pc-stats', 0, 4, 4, 4, { style: 'ringsOnly' }),
    w('shortcuts', 'macros', 4, 4, 8, 4, { style: 'grid' }),
  ]),
  page('gaming', 'Gaming setup', 'A screen next to the PC: gauges, music, shortcuts (needs the PC agent)', 45, [
    w('stats', 'pc-stats', 0, 0, 6, 4, { style: 'gauges' }),
    w('media', 'pc-media', 6, 0, 6, 4, { style: 'cover' }),
    w('shortcuts', 'macros', 0, 4, 8, 4, { style: 'keycaps' }),
    w('computers', 'computers', 8, 4, 4, 4, { style: 'switcher' }),
  ]),
  page('spotify', 'Spotify', 'What plays, what comes next, what played (needs Spotify)', 45, [
    w('queue', 'spotify', 0, 0, 4, 8, { style: 'queue' }),
    w('bars', 'spotify', 4, 0, 8, 4, { style: 'bars' }),
    w('ring', 'spotify', 4, 4, 4, 4, { style: 'ring' }),
    w('recent', 'spotify', 8, 4, 4, 4, { style: 'recent' }),
  ]),
];

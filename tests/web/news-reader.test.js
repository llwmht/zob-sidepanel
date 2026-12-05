import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openReader } from '../../web/widgets/news/reader.js';

const NOW = Date.UTC(2026, 11, 4, 9, 0);

function fakeEl(tag) {
  const e = {
    tag, style: {}, children: [], className: '', text: '', on: {}, attrs: {}, log: [], disabled: false,
    appendChild(c) { e.children.push(c); return c; },
    append(...cs) { cs.forEach((c) => e.appendChild(c)); },
    replaceChildren(...cs) { e.children = []; e.text = ''; e.append(...cs); },
    addEventListener(t, fn) { e.on[t] = fn; },
    setAttribute(k, v) { e.attrs[k] = String(v); e.log.push('attr:' + k); },
    getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
    get textContent() { return e.text + e.children.map((c) => c.textContent).join(''); },
    set textContent(v) { e.children = []; e.text = String(v); },
  };
  Object.defineProperty(e, 'srcdoc', { get: () => e._srcdoc, set(v) { e.log.push('srcdoc'); e._srcdoc = v; } });
  return e;
}
globalThis.document = { createElement: fakeEl };

const all = (e, out = []) => { out.push(e); e.children.forEach((c) => all(c, out)); return out; };
const find = (e, pred) => all(e).find(pred);
const btn = (e, label) => all(e).find((x) => x.tag === 'button' && x.textContent.includes(label));
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

const ITEMS = [0, 1, 2].map((i) => ({ id: 'a' + i, title: 'Title ' + i, link: 'https://n.test/' + i, published: NOW - 5 * 60000, summary: 'Summary ' + i, hasContent: i !== 2, feed: 'https://f.test/rss', source: 'Src' }));

function setup(reply, index = 0) {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  const calls = [], closed = [];
  let el = null;
  const ctx = {
    overlay: (e) => { el = e; return () => closed.push(1); },
    bridge: { call: (m, p) => { calls.push([m, p]); return reply(m, p); } },
  };
  openReader(ctx, ITEMS, index);
  return { calls, closed, el, iframe: find(el, (x) => x.tag === 'iframe') };
}
const article = (_m, p) => Promise.resolve({ title: 'T', link: 'https://n.test/' + p.id, source: 'Src', html: '<p>Body ' + p.id + '</p><script>x</script>' });
afterEach(() => mock.timers.reset());

test('asks the article; sandbox is empty and set before srcdoc; html inserted as given', async () => {
  const { calls, iframe } = setup(article);
  assert.deepEqual(calls[0], ['news.article', { feed: 'https://f.test/rss', id: 'a0', link: 'https://n.test/0' }]);
  await flush();
  assert.equal(iframe.getAttribute('sandbox'), '');
  assert.ok(iframe.log.indexOf('attr:sandbox') < iframe.log.indexOf('srcdoc'));
  assert.ok(iframe._srcdoc.includes('<p>Body a0</p><script>x</script>'));
  assert.match(iframe._srcdoc, /Content-Security-Policy" content="default-src 'none'; img-src http: https: data:; style-src 'unsafe-inline'"/);
  assert.equal(iframe._srcdoc.match(/<script/g).length, 1); // only the article's own, none of ours
});

test('Next and Previous move within items; a stale reply is ignored', async () => {
  let release;
  const slow = (_m, p) => (p.id === 'a0' ? new Promise((r) => { release = () => r({ html: 'OLD', link: 'l', source: 's' }); }) : article(_m, p));
  const { calls, el, iframe } = setup(slow);
  btn(el, 'Next').on.click();
  assert.deepEqual(calls[1][1].id, 'a1');
  await flush();
  release();
  await flush();
  assert.ok(!iframe._srcdoc.includes('OLD'));
  assert.match(el.textContent, /Title 1/);
  btn(el, 'Previous').on.click();
  assert.equal(calls[2][1].id, 'a0');
});

test('summary-only: summary text, no call, Read on the site is the main button', async () => {
  const { calls, el, iframe } = setup(article, 2);
  await flush();
  assert.equal(calls.length, 0);
  assert.match(el.textContent, /Summary 2/);
  assert.equal(iframe._srcdoc, undefined);
  assert.match(btn(el, 'Read on the site').className, /nr-main/);
});

test('error: the message and Read on the site, which opens the link', async () => {
  const { calls, el } = setup(() => Promise.reject(new Error('Offline')));
  await flush();
  assert.match(el.textContent, /Offline/);
  btn(el, 'Read on the site').on.click();
  assert.deepEqual(calls[1], ['openUrl', { url: 'https://n.test/0' }]);
});

test('Close calls the overlay close', () => {
  const { el, closed } = setup(article);
  btn(el, 'Close').on.click();
  assert.equal(closed.length, 1);
});

test('the picture opens the article and scrolls with it, once, its URL escaped', async () => {
  const pic = (html) => (_m, p) => Promise.resolve({ html, link: 'l', source: 's', image: 'https://i.test/a.jpg?x=1&y="2"' });
  let { iframe } = setup(pic('<p>Body</p>'));
  await flush();
  assert.ok(iframe._srcdoc.includes('<body><img class="nr-lead" alt="" src="https://i.test/a.jpg?x=1&amp;y=&quot;2&quot;"><p>Body</p>'));
  mock.timers.reset();
  ({ iframe } = setup(pic('<img src="https://i.test/a.jpg?x=1&y="2""><p>Body</p>')));
  await flush();
  assert.ok(!iframe._srcdoc.includes('class="nr-lead"'));
  mock.timers.reset();
  ({ iframe } = setup(pic('<img src="https://i.test/a.jpg?x=1&amp;y=&quot;2&quot;"><p>Body</p>'))); // as the sanitizer writes it
  await flush();
  assert.ok(!iframe._srcdoc.includes('class="nr-lead"'));
});

test('summary-only: the picture sits in the scrolling text, above the summary', async () => {
  const items = ITEMS.map((x) => ({ ...x, image: 'https://i.test/' + x.id + '.jpg' }));
  let el;
  mock.timers.enable({ apis: ['Date'], now: NOW });
  openReader({ overlay: (e) => { el = e; return () => {}; }, bridge: { call: () => Promise.resolve({}) } }, items, 2);
  await flush();
  const text = find(el, (x) => x.className === 'nr-text');
  assert.equal(text.children[0].tag, 'img');
  assert.equal(text.children[0].src, 'https://i.test/a2.jpg');
  assert.match(text.textContent, /Summary 2/);
});

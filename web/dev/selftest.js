// Draws every style of every widget at three sizes on this device, with sample data and no network, and lists what
// failed or was slow. Opened from the app's Settings, or on a computer at /dev/selftest.html.
import { renderPage } from '../shared/render.js';
import { sampleBridge } from '../editor/sample-bridge.js';
import { WIDGET_TYPES } from './widget-list.js';
import { casesFor, verdict } from './selftest-cases.js';

const SETTLE_MS = 60; // the sample bridge has answered and the widget has drawn again
const BACK_MS = 10 * 60 * 1000; // a tablet left on the report goes back to its panel
const $ = (id) => document.getElementById(id);
const pageEl = document.querySelector('.page');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

let errors = [];
window.addEventListener('error', (e) => errors.push(e.message || 'Error'));
window.addEventListener('unhandledrejection', (e) => errors.push(String((e.reason && e.reason.message) || e.reason)));

// `mini` is the editor's thumbnail mode: sample data, no polling, no taps.
const makeCtx = (w) => ({ settings: w.settings, fetch: () => Promise.reject(new Error('no network in the self-test')), bridge: sampleBridge, active: () => true, mini: true });

async function run(c) {
  errors = [];
  const start = performance.now();
  const unmount = renderPage(pageEl, { widgets: [Object.assign({ id: 'w', x: 0, y: 0 }, c)] }, makeCtx);
  await frame();
  await frame(); // the first one ran before the paint
  const ms = performance.now() - start;
  await wait(SETTLE_MS);
  const cell = pageEl.querySelector('.cell');
  const failed = cell.querySelector('.cell-error');
  const empty = !cell.textContent.trim() && !cell.querySelector('svg, canvas, img, iframe');
  unmount();
  await frame();
  return Object.assign(verdict({ errors, cellError: failed && failed.textContent, empty, ms }), { name: c.type + (c.style ? ' ' + c.style : '') + ' ' + c.w + '×' + c.h });
}

function report(results, seconds) {
  const bad = results.filter((r) => r.level === 'error');
  const slow = results.filter((r) => r.level === 'slow');
  $('summary').textContent = (bad.length ? bad.length + ' failed' : 'All drawn') + ' · ' + slow.length + ' slow · ' + results.length + ' checked in ' + seconds + ' s';
  const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent);
  $('device').textContent = 'Chromium ' + (chrome ? chrome[1] : '?') + ' · ' + innerWidth + ' × ' + innerHeight;
  for (const r of bad.concat(slow)) {
    const tr = $('rows').insertRow();
    tr.className = r.level;
    tr.insertCell().textContent = r.name;
    tr.insertCell().textContent = r.text;
  }
  $('status').hidden = true;
  $('report').hidden = false;
  setTimeout(() => { location.href = '../panel/'; }, BACK_MS);
}

async function start() {
  const results = [];
  const began = performance.now();
  for (const type of WIDGET_TYPES) {
    let cases = [];
    try {
      const res = await fetch('../widgets/' + type + '/manifest.json');
      if (!res.ok) throw new Error('No manifest');
      cases = casesFor(type, await res.json());
      await import('../widgets/' + type + '/widget.js'); // loaded before the clock starts
    } catch (e) {
      results.push({ level: 'error', name: type, text: e.message });
      continue;
    }
    for (const c of cases) {
      $('status').textContent = 'Checking ' + type + ' ' + c.style + ' · ' + results.length + ' done';
      results.push(await run(c));
    }
  }
  report(results, Math.round((performance.now() - began) / 1000));
}

start();

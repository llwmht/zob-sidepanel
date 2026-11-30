import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitText } from '../../web/widgets/fit.js';

test('fitTextKeepsTheVminFloor', () => {
  globalThis.window = { innerWidth: 1920, innerHeight: 1200 };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const cell = { clientWidth: 300, clientHeight: 200 };
  const el = { style: {} };
  fitText(cell, el, 0.075);
  assert.equal(el.style.fontSize, '13.5px');
  fitText(cell, el, 0.075, 2.2);
  assert.equal(el.style.fontSize, '26.4px');
});

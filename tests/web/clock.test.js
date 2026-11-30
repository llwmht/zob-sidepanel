import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batteryLine } from '../../web/widgets/clock/format.js';

test('clockBatteryLine', () => {
  assert.equal(batteryLine({ level: 59, charging: true }), 'Battery 59% · charging');
  assert.equal(batteryLine({ level: 80, charging: false }), 'Battery 80%');
  assert.equal(batteryLine(null), '');
  assert.equal(batteryLine({}), '');
});

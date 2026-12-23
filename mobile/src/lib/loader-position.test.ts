import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loaderLift } from './loader-position';

test('puts the loading Fennou in the middle of the phone screen', () => {
  // Screen 800 high, the loader's box starts 150 down, Fennou is 80 high:
  // 210 above him puts his centre at 150 + 210 + 40 = 400, half of 800.
  assert.equal(loaderLift(800, 150, 80), 210);
});

test('never pulls him above where the screen placed the loader', () => {
  assert.equal(loaderLift(800, 360, 80), 0);
  assert.equal(loaderLift(800, 520, 80), 0);
});

test('gives whole pixels', () => {
  assert.equal(loaderLift(801, 150.3, 80), 210);
});

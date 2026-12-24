import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayCounts } from './day-counts.ts';

test('every day to 30, then the usual delays, and the saved one always there', () => {
  assert.equal(dayCounts(0, 30).length, 31);
  assert.deepEqual(dayCounts(29, 60, 50), [29, 30, 35, 40, 45, 50, 60]);
  assert.equal(dayCounts(1, 180).at(-1), 180);
});

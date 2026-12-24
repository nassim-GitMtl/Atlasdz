import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, addMonths, dayCounts, daysBetween, monthCells } from './calendar';

test('a month starts under its own weekday, weeks from Sunday', () => {
  const cells = monthCells('2026-12'); // 1 December 2026 is a Tuesday.
  assert.deepEqual(cells.slice(0, 3), [null, null, '2026-12-01']);
  assert.equal(cells.at(-1), '2026-12-31');
  assert.equal(monthCells('2028-02').at(-1), '2028-02-29');
});

test('months and days pass from one year to the next', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-12-24', '2027-01-03'), 10);
});

test('numbers of days: every day to 30, then usual delays, the saved one always there', () => {
  assert.equal(dayCounts(0, 30).length, 31);
  const long = dayCounts(1, 180, 50);
  assert.deepEqual(long.slice(28, 34), [29, 30, 35, 40, 45, 50]);
  assert.equal(long.at(-1), 180);
  assert.deepEqual(dayCounts(28, 40), [28, 29, 30, 35, 40]);
});

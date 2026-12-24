import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Accounts } from '@atlas/contracts';
import { addMonths, marginPercent, moneyLines } from './accounts.ts';

test('the lines go from the sales to the profit, without empty ones', () => {
  const accounts = {
    salesMinor: 1000000,
    costMinor: 600000,
    returnFeesMinor: 30000,
    lossesMinor: 0,
    expensesMinor: 50000,
    atlasMinor: 0,
    profitMinor: 320000,
  } as Accounts;
  const lines = moneyLines(accounts);
  assert.deepEqual(
    lines.map((line) => line.key),
    ['sales', 'cost', 'returns', 'expenses'],
  );
  assert.equal(
    lines.reduce((sum, line) => sum + line.minor, 0),
    accounts.profitMinor,
  );
});

test('months and margins', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(marginPercent(320000, 1000000), 32);
  assert.equal(marginPercent(0, 0), null);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barShares, changedCosts, marginPercent, moneyLines } from './accounts';
import { parseDinars } from './collections';
import type { Accounts, OfferCost } from './types';

const accounts = {
  salesMinor: 1000000,
  costMinor: 600000,
  returnFeesMinor: 30000,
  lossesMinor: 0,
  expensesMinor: 50000,
  atlasMinor: 0,
  profitMinor: 320000,
} as Accounts;

test('the lines go from the sales to the profit, without empty ones', () => {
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

test('the margin is a share of the sales', () => {
  assert.equal(marginPercent(320000, 1000000), 32);
  assert.equal(marginPercent(-50000, 1000000), -5);
  assert.equal(marginPercent(0, 0), null);
});

test('bars share one scale, losses below the line', () => {
  assert.deepEqual(barShares([100, -50, 0]), [1, -0.5, 0]);
  assert.deepEqual(barShares([0, 0]), [0, 0]);
});

test('only changed purchase prices are saved', () => {
  const item = (offerId: string, costMinor: number | null) => ({ offerId, costMinor }) as OfferCost;
  const items = [item('a', 50000), item('b', null), item('c', 70000)];
  assert.deepEqual(changedCosts(items, { a: '500', b: '1 200', c: '' }, parseDinars), [
    { offerId: 'b', costMinor: 120000 },
    { offerId: 'c', costMinor: null },
  ]);
  assert.equal(changedCosts(items, { a: 'abc' }, parseDinars), null);
});

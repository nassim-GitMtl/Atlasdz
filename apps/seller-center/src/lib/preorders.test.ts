import assert from 'node:assert/strict';
import test from 'node:test';
import type { SellerOrder } from '@atlas/contracts';
import { askedDeposit, isPreorder, preorderTab } from './preorders.ts';

const order = (items: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    status: 'AWAITING_SELLER',
    snapshot: { items, totalMinor: 1_000_000 },
    ...extra,
  }) as unknown as SellerOrder;
const item = (unitPriceMinor: number, quantity: number, depositPercent?: number) => ({
  unitPriceMinor,
  quantity,
  preorder: { minDays: 10, maxDays: 20, origin: null, depositPercent },
});

test('asks the offer deposit, rounded up to a whole dinar', () => {
  assert.equal(askedDeposit(order([item(650000, 1, 30)])), 195000);
  assert.equal(askedDeposit(order([item(420050, 2, 30)])), 252100);
  assert.equal(askedDeposit(order([item(650000, 1)])), null);
  assert.equal(
    askedDeposit({
      ...order([]),
      snapshot: { items: [item(650000, 1, 30)], totalMinor: 100000 },
    } as unknown as SellerOrder),
    100000,
  );
  assert.equal(isPreorder(order([{ unitPriceMinor: 1, quantity: 1, preorder: null }])), false);
});

test('sorts pre-orders into the three tabs', () => {
  assert.equal(preorderTab(order([])), 'ACCEPT');
  const accepted = (stage: string) => order([], { status: 'ACCEPTED', preorderImport: { stage } });
  assert.equal(preorderTab(accepted('TO_BUY')), 'IMPORT');
  assert.equal(preorderTab(accepted('BOUGHT')), 'IMPORT');
  assert.equal(preorderTab(accepted('ARRIVED')), 'ARRIVED');
});

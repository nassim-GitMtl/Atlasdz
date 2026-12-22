import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { remainingToCollectMinor, requestedPreorderDepositMinor } from '../src/orders.js';

describe('amount collected on delivery', () => {
  it('keeps the full amount for an order with no deposit', () => {
    assert.equal(remainingToCollectMinor({ snapshot: { totalMinor: 150000 } }), 150000);
  });
  it('deducts only the deposit already received, including delivery in the balance', () => {
    assert.equal(
      remainingToCollectMinor({
        snapshot: { totalMinor: 150000 },
        preorderImport: { depositMinor: 30000 },
      }),
      120000,
    );
  });
  it('never produces a negative collection amount for a prepaid order', () => {
    for (const depositMinor of [150000, 150001])
      assert.equal(
        remainingToCollectMinor({
          snapshot: { totalMinor: 150000 },
          preorderImport: { depositMinor },
        }),
        0,
      );
  });
});

describe('requested preorder payment', () => {
  it('requires 300 DA on a 1,000 DA preorder independently of free delivery', () => {
    assert.equal(
      requestedPreorderDepositMinor([
        { lineSubtotalMinor: 100000, preorder: { depositPercent: 30 } },
      ]),
      30000,
    );
  });
  it('uses the selected pack subtotal and caps a deposit after discounts', () => {
    assert.equal(
      requestedPreorderDepositMinor([
        { lineSubtotalMinor: 240000, preorder: { depositPercent: 30 } },
      ]),
      72000,
    );
    assert.equal(
      requestedPreorderDepositMinor(
        [{ lineSubtotalMinor: 100000, preorder: { depositPercent: 100 } }],
        80000,
      ),
      80000,
    );
  });
  it('keeps an unknown deposit unknown instead of calling it free', () => {
    assert.equal(
      requestedPreorderDepositMinor([{ lineSubtotalMinor: 100000, preorder: {} }]),
      null,
    );
    assert.equal(requestedPreorderDepositMinor([{ lineSubtotalMinor: 100000 }]), 0);
  });
});

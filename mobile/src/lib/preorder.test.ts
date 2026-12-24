import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  askedDeposit,
  requestedPreorderDepositMinor,
  isPreorderOrder,
  parsePreorder,
  preorderDates,
  preorderSpan,
  importStep,
  preorderTab,
  preorderText,
} from './preorder';
import { strings } from './strings';
import type { SellerOrder } from './types';

const t = strings.fr.preorder;
const terms = { minDays: 20, maxDays: 35, origin: 'Turquie' };

describe('pre-orders', () => {
  it('keeps the deposit due with free delivery and uses pack subtotals', () => {
    assert.equal(
      requestedPreorderDepositMinor([
        { lineSubtotalMinor: 100000, preorder: { depositPercent: 30 } },
      ]),
      30000,
    );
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
    assert.equal(
      requestedPreorderDepositMinor([{ lineSubtotalMinor: 100000, preorder: {} }]),
      null,
    );
  });
  it('reads the terms as one line', () => {
    assert.equal(
      preorderText(terms, t),
      'Livraison estimée sous 20 à 35 jours · Provenance : Turquie',
    );
    assert.equal(
      preorderText({ ...terms, origin: null }, t),
      'Livraison estimée sous 20 à 35 jours',
    );
  });
  it('asks the buyer to accept the widest window', () => {
    assert.equal(preorderSpan([{}, { preorder: null }]), null);
    assert.deepEqual(
      preorderSpan([{ preorder: terms }, { preorder: { minDays: 5, maxDays: 50, origin: null } }]),
      { min: 5, max: 50 },
    );
  });
  it('counts estimated dates from the order date', () => {
    assert.match(
      preorderDates('2026-11-01T10:00:00.000Z', terms, t, 'fr'),
      /21 nov\. 2026.*6 déc\. 2026/u,
    );
  });
  it('validates the seller form', () => {
    assert.equal(parsePreorder(false, '', '', '', ''), null);
    assert.deepEqual(parsePreorder(true, '20', '35', ' Chine ', '30'), {
      minDays: 20,
      maxDays: 35,
      origin: 'Chine',
      depositPercent: 30,
    });
    assert.equal(parsePreorder(true, '20', '10', '', '30'), 'invalid');
    assert.equal(parsePreorder(true, '0', '10', '', '30'), 'invalid');
    assert.equal(parsePreorder(true, '10', '200', '', '30'), 'invalid');
    // The deposit is required (owner, 2026-12-20).
    assert.equal(parsePreorder(true, '20', '35', '', ''), 'invalid');
    assert.equal(parsePreorder(true, '20', '35', '', '2'), 'invalid');
  });
});

describe('seller pre-orders', () => {
  const order = (status: string, stage?: string) =>
    ({
      status,
      snapshot: {
        totalMinor: 1000000,
        items: [
          { unitPriceMinor: 333_300, quantity: 2, preorder: { depositPercent: 30 } },
          { unitPriceMinor: 100_000, quantity: 1, preorder: null },
        ],
      },
      ...(stage ? { preorderImport: { stage } } : {}),
    }) as unknown as SellerOrder;

  it('asks the deposit on pre-order items, rounded up to the dinar', () => {
    assert.equal(askedDeposit(order('AWAITING_SELLER')), 200_000);
    assert.equal(isPreorderOrder(order('AWAITING_SELLER')), true);
    const plain = { snapshot: { items: [{ unitPriceMinor: 1, quantity: 1 }] } };
    assert.equal(askedDeposit(plain as unknown as SellerOrder), null);
    assert.equal(isPreorderOrder(plain as unknown as SellerOrder), false);
  });

  it('puts each order in its tab', () => {
    assert.equal(preorderTab(order('AWAITING_SELLER')), 'ACCEPT');
    assert.equal(preorderTab(order('ACCEPTED', 'TO_BUY')), 'IMPORT');
    assert.equal(preorderTab(order('ACCEPTED', 'BOUGHT')), 'IMPORT');
    assert.equal(preorderTab(order('ACCEPTED', 'ARRIVED')), 'ARRIVED');
  });

  it('has an import step until it arrived in Algeria', () => {
    assert.equal(importStep(order('ACCEPTED', 'TO_BUY')), 'BOUGHT');
    assert.equal(importStep(order('ACCEPTED', 'BOUGHT')), 'ARRIVED');
    assert.equal(importStep(order('ACCEPTED', 'ARRIVED')), null);
    assert.equal(importStep(order('ACCEPTED')), null);
    assert.equal(importStep(order('SHIPPED', 'ARRIVED')), null);
  });
});

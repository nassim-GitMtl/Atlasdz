import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { couponInput, couponState, endOfDayIn, type CouponDraft } from './coupons';
import type { SellerCoupon } from './types';

const now = Date.parse('2026-11-29T10:00:00.000Z');
const draft = (overrides: Partial<CouponDraft> = {}): CouponDraft => ({
  code: ' bienvenue10 ',
  percent: '10',
  minimum: '',
  maxUses: '',
  days: null,
  ...overrides,
});
const coupon = (overrides: Partial<SellerCoupon> = {}): SellerCoupon => ({
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  code: 'BIENVENUE10',
  percentOff: 10,
  minSubtotalMinor: 0,
  maxUses: null,
  usedCount: 0,
  endsAt: null,
  active: true,
  createdAt: '2026-11-01T09:00:00.000Z',
  ...overrides,
});

describe('coupon form', () => {
  it('ends at the end of the day picked on the calendar, whatever the length chosen before', () => {
    assert.equal(
      couponInput(draft({ days: 7, until: '2027-01-15' }), now)?.endsAt,
      '2027-01-15T22:59:00.000Z',
    );
  });

  it('builds the request: upper-case code, centimes, optional fields left out', () => {
    assert.deepEqual(couponInput(draft(), now), {
      code: 'BIENVENUE10',
      percentOff: 10,
      minSubtotalMinor: 0,
    });
    assert.deepEqual(couponInput(draft({ minimum: '5 000', maxUses: '20', days: 7 }), now), {
      code: 'BIENVENUE10',
      percentOff: 10,
      minSubtotalMinor: 500_000,
      maxUses: 20,
      endsAt: '2026-12-06T22:59:00.000Z',
    });
  });
  it('refuses what the API refuses', () => {
    for (const bad of [
      { code: 'ABC' },
      { code: 'PROMO-10' },
      { code: 'A'.repeat(21) },
      { percent: '0' },
      { percent: '91' },
      { percent: '10.5' },
      { minimum: '0' },
      { minimum: 'abc' },
      { maxUses: '0' },
      { maxUses: '100001' },
      { maxUses: '-1' },
    ])
      assert.equal(couponInput(draft(bad), now), undefined, JSON.stringify(bad));
  });
  it('takes a fixed amount in dinars for a code, never for an automatic discount', () => {
    assert.deepEqual(couponInput(draft({ percent: '', amount: '500' }), now), {
      code: 'BIENVENUE10',
      amountOffMinor: 50_000,
      minSubtotalMinor: 0,
    });
    assert.equal(couponInput(draft({ percent: '', amount: '0,5' }), now), undefined);
    assert.deepEqual(couponInput(draft({ automatic: true, amount: '500' }), now), {
      automatic: true,
      percentOff: 10,
      minSubtotalMinor: 0,
    });
  });
  it('ends at 23:59 Algiers time', () => {
    assert.equal(endOfDayIn(0, now), '2026-11-29T22:59:00.000Z');
  });
});

describe('coupon state', () => {
  it('tells active, disabled, expired and used-up codes apart', () => {
    assert.equal(couponState(coupon(), now), 'active');
    assert.equal(couponState(coupon({ active: false }), now), 'disabled');
    assert.equal(couponState(coupon({ endsAt: '2026-11-28T22:59:00.000Z' }), now), 'expired');
    assert.equal(couponState(coupon({ maxUses: 5, usedCount: 5 }), now), 'usedUp');
    assert.equal(couponState(coupon({ maxUses: 5, usedCount: 4 }), now), 'active');
  });
});

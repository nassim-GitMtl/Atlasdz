import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damagedPieces, daysBack, failureReasonOf } from './returns';

test('the reason is read from the order’s history', () => {
  const at = (reason: string) => [
    { status: 'SHIPPED', reason: 'SHIP' },
    { status: 'DELIVERY_FAILED', reason },
  ];
  assert.equal(failureReasonOf(at('FAILED_REFUSED')), 'REFUSED');
  assert.equal(failureReasonOf(at('REPORT_DELIVERY_FAILED')), null);
  assert.equal(failureReasonOf([]), null);
});

test('days and damaged pieces are counted', () => {
  assert.equal(daysBack('2026-12-10T10:00:00.000Z', new Date('2026-12-24T09:00:00.000Z')), 13);
  const item = { offerId: 'o', title: { fr: 'a', ar: 'a' }, variantLabel: null };
  assert.equal(
    damagedPieces([
      { ...item, sent: 3, restocked: 2 },
      { ...item, sent: 1, restocked: 1 },
    ]),
    1,
  );
  assert.equal(damagedPieces([{ ...item, sent: 3, restocked: null }]), 0);
});

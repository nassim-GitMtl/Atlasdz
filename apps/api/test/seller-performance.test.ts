import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { judgePerformance } from '../src/admin/seller-performance.js';

const base = {
  accepted: 0,
  rejected: 0,
  expired: 0,
  delivered: 0,
  failed: 0,
  medianAcceptHours: null,
  rating: null,
  reviews: 0,
};

describe('seller performance flags', () => {
  it('judges nothing on too little data', () => {
    const judged = judgePerformance({
      ...base,
      accepted: 1,
      rejected: 3,
      delivered: 1,
      failed: 3,
      medianAcceptHours: 40,
      rating: 1,
      reviews: 2,
    });
    assert.deepEqual(judged, {
      acceptanceRate: null,
      medianAcceptHours: null,
      failureRate: null,
      rating: null,
      flags: [],
    });
  });

  it('flags low acceptance, slow acceptance, failed deliveries and low ratings', () => {
    const judged = judgePerformance({
      accepted: 6,
      rejected: 2,
      expired: 2,
      delivered: 5,
      failed: 2,
      medianAcceptHours: 13.04,
      rating: 3.44,
      reviews: 3,
    });
    assert.equal(judged.acceptanceRate, 0.6);
    assert.equal(judged.medianAcceptHours, 13);
    assert.equal(judged.rating, 3.4);
    assert.deepEqual(judged.flags, [
      'LOW_ACCEPTANCE',
      'SLOW_ACCEPTANCE',
      'FAILED_DELIVERIES',
      'LOW_RATING',
    ]);
  });

  it('does not flag a shop at the limits', () => {
    const judged = judgePerformance({
      accepted: 8,
      rejected: 1,
      expired: 1,
      delivered: 17,
      failed: 3,
      medianAcceptHours: 12,
      rating: 3.5,
      reviews: 10,
    });
    assert.equal(judged.acceptanceRate, 0.8);
    assert.equal(judged.failureRate, 0.15);
    assert.deepEqual(judged.flags, []);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isFlashSale, timeLeft } from './flash';

const now = Date.parse('2026-12-18T10:00:00.000Z');

describe('flash sales', () => {
  it('counts a promotion ending within 48 hours, not a later or past one', () => {
    assert.equal(isFlashSale('2026-12-19T22:59:59.000Z', now), true);
    assert.equal(isFlashSale('2026-12-20T10:00:00.000Z', now), true);
    assert.equal(isFlashSale('2026-12-20T10:00:01.000Z', now), false);
    assert.equal(isFlashSale('2026-12-18T09:59:59.000Z', now), false);
    assert.equal(isFlashSale(null, now), false);
  });

  it('shows the time left as h:mm:ss', () => {
    assert.equal(timeLeft('2026-12-19T15:04:05.000Z', now), '29:04:05');
    assert.equal(timeLeft('2026-12-18T10:00:00.000Z', now), null);
  });
});

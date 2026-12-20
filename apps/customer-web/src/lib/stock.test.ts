import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stockLabel } from './stock.ts';

test('clients never see the exact stock, only « Stock faible » from 5 left', () => {
  assert.deepEqual(stockLabel(40, 'fr'), { text: 'En stock', low: false });
  assert.deepEqual(stockLabel(6, 'fr'), { text: 'En stock', low: false });
  assert.deepEqual(stockLabel(5, 'fr'), { text: 'Stock faible', low: true });
  assert.deepEqual(stockLabel(1, 'en'), { text: 'Low stock', low: true });
  assert.equal(stockLabel(3, 'ar').text, 'مخزون منخفض');
});

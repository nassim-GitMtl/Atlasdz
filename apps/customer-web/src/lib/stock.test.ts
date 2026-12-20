import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stockLabel } from './stock.ts';

test('clients never see the exact stock, only « Plus que N » from 5 left', () => {
  assert.deepEqual(stockLabel(40, 'fr'), { text: 'En stock', low: false });
  assert.deepEqual(stockLabel(6, 'fr'), { text: 'En stock', low: false });
  assert.deepEqual(stockLabel(5, 'fr'), { text: 'Plus que 5 en stock', low: true });
  assert.deepEqual(stockLabel(1, 'en'), { text: 'Only 1 left in stock', low: true });
  assert.equal(stockLabel(3, 'ar').text, 'بقي 3 فقط في المخزون');
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bucketOf, bucketValue, pageOf } from '../src/speed/speed.js';

describe('real-user speed', () => {
  it('maps every address to a fixed page kind', () => {
    assert.equal(pageOf('SHOP', '/'), 'home');
    assert.equal(pageOf('SHOP', '/product/p-1?lang=fr'), 'product');
    assert.equal(pageOf('SHOP', '/c/abc'), 'category');
    assert.equal(pageOf('SHOP', '/store/deco'), 'store');
    assert.equal(pageOf('SHOP', '/anything/else'), 'other');
    assert.equal(pageOf('SELLER', '/admin/revenue/reports'), 'admin');
    assert.equal(pageOf('SELLER', '/billing'), 'ads-billing');
  });

  it('puts values in bands whose edges match Google thresholds', () => {
    assert.equal(bucketValue('LCP', bucketOf('LCP', 2400)), 2500);
    assert.equal(bucketValue('LCP', bucketOf('LCP', 2500)), 3000);
    assert.equal(bucketValue('CLS', bucketOf('CLS', 0.09)), 0.1);
    assert.equal(bucketValue('TTFB', bucketOf('TTFB', 99_999)), 30_000);
    assert.equal(bucketOf('INP', 0), 0);
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SHARE_IMAGE, productShareLine, shareImage } from './share-meta.ts';

test('seller photos are shared as JPEG copies, PNG assets as is, the rest as the default card', () => {
  const id = '1b2c3d4e-0000-4000-8000-000000000001';
  assert.deepEqual(shareImage(`/media/${id}.webp`), { url: `/media/${id}-share.jpg` });
  assert.deepEqual(shareImage(`/media/${id}.png`), { url: `/media/${id}-share.jpg` });
  assert.deepEqual(shareImage('/assets/air-fryer.png'), { url: '/assets/air-fryer.png' });
  for (const other of ['/assets/product-placeholder.svg', '/assets/hero.avif', null, ''])
    assert.deepEqual(shareImage(other), DEFAULT_SHARE_IMAGE);
});

test('the product line states price, seller and cash on delivery', () => {
  assert.equal(
    productShareLine('fr', '12 510 DA', ['Maison Plus']),
    '12 510 DA · Vendu par Maison Plus · Paiement à la livraison',
  );
  assert.equal(
    productShareLine('en', 'DZD 9,900', ['A', 'B']),
    'From DZD 9,900 · 2 sellers · Cash on delivery',
  );
  assert.match(productShareLine('ar', '12 510 دج', ['Maison Plus']), /الدفع عند الاستلام/);
});

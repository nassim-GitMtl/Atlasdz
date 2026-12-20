import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redirectSystemPath } from '../app/+native-intent';

const open = (path: string) => redirectSystemPath({ path, initial: true });

test('shared shop links open the matching app screen', () => {
  assert.equal(
    open('https://atlas-dz-shop.vercel.app/product/creme-nivea?lang=ar'),
    '/product/creme-nivea',
  );
  assert.equal(
    open('https://atlas-dz-shop.vercel.app/store/nams-cosmetics/'),
    '/store/nams-cosmetics',
  );
  assert.equal(
    open('https://atlas-dz-shop.vercel.app/orders/0f8b6f0e-1111-4c2a-9f00-123456789abc?placed=1'),
    '/order/0f8b6f0e-1111-4c2a-9f00-123456789abc',
  );
  assert.equal(open('/flash?lang=fr'), '/flash');
});

test('the app’s own paths pass unchanged', () => {
  assert.equal(open('atlasdz://product/x'), 'atlasdz://product/x');
  assert.equal(open('/cart'), '/cart');
  assert.equal(open('https://x.dz/product/a/b'), 'https://x.dz/product/a/b');
});

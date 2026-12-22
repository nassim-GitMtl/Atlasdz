import assert from 'node:assert/strict';
import test from 'node:test';
import { getCategories, getCategoryBanner } from './catalog-api.ts';

test('concurrent navigation reads share work, retry failures and never share searches', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) throw new Error('offline');
    return Response.json({ items: [] });
  });
  await assert.rejects(getCategories());
  const [a, b] = await Promise.all([getCategories(), getCategories(), getCategories()]);
  assert.notEqual(a, b);
  assert.equal(calls, 2);
  await getCategories('phone');
  await getCategories('camera');
  assert.equal(calls, 4);
});

test('only empty banner slots are reused and newly active campaigns count each view', async (t) => {
  let calls = 0;
  let now = 1;
  t.mock.method(Date, 'now', () => now);
  const banner = {
    promotionId: '10000000-0000-4000-8000-000000000001',
    productSlug: 'phone',
    headline: 'Summer',
    shopName: 'Atlas',
  };
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ items: ++calls === 1 ? [] : [banner] }),
  );
  assert.equal(await getCategoryBanner('phones'), null);
  assert.equal(await getCategoryBanner('phones'), null);
  assert.equal(calls, 1);
  now += 31000;
  assert.deepEqual(await getCategoryBanner('phones'), banner);
  assert.deepEqual(await getCategoryBanner('phones'), banner);
  assert.equal(calls, 3);
});

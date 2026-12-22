import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deskChoicesFor, deskNotice } from './shop-desks';

test('sends one office per shop that has one picked', () => {
  assert.deepEqual(deskChoicesFor({ a: 'd1' }, ['a', 'b']), [{ sellerId: 'a', deskId: 'd1' }]);
  assert.deepEqual(deskChoicesFor({ c: 'd9' }, ['a']), []);
});

test('tells the customer when the offices are elsewhere in the wilaya', () => {
  const fr = deskNotice('WILAYA', 'Sidi Rached', 'Tipaza', 'fr') ?? '';
  assert.ok(fr.includes('Sidi Rached') && fr.includes('Tipaza'));
  assert.ok((deskNotice('WILAYA', 'Sidi Rached', 'Tipaza', 'ar') ?? '').includes('Tipaza'));
  assert.equal(deskNotice('COMMUNE', 'Bab Ezzouar', 'Alger', 'fr'), null);
});

test('says when the wilaya has no office', () => {
  assert.equal(deskNotice('NONE', 'X', 'Illizi', 'fr'), 'Pas de bureau dans cette wilaya');
  assert.equal(deskNotice('NONE', 'X', 'Illizi', 'en'), 'No office in this wilaya');
});

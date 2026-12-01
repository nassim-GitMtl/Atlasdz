import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifiedLabel, verifiedMeaning } from './verified-seller.ts';

test('the badge says what was checked, when, and what it does not guarantee', () => {
  assert.equal(verifiedLabel('fr'), 'Vendeur vérifié');
  const fr = verifiedMeaning('fr', '30 novembre 2026');
  assert.match(fr, /NIF de ce vendeur le 30 novembre 2026\./);
  assert.match(fr, /ne garantit ni les produits ni la livraison/);
  assert.doesNotMatch(verifiedMeaning('en', null), / on /);
  assert.match(verifiedMeaning('ar', null), /لا يضمن المنتجات/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { importRequestMessage, parseImportRequest } from './import-request.ts';

test('an import request becomes one clear message for the shop (owner, 2026-12-21)', () => {
  const fields: Record<string, string> = {
    product: 'Baskets Nike Air taille 42, noir',
    link: 'https://example.com/p/1',
    quantity: '2',
    budget: '15 000',
  };
  const request = parseImportRequest((key) => fields[key] ?? '');
  assert.ok(request);
  assert.equal(
    importRequestMessage(request, 'fr'),
    '📦 Demande d’importation\nProduit : Baskets Nike Air taille 42, noir\nLien : https://example.com/p/1\nQuantité : 2\nBudget : 15 000 DA',
  );
  assert.equal(
    parseImportRequest((key) => ({ product: 'ab' })[key] ?? ''),
    null,
  );
  assert.equal(
    parseImportRequest((key) => ({ product: 'Sac', link: 'nope' })[key] ?? ''),
    null,
  );
  assert.deepEqual(
    parseImportRequest((key) => ({ product: 'Sac à dos' })[key] ?? ''),
    {
      product: 'Sac à dos',
      link: '',
      quantity: 1,
      budget: null,
    },
  );
});

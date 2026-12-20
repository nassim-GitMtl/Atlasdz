import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTemplate, readProductImport, MAX_IMPORT_PRODUCTS } from './product-import.ts';

const categories = [
  {
    id: '0f8b6f0e-1111-4c2a-9f00-123456789abc',
    slug: 'beaute-et-soins',
    title: { fr: 'Beauté et soins', ar: 'الجمال والعناية' },
  },
];
const id = (line: number) => `0f8b6f0e-2222-4c2a-9f00-${String(line).padStart(12, '0')}`;
const header = 'nom;nom_arabe;categorie;marque;modele;prix_da;stock;description';

test('the template reads back as one valid product', () => {
  const result = readProductImport(importTemplate(), categories, id);
  assert.ok(result);
  assert.equal(result.products.length, 1);
  const [first] = result.products;
  assert.deepEqual(first?.issues, []);
  assert.equal(first?.input?.initialOffer?.priceMinor, 120_000);
  assert.equal(first?.input?.initialOffer?.availableQuantity, 15);
  assert.deepEqual(first?.input?.specs, [
    { key: 'brand', value: 'Nivea' },
    { key: 'model', value: 'Soft' },
  ]);
});

test('each line says what is wrong, with its spreadsheet line number', () => {
  const text = [
    header,
    ';;beaute et soins;;;900;3;', // no name
    'Savon;;Jouets;;;900;3;', // unknown category
    'Savon;;Beauté et soins;;;gratuit;3;', // bad price
    'Savon;;Beauté et soins;;;900;-1;', // bad stock
    'Savon;;Beauté et soins;;;900;3;Trop court', // short description
    'Savon;;BEAUTE ET SOINS;;;1 500,50;;', // empty description: team writes it
    'Savon;;Beauté et soins;;;gratuit;3;Trop court', // every error of the line at once
  ].join('\n');
  const result = readProductImport(text, categories, id);
  assert.ok(result);
  assert.deepEqual(
    result.products.map((product) => [product.line, product.issues]),
    [
      [2, ['TITLE_REQUIRED']],
      [3, ['CATEGORY_UNKNOWN']],
      [4, ['PRICE_INVALID']],
      [5, ['STOCK_INVALID']],
      [6, ['DESCRIPTION_TOO_SHORT']],
      [7, []],
      [8, ['PRICE_INVALID', 'DESCRIPTION_TOO_SHORT']],
    ],
  );
  const last = result.products[5]?.input;
  assert.equal(last?.helpRequested, true);
  assert.equal(last?.initialOffer?.priceMinor, 150_050);
  assert.equal(last?.initialOffer?.availableQuantity, 0);
});

test('another file is refused, and large files are cut', () => {
  assert.equal(readProductImport('a;b\n1;2', categories, id), null);
  const many = [header, ...Array.from({ length: MAX_IMPORT_PRODUCTS + 5 }, () => 'x;;;;;1;1;')];
  const result = readProductImport(many.join('\n'), categories, id);
  assert.equal(result?.products.length, MAX_IMPORT_PRODUCTS);
  assert.equal(result?.tooMany, true);
});

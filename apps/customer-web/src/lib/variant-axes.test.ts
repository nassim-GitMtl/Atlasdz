import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pickVariant, splitVariants, swatchColor, valueState } from './variant-axes.ts';

const v = (id: string, label: string) => ({ id, label });
const shirt = [
  v('1', 'Marron · M'),
  v('2', 'Marron · XS'),
  v('3', 'Beige · XS'),
  v('4', 'Noir · L'),
  v('5', 'Noir · XS'),
  v('6', 'Beige · L'),
];

test('a colour·size product becomes a colour row then a size row, sizes in shop order', () => {
  const split = splitVariants('color_size', shirt);
  assert.deepEqual(split?.axes, [
    { kind: 'color', values: ['Marron', 'Beige', 'Noir'] },
    { kind: 'size', values: ['XS', 'M', 'L'] },
  ]);
  assert.deepEqual(split?.valuesOf('5'), ['Noir', 'XS']);
});

test('numeric sizes sort by number, unknown sizes keep their order after known ones', () => {
  const split = splitVariants('size', [v('a', '42'), v('b', '38'), v('c', 'Unique'), v('d', '40')]);
  assert.deepEqual(split?.axes[0]?.values, ['38', '40', '42', 'Unique']);
});

test('a combined kind whose labels do not split in two keeps the old flat list', () => {
  assert.equal(splitVariants('color_size', [v('1', 'Rouge · M'), v('2', 'Bleu')]), null);
  assert.equal(splitVariants(null, shirt), null);
});

test('changing the colour keeps the size when that pair exists, else the first in stock', () => {
  const split = splitVariants('color_size', shirt);
  assert.ok(split);
  const inStock = (id: string) => id !== '3';
  assert.equal(pickVariant(split, '2', 0, 'Noir', inStock), '5');
  // Beige · M does not exist: Beige · L is the in-stock Beige (Beige · XS is sold out).
  assert.equal(pickVariant(split, '1', 0, 'Beige', inStock), '6');
  assert.equal(pickVariant(split, '2', 1, 'L', inStock), undefined);
  assert.equal(pickVariant(split, '4', 1, 'XS', inStock), '5');
});

test('a size is missing when the pair does not exist, out when not in stock', () => {
  const split = splitVariants('color_size', shirt);
  assert.ok(split);
  const inStock = (id: string) => id !== '5';
  assert.equal(valueState(split, '4', 1, 'M', inStock), 'missing');
  assert.equal(valueState(split, '4', 1, 'XS', inStock), 'out');
  assert.equal(valueState(split, '4', 1, 'L', inStock), 'ok');
  // A colour is out only when none of its options is in stock.
  assert.equal(
    valueState(split, '4', 0, 'Noir', (id) => id !== '4' && id !== '5'),
    'out',
  );
  assert.equal(valueState(split, '4', 0, 'Marron', inStock), 'ok');
});

test('swatch colours come from the colour name, in French, Arabic or English', () => {
  assert.equal(swatchColor('Noir'), '#1b1b1f');
  assert.equal(swatchColor('bleu marine'), '#1f2d52');
  assert.equal(swatchColor('Doré'), '#c9a23f');
  assert.equal(swatchColor('أحمر'), '#c62828');
  assert.equal(swatchColor('Red'), '#c62828');
  assert.equal(swatchColor('Imprimé fleuri'), null);
});

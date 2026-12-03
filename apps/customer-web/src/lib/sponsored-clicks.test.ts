import test from 'node:test';
import assert from 'node:assert/strict';
import { addClick, readClicks } from './sponsored-clicks.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('keeps the last ten valid click ids, newest last, without duplicates', () => {
  let value: string | undefined;
  for (let n = 1; n <= 12; n += 1) value = addClick(value, id(n));
  assert.deepEqual(
    readClicks(value),
    Array.from({ length: 10 }, (_, i) => id(i + 3)),
  );
  assert.deepEqual(readClicks(addClick(value, id(5))).at(-1), id(5));
  assert.equal(readClicks(addClick(value, id(5))).length, 10);
});

test('ignores anything that is not a click id', () => {
  assert.deepEqual(readClicks(`x.${id(1)}.<script>`), [id(1)]);
  assert.deepEqual(readClicks(undefined), []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { joinName, splitName } from './contact-name.ts';

test('first and last name make one delivery name, and saved names split back', () => {
  assert.equal(joinName(' Leila ', ' Mansouri '), 'Leila Mansouri');
  assert.deepEqual(splitName('Leila Ben Ali'), { first: 'Leila', last: 'Ben Ali' });
  assert.deepEqual(splitName('Amine'), { first: 'Amine', last: '' });
  assert.deepEqual(splitName(''), { first: '', last: '' });
});

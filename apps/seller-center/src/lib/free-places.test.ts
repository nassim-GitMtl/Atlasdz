import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toggleCommune, toggleWilaya, wilayaState } from './free-places.ts';

const all = ['a1', 'a2', 'a3'];
const none = { wilayaIds: [], communeIds: ['b1'] };

test('a whole wilaya replaces its communes chosen one by one', () => {
  const some = toggleCommune(none, 'A', all, 'a1');
  assert.deepEqual(some, { wilayaIds: [], communeIds: ['b1', 'a1'] });
  assert.equal(wilayaState(some, 'A', all), 'some');
  const whole = toggleWilaya(some, 'A', all);
  assert.deepEqual(whole, { wilayaIds: ['A'], communeIds: ['b1'] });
  assert.equal(wilayaState(whole, 'A', all), 'all');
  assert.deepEqual(toggleWilaya(whole, 'A', all), none);
});

test('a commune taken out of a whole wilaya leaves the others', () => {
  const out = toggleCommune({ wilayaIds: ['A'], communeIds: [] }, 'A', all, 'a2');
  assert.deepEqual(out, { wilayaIds: [], communeIds: ['a1', 'a3'] });
  assert.deepEqual(toggleCommune(out, 'A', all, 'a2'), { wilayaIds: ['A'], communeIds: [] });
});

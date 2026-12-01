import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verificationCopy, verificationState } from './verification-copy.ts';

test('the badge shows only for a check that still matches the declared identity', () => {
  assert.equal(verificationState(null), 'none');
  assert.equal(verificationState(undefined), 'none');
  assert.equal(verificationState({ current: true }), 'current');
  assert.equal(verificationState({ current: false }), 'outdated');
});

test('every language has the same texts', () => {
  const keys = Object.keys(verificationCopy.fr).sort();
  for (const locale of ['en', 'ar'] as const)
    assert.deepEqual(Object.keys(verificationCopy[locale]).sort(), keys);
});

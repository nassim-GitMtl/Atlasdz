import assert from 'node:assert/strict';
import { test } from 'node:test';

import { reviewError } from './review-error.ts';

test('an incomplete shop names the presentation while legal details are not asked', () => {
  assert.equal(reviewError('format', 'APPROVE', false), 'profile');
});

test('an incomplete shop names the legal details when they are asked', () => {
  assert.equal(reviewError('format', 'APPROVE', true), 'legal');
});

test('other errors keep their meaning', () => {
  assert.equal(reviewError('conflict', 'APPROVE', false), 'conflict');
  assert.equal(reviewError('format', 'REJECT', false), 'unavailable');
  assert.equal(reviewError('boom', 'APPROVE', false), 'unavailable');
});

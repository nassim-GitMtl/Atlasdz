import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentSecurityPolicy, newNonce } from './csp.ts';

test('pages allow only scripts carrying the response nonce', () => {
  const policy = contentSecurityPolicy('abc123');
  assert.match(policy, /script-src 'self' 'nonce-abc123' 'strict-dynamic'(;|$)/);
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /object-src 'none'/);
  assert.match(contentSecurityPolicy('x', true), /'unsafe-eval'/);
});

test('a new nonce for every response', () => {
  const first = newNonce();
  assert.notEqual(first, newNonce());
  assert.match(first, /^[A-Za-z0-9+/]{40,}={0,2}$/);
});

test('marketing tools add only their own origins', () => {
  const policy = contentSecurityPolicy('n', false, {
    connect: ['https://www.facebook.com'],
    img: ['https://www.facebook.com'],
  });
  assert.match(policy, /connect-src 'self' https:\/\/www\.facebook\.com(;|$)/);
  assert.match(policy, /img-src 'self' data: blob: https:\/\/www\.facebook\.com(;|$)/);
  assert.match(contentSecurityPolicy('n'), /connect-src 'self'(;|$)/);
});

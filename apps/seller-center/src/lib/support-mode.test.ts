import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minutesLeft, parseSupport, supportBand, supportCookie } from './support-mode.ts';

test('the support cookie keeps the shop, its name and the end, and refuses anything else', () => {
  const value = supportCookie({
    sellerId: '0b4f4f4e-8f5e-4a39-9d5c-0a1f2b3c4d5e',
    name: 'Dar Bazar | « test »',
    endsAt: '2026-12-22T16:30:00.000Z',
  });
  assert.deepEqual(parseSupport(value), {
    sellerId: '0b4f4f4e-8f5e-4a39-9d5c-0a1f2b3c4d5e',
    name: 'Dar Bazar | « test »',
    endsAt: '2026-12-22T16:30:00.000Z',
  });
  assert.equal(parseSupport(undefined), null);
  assert.equal(parseSupport('nonsense'), null);
  assert.equal(parseSupport(encodeURIComponent(JSON.stringify({ sellerId: 'x' }))), null);
});

test('minutes left round up and never go below zero', () => {
  const now = Date.parse('2026-12-22T15:30:00.000Z');
  assert.equal(minutesLeft('2026-12-22T16:30:00.000Z', now), 60);
  assert.equal(minutesLeft('2026-12-22T15:30:30.000Z', now), 1);
  assert.equal(minutesLeft('2026-12-22T15:00:00.000Z', now), 0);
});

test('the band says who the admin acts as, in each language', () => {
  assert.equal(
    supportBand('fr', 'Dar Bazar', 58),
    'MODE ADMIN — vous agissez comme « Dar Bazar » · fin dans 58 min',
  );
  assert.match(supportBand('ar', 'Dar Bazar', 5), /Dar Bazar/);
  assert.match(supportBand('en', 'Dar Bazar', 5), /acting as/);
  assert.match(supportBand('fr', 'Dar Bazar', 0), /terminé/);
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { hubTiles, nextStep, setupProgress } from './seller-hub';

const darBazar = [
  { key: 'PROFILE', done: false },
  { key: 'PHONE', done: true },
  { key: 'APPROVED', done: true },
  { key: 'DELIVERY', done: true },
  { key: 'PRODUCTS', done: false },
  { key: 'DETAILS', done: false },
];

describe('setupProgress', () => {
  it('leaves out the approval and legal steps', () => {
    assert.deepEqual(
      setupProgress([
        { key: 'PROFILE', done: false },
        { key: 'PHONE', done: true },
        { key: 'APPROVED', done: true },
        { key: 'LEGAL', done: false },
      ]),
      { done: 1, total: 2 },
    );
  });
});

describe('nextStep', () => {
  it('gives the first step still to do', () => {
    assert.equal(nextStep(darBazar), 'PROFILE');
  });
  it('is null when everything is done', () => {
    assert.equal(nextStep(darBazar.map((step) => ({ ...step, done: true }))), null);
  });
  it('never asks for legal information', () => {
    assert.equal(
      nextStep([
        ...darBazar.map((step) => ({ ...step, done: true })),
        { key: 'LEGAL', done: false },
      ]),
      null,
    );
  });
});

describe('hubTiles', () => {
  it('hides the owner-only tiles from a team member', () => {
    const tiles = hubTiles({ role: 'STAFF', status: 'APPROVED' });
    for (const key of ['profile', 'logo', 'socials', 'coupons', 'accounts', 'team'] as const) {
      assert.ok(!tiles.includes(key), key);
    }
  });
  it('hides selling tools until the shop is approved', () => {
    const tiles = hubTiles({ role: 'OWNER', status: 'PENDING_REVIEW' });
    for (const key of ['promotions', 'coupons', 'promote', 'billing', 'team'] as const) {
      assert.ok(!tiles.includes(key), key);
    }
    assert.ok(tiles.includes('logo'));
  });
  it('shows every tile to the owner of an approved shop', () => {
    assert.equal(hubTiles({ role: 'OWNER', status: 'APPROVED' }).length, 14);
  });
  it('puts « Réseaux sociaux » next to the phones, for every owner (owner, 2026-12-23)', () => {
    for (const status of ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED']) {
      const tiles = hubTiles({ role: 'OWNER', status });
      assert.equal(tiles[tiles.indexOf('phones') + 1], 'socials', status);
    }
  });
});

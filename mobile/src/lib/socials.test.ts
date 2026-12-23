import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shopSocials } from './socials';

test('shopSocials lists only the filled networks, in Instagram, Facebook, TikTok order', () => {
  assert.deepEqual(shopSocials({ tiktok: 'dar.bazar', instagram: 'darbazar' }), [
    { network: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/darbazar/' },
    { network: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/@dar.bazar' },
  ]);
});

test('shopSocials links a numeric Facebook id to its profile page', () => {
  assert.deepEqual(shopSocials({ facebook: '100012345' }), [
    {
      network: 'facebook',
      name: 'Facebook',
      url: 'https://www.facebook.com/profile.php?id=100012345',
    },
  ]);
});

test('shopSocials is empty without socials or with empty names', () => {
  assert.deepEqual(shopSocials(undefined), []);
  assert.deepEqual(shopSocials({ instagram: null, facebook: '' }), []);
});

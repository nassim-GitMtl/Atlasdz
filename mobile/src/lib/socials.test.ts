import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shopSocials, socialHandle } from './socials';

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

// Same cases as packages/contracts/test/socials.test.ts: the app keeps the same rules.
test('keeps only the account name of what the shop typed (owner, 2026-12-22)', () => {
  assert.equal(socialHandle('instagram', '@atlas.import'), 'atlas.import');
  assert.equal(
    socialHandle('instagram', 'https://www.instagram.com/atlas.import/?hl=fr'),
    'atlas.import',
  );
  assert.equal(socialHandle('instagram', 'instagram.com/atlas_import'), 'atlas_import');
  assert.equal(socialHandle('tiktok', 'https://www.tiktok.com/@atlas.dz'), 'atlas.dz');
  assert.equal(socialHandle('facebook', 'fb.com/atlasimport'), 'atlasimport');
  assert.equal(
    socialHandle('facebook', 'https://web.facebook.com/profile.php?id=100012345678'),
    '100012345678',
  );
  assert.equal(socialHandle('instagram', '  '), null);
  // Another site, a script or a bad name is refused, never stored.
  assert.equal(socialHandle('instagram', 'https://evil.example/atlas'), undefined);
  assert.equal(socialHandle('facebook', 'javascript:alert(1)'), undefined);
  assert.equal(socialHandle('tiktok', 'a b'), undefined);
  assert.equal(socialHandle('facebook', 'abc'), undefined);
});

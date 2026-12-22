import assert from 'node:assert/strict';
import { test } from 'node:test';
import { socialHandle, socialUrl } from '../src/socials.js';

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

test('links each account to the network’s own page', () => {
  assert.equal(socialUrl('instagram', 'atlas.import'), 'https://www.instagram.com/atlas.import/');
  assert.equal(socialUrl('tiktok', 'atlas.dz'), 'https://www.tiktok.com/@atlas.dz');
  assert.equal(
    socialUrl('facebook', '100012345678'),
    'https://www.facebook.com/profile.php?id=100012345678',
  );
  assert.equal(socialUrl('facebook', 'atlasimport'), 'https://www.facebook.com/atlasimport');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appLinksConfig } from './app-links.ts';

const SHA =
  'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

test('app links stay off until their values are set', () => {
  assert.deepEqual(appLinksConfig({}), {
    fingerprints: [],
    appleAppId: null,
    playUrl: null,
    appStoreId: null,
  });
});

test('only well-formed values are used', () => {
  const config = appLinksConfig({
    ANDROID_CERT_SHA256: `${SHA.toLowerCase()}, nope`,
    APPLE_APP_ID: 'J7TTYMND8S.dz.atlasdz.app',
    PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=dz.atlasdz.app',
    APP_STORE_ID: '1234567890',
  });
  assert.deepEqual(config.fingerprints, [SHA]);
  assert.equal(config.appleAppId, 'J7TTYMND8S.dz.atlasdz.app');
  assert.ok(config.playUrl?.startsWith('https://play.google.com/'));
  assert.equal(appLinksConfig({ PLAY_STORE_URL: 'https://evil.example/x' }).playUrl, null);
  assert.equal(appLinksConfig({ APPLE_APP_ID: 'X.other.app' }).appleAppId, null);
});

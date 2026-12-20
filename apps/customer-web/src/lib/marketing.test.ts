import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adsConfigured, marketingConfig, marketingSources, pixelLoaders } from './marketing.ts';

test('every tool stays off until its id is set', () => {
  const none = marketingConfig({});
  assert.equal(adsConfigured(none), false);
  assert.equal(none.umamiScript, null);
  assert.deepEqual(marketingSources(none), { connect: [], img: [] });
  assert.equal(pixelLoaders(none), '');
});

test('only well-formed ids reach the page script', () => {
  const bad = marketingConfig({
    META_PIXEL_ID: "123');alert(1)//",
    TIKTOK_PIXEL_ID: 'C0<script>',
    UMAMI_SCRIPT_URL: 'http://stats.example.dz/script.js',
    UMAMI_WEBSITE_ID: '0f8b6f0e-1111-4c2a-9f00-123456789abc',
  });
  assert.equal(bad.metaPixel, null);
  assert.equal(bad.tiktokPixel, null);
  assert.equal(bad.umamiScript, null, 'https only');
  const good = marketingConfig({
    META_PIXEL_ID: ' 1234567890123456 ',
    TIKTOK_PIXEL_ID: 'CABCDEF123456789',
    UMAMI_SCRIPT_URL: 'https://stats.example.dz/script.js',
    UMAMI_WEBSITE_ID: '0f8b6f0e-1111-4c2a-9f00-123456789abc',
  });
  assert.equal(good.metaPixel, '1234567890123456');
  assert.match(pixelLoaders(good), /fbq\('init','1234567890123456'\)/);
  assert.match(pixelLoaders(good), /ttq\.load\('CABCDEF123456789'\)/);
  assert.ok(marketingSources(good).connect.includes('https://stats.example.dz'));
});

test('Umami needs both the script address and the site id', () => {
  assert.equal(
    marketingConfig({ UMAMI_SCRIPT_URL: 'https://stats.example.dz/script.js' }).umamiScript,
    null,
  );
});

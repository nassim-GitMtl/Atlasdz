import assert from 'node:assert/strict';
import { test } from 'node:test';
import { languageSwitchHref, localizedHref } from './i18n.ts';

test('product questions preserve their product and language with one query delimiter', () => {
  const href = localizedHref('/messages/shop/maison-plus?product=air-fryer-5l', 'ar');
  const url = new URL(href, 'https://shop.example');
  assert.equal(url.searchParams.get('product'), 'air-fryer-5l');
  assert.equal(url.searchParams.get('lang'), 'ar');
  assert.equal(href.split('?').length, 2);
});

test('localized links merge parameters and preserve fragments and repeated filters', () => {
  assert.equal(
    localizedHref('/search?q=old&lang=fr#results', 'en', { q: 'café' }),
    '/search?q=caf%C3%A9&lang=en#results',
  );
  const url = new URL(
    languageSwitchHref('/search?product=sample#results', 'ar', {
      brand: ['One', 'Two'],
      lang: 'fr',
    }),
    'https://shop.example',
  );
  assert.equal(url.searchParams.get('product'), 'sample');
  assert.deepEqual(url.searchParams.getAll('brand'), ['One', 'Two']);
  assert.equal(url.searchParams.get('lang'), 'ar');
  assert.equal(url.hash, '#results');
});

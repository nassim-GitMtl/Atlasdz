import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGoogleMapsUrl, ShippingOfficeInputSchema } from '../src/orders.js';

test('only Google Maps links are accepted for an office', () => {
  for (const good of [
    'https://maps.app.goo.gl/AbC123',
    'https://www.google.com/maps/place/Yalidine/@36.7,3.2,17z',
    'https://goo.gl/maps/xyz',
    'https://maps.google.com/?q=36.7,3.2',
    'https://www.google.dz/maps/place/x',
  ])
    assert.equal(isGoogleMapsUrl(good), true, good);
  for (const bad of [
    'http://maps.app.goo.gl/AbC123',
    'https://www.google.com/search?q=x',
    'https://goo.gl/abc',
    'https://maps.app.goo.gl.evil.dz/x',
    'https://user@maps.app.goo.gl/x',
    'javascript:alert(1)',
    'not a link',
  ])
    assert.equal(isGoogleMapsUrl(bad), false, bad);
});

test('an office needs a name; address and map are optional', () => {
  assert.equal(ShippingOfficeInputSchema.safeParse({ name: 'Yalidine Sour' }).success, true);
  assert.equal(
    ShippingOfficeInputSchema.safeParse({
      name: 'Yalidine Sour',
      address: 'Rue 1',
      mapsUrl: 'https://maps.app.goo.gl/AbC',
    }).success,
    true,
  );
  assert.equal(ShippingOfficeInputSchema.safeParse({ name: 'Y' }).success, false);
  assert.equal(
    ShippingOfficeInputSchema.safeParse({ name: 'Yalidine', mapsUrl: 'https://evil.dz' }).success,
    false,
  );
});

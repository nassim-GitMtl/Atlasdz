import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackingLink } from '../src/tracking-link.js';

const id = '9b7c43e6-0000-4000-8000-000000000000';
const EC = 'ECAB121234567890123';
const at = (carrier: string, number = 'AB-12') => trackingLink(carrier, number, id);

test('each carrier opens its own page', () => {
  const page = (url: string) => ({ url, direct: false });
  assert.deepEqual(at('Yalidine'), page('https://yalidine.com/suivre-un-colis/'));
  assert.deepEqual(at('ZR Express'), page('https://www.zrexpress.net/en/track'));
  assert.deepEqual(at('Maystro Delivery'), page('https://maystro-delivery.com/trackingSD.html'));
  assert.deepEqual(at('Noest'), page('https://app.noest-dz.com/list/t'));
  assert.deepEqual(at('EMS'), page('https://www.ems.dz/'));
  assert.deepEqual(at('DHD'), page('https://dhd-dz.com/'));
  assert.deepEqual(at('Anderson'), {
    url: 'https://suivi.ecotrack.dz/fr/track/224/AB-12',
    direct: true,
  });
});

test('an EcoTrack number opens the parcel, whoever carries it', () => {
  const parcel = { url: `https://suivi.ecotrack.dz/fr/suivi/${EC}`, direct: true };
  assert.deepEqual(at('DHD', EC), parcel);
  assert.deepEqual(at('Rapid Colis', EC), parcel);
  // One digit short: not that format.
  assert.equal(at('Rapid Colis', EC.slice(0, -1)), null);
});

test('case, accents and an account name do not matter', () => {
  assert.equal(at('YALIDINÉ')?.url, at('Yalidine')?.url);
  assert.equal(at('zr express')?.url, at('ZR Express')?.url);
  assert.equal(at('Atlas DZ Yalidine')?.url, at('Yalidine')?.url);
  assert.equal(at('EcoTrack anderson.ecotrack.dz')?.direct, true);
});

test('no link without a known carrier or a number of its own', () => {
  assert.equal(at('Karim taxi'), null);
  assert.equal(at('Systems Express'), null);
  for (const shop of ['Livraison par la boutique', 'توصيل المتجر', 'Shop delivery'])
    assert.equal(at(shop, EC), null);
  assert.equal(at('Yalidine', '9B7C43E6'), null);
  assert.equal(at('Anderson', ''), null);
});

test('a number never changes the address', () => {
  assert.equal(
    at('Anderson', '../x?y=1#z')?.url,
    'https://suivi.ecotrack.dz/fr/track/224/..%2Fx%3Fy%3D1%23z',
  );
});

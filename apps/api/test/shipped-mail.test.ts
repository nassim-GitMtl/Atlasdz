import assert from 'node:assert/strict';
import { test } from 'node:test';
import { customerOrderStatusMail } from '../src/notifications/mail-templates.js';

const mail = (
  locale: 'fr' | 'ar' | 'en',
  shipment: Parameters<typeof customerOrderStatusMail>[5],
) =>
  customerOrderStatusMail(
    'client@example.dz',
    locale,
    'SHIPPED',
    'Boutique',
    'https://shop.example/orders/1',
    shipment,
  ).text;
const url = 'https://yalidine.com/suivre-un-colis/';

test('the shipped e-mail gives the carrier’s page under the number', () => {
  for (const locale of ['fr', 'ar', 'en'] as const)
    assert.ok(
      mail(locale, { carrier: 'Yalidine', trackingReference: 'YAL-1', url }).includes(
        `YAL-1\n${url}\n`,
      ),
      locale,
    );
});

test('without a page or a number, the e-mail says only what is known', () => {
  const unknown = mail('fr', { carrier: 'Karim taxi', trackingReference: 'K-12', url: null });
  assert.ok(unknown.includes('Transporteur : Karim taxi — suivi : K-12\nhttps://shop.example'));
  const shop = mail('fr', {
    carrier: 'Livraison par la boutique',
    trackingReference: null,
    url: null,
  });
  assert.ok(shop.includes('Transporteur : Livraison par la boutique\n'));
  assert.ok(!shop.includes('suivi :'));
});

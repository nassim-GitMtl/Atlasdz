import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SellerOrder } from './types';
import { confirmationMessage, shippedMessage, whatsappLink, whatsappNumber } from './whatsapp';

test('Algerian mobile numbers become WhatsApp numbers; others are refused', () => {
  assert.equal(whatsappNumber('0555 12 34 56'), '213555123456');
  assert.equal(whatsappNumber('+213 661 23 45 67'), '213661234567');
  assert.equal(whatsappNumber('00213770123456'), '213770123456');
  for (const bad of ['021 23 45 67', '12345', '+33612345678', ''])
    assert.equal(whatsappNumber(bad), null, bad);
});

const order = {
  status: 'AWAITING_SELLER',
  shipment: null,
  snapshot: {
    sellerName: 'Boutique Amina',
    totalMinor: 1350000,
    items: [
      {
        productId: '11111111-1111-4111-8111-111111111111',
        title: { fr: 'Friteuse 5 L', ar: 'مقلاة 5 ل' },
        variantLabel: 'Noir',
        quantity: 1,
      },
      {
        productId: '22222222-2222-4222-8222-222222222222',
        title: { fr: 'Bol', ar: 'وعاء' },
        variantLabel: null,
        quantity: 2,
      },
    ],
    deliveryRate: {
      destination: {
        name: { fr: 'Bab Ezzouar', ar: 'باب الزوار' },
        wilaya: { name: { fr: 'Alger', ar: 'الجزائر' } },
      },
    },
  },
  deliveryContact: { recipientName: 'Karim', phone: '0555123456' },
  productLinks: [{ productId: '11111111-1111-4111-8111-111111111111', slug: 'friteuse-5-l' }],
} as unknown as SellerOrder;

test('the message names the shop, each product with its link, the amount and the place', () => {
  const site = 'https://atlas.example';
  const fr = confirmationMessage(order, 'fr', site);
  const has = (message: string, part: string) => assert.ok(message.includes(part), part);
  assert.ok(fr.startsWith('Bonjour Karim 👋'));
  has(fr, 'C’est *Boutique Amina* sur Atlas DZ');
  has(fr, '• Friteuse 5 L (Noir) × 1\nhttps://atlas.example/product/friteuse-5-l\n• Bol × 2\n');
  assert.match(fr, /\*13\s500 DA\* \(livraison comprise\)/u);
  has(fr, '📍 Livraison à : Bab Ezzouar, Alger');
  has(fr, 'répondez simplement *OUI*');
  const ar = confirmationMessage(order, 'ar', site);
  has(ar, 'معك *Boutique Amina*');
  has(ar, '• مقلاة 5 ل (Noir) × 1\nhttps://atlas.example/product/friteuse-5-l?lang=ar');
  has(ar, '📍 التوصيل إلى: باب الزوار، الجزائر');
  has(ar, '*نعم*');
  assert.ok(!confirmationMessage(order, 'fr').includes('https:'));
});

test('the link opens WhatsApp on the buyer with the message, or is absent without a phone', () => {
  const link = whatsappLink(order, 'fr') ?? '';
  assert.ok(link.startsWith('https://wa.me/213555123456?text='));
  assert.equal(decodeURIComponent(link.split('?text=')[1] ?? ''), confirmationMessage(order, 'fr'));
  assert.equal(whatsappLink({ ...order, deliveryContact: null } as SellerOrder, 'fr'), null);
});

test('« Commande expédiée » gives the number and the carrier’s page, when there are any', () => {
  const sent = (carrier: string, trackingReference: string, locale: 'fr' | 'ar' = 'fr') =>
    shippedMessage(
      {
        ...order,
        id: '9b7c43e6-0000-4000-8000-000000000000',
        shipment: { method: 'SELLER_ARRANGED', carrier, trackingReference },
      } as SellerOrder,
      locale,
    );
  const page = 'https://yalidine.com/suivre-un-colis/';
  assert.ok(sent('Yalidine', 'YAL-1').includes(`suivi : *YAL-1*\n${page}\n`));
  assert.ok(sent('Yalidine', 'YAL-1', 'ar').includes(`*YAL-1*\n${page}\n`));
  assert.ok(sent('Karim taxi', 'K-12').includes('*K-12*'));
  assert.ok(!sent('Karim taxi', 'K-12').includes('https:'));
  // The shop delivers itself: neither a number nor a page.
  assert.ok(!sent('Shop delivery', '9B7C43E6').includes('🔎'));
});

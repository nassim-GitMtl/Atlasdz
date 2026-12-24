import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SellerOrder } from '@atlas/contracts';
import { confirmationMessage, stepMessage, whatsappLink, whatsappNumber } from './whatsapp.ts';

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

test('each step has its own message; closed orders have none', () => {
  const at = (status: string, extra = {}) =>
    stepMessage({ ...order, status, ...extra } as SellerOrder, 'fr') ?? '';
  assert.match(at('ACCEPTED'), /acceptée et en préparation.*13\u202f?\s?500 DA/su);
  const id = '9b7c43e6-0000-4000-8000-000000000000';
  const shipped = at('SHIPPED', {
    id,
    shipment: { method: 'SELLER_ARRANGED', carrier: 'Yalidine', trackingReference: 'YAL123' },
  });
  assert.ok(shipped.includes('votre commande est expédiée 🚚'));
  assert.ok(shipped.includes('📦 Transporteur : Yalidine\n🔎 Numéro de suivi : *YAL123*'));
  assert.ok(shipped.includes('🏠 Livraison à : Bab Ezzouar, Alger'));
  // The order's own reference is not a tracking number (owner, 2026-12-24).
  const own = { method: 'SELLER_ARRANGED', carrier: 'Shop', trackingReference: '9B7C43E6' };
  assert.ok(!at('SHIPPED', { id, shipment: own }).includes('suivi'));
  // The carrier's own page under the number; none for an unknown carrier.
  assert.ok(shipped.includes('*YAL123*\nhttps://yalidine.com/suivre-un-colis/\n'));
  const other = { method: 'SELLER_ARRANGED', carrier: 'Karim taxi', trackingReference: 'K-12' };
  assert.ok(at('SHIPPED', { id, shipment: other }).includes('*K-12*\n🏠'));
  // Collected at an office: the office's name, address and Google Maps link.
  const desk = stepMessage(
    {
      ...order,
      status: 'SHIPPED',
      shipment: null,
      snapshot: {
        ...order.snapshot,
        deliveryRate: { ...order.snapshot.deliveryRate, mode: 'STOP_DESK' },
      },
      pickupOffice: {
        name: 'Yalidine Bab Ezzouar',
        address: 'Cité 5 Juillet',
        mapsUrl: 'https://maps.app.goo.gl/abc',
      },
    } as SellerOrder,
    'ar',
  );
  assert.ok(desk?.includes('🏢 *الاستلام من المكتب:* Yalidine Bab Ezzouar'));
  assert.ok(desk?.includes('📍 العنوان: Cité 5 Juillet'));
  assert.ok(desk?.includes('https://maps.app.goo.gl/abc'));
  assert.match(at('DELIVERY_REPORTED'), /confirmer la réception/);
  assert.match(at('DELIVERY_FAILED'), /Quand êtes-vous disponible/);
  assert.match(
    stepMessage({ ...order, status: 'SHIPPED' } as SellerOrder, 'ar') ?? '',
    /تم إرسال طلبك/,
  );
  for (const closed of ['REJECTED', 'CANCELLED', 'EXPIRED'])
    assert.equal(whatsappLink({ ...order, status: closed } as SellerOrder, 'fr'), null, closed);
});

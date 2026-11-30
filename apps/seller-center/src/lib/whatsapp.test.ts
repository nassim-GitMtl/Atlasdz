import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SellerOrder } from '@atlas/contracts';
import { confirmationMessage, whatsappLink, whatsappNumber } from './whatsapp.ts';

test('Algerian mobile numbers become WhatsApp numbers; others are refused', () => {
  assert.equal(whatsappNumber('0555 12 34 56'), '213555123456');
  assert.equal(whatsappNumber('+213 661 23 45 67'), '213661234567');
  assert.equal(whatsappNumber('00213770123456'), '213770123456');
  for (const bad of ['021 23 45 67', '12345', '+33612345678', ''])
    assert.equal(whatsappNumber(bad), null, bad);
});

const order = {
  snapshot: {
    sellerName: 'Boutique Amina',
    totalMinor: 1350000,
    items: [
      { title: { fr: 'Friteuse 5 L', ar: 'مقلاة 5 ل' }, variantLabel: 'Noir', quantity: 1 },
      { title: { fr: 'Bol', ar: 'وعاء' }, variantLabel: null, quantity: 2 },
    ],
    deliveryRate: { destination: { name: { fr: 'Bab Ezzouar', ar: 'باب الزوار' } } },
  },
  deliveryContact: { recipientName: 'Karim', phone: '0555123456' },
} as unknown as SellerOrder;

test('the message states items, amount on delivery and destination, in French or Arabic', () => {
  const fr = confirmationMessage(order, 'fr');
  assert.match(fr, /Bonjour Karim, c’est Boutique Amina/);
  assert.match(fr, /Friteuse 5 L \(Noir\) × 1, Bol × 2/);
  assert.match(fr, /13\s500 DA, livraison à Bab Ezzouar/);
  const ar = confirmationMessage(order, 'ar');
  assert.match(ar, /مقلاة 5 ل/);
  assert.match(ar, /التوصيل إلى باب الزوار/);
});

test('the link opens WhatsApp on the buyer with the message, or is absent without a phone', () => {
  const link = whatsappLink(order, 'fr') ?? '';
  assert.ok(link.startsWith('https://wa.me/213555123456?text='));
  assert.equal(decodeURIComponent(link.split('?text=')[1] ?? ''), confirmationMessage(order, 'fr'));
  assert.equal(whatsappLink({ ...order, deliveryContact: null } as SellerOrder, 'fr'), null);
});

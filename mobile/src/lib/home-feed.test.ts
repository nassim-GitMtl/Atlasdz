import assert from 'node:assert/strict';
import { test } from 'node:test';
import { favouriteCategory, homeSlides, quickOffer } from './home-feed';
import type { CatalogProduct } from './types';
import { cartReminderDue, claimPopup, newLaunch, priceAlertDue } from './visit-popup';

const offer = (over: object = {}) => ({
  id: 'o1',
  seller: { id: 's1', name: 'Demo', slug: 'demo' },
  priceMinor: 100_000,
  availableQuantity: 3,
  sellsUnit: true,
  ...over,
});
const product = (id: string, offers: object[] = [offer()], over: object = {}) =>
  ({
    id,
    slug: id,
    title: { fr: id, ar: id },
    imageUrl: `/${id}.webp`,
    category: { slug: 'beaute', title: { fr: 'Beauté', ar: 'الجمال' } },
    offers,
    ...over,
  }) as unknown as CatalogProduct;
const group = (slug: string) => ({
  category: { slug, title: { fr: slug, ar: slug }, productCount: 9 },
  products: [product(`${slug}-1`)],
});

test('one promotion: the banner is filled with small prices and categories', () => {
  const slides = homeSlides(
    [product('d1')],
    [product('c1', [offer({ priceMinor: 25_000 })])],
    [group('beaute'), group('mode'), group('maison')],
  );
  assert.deepEqual(
    slides.map((s) => s.kind),
    ['deal', 'small', 'category', 'category'],
  );
  assert.equal(slides[1]?.kind === 'small' && slides[1].fromMinor, 25_000);
});

test('many promotions: they take the places, six at most', () => {
  const deals = Array.from({ length: 9 }, (_, i) => product(`d${i}`));
  const slides = homeSlides(deals, [product('c1')], [group('mode')]);
  assert.equal(slides.length, 6);
  assert.ok(slides.every((s) => s.kind === 'deal'));
});

test('nothing to show: no banner', () => {
  assert.deepEqual(homeSlides([], [], []), []);
});

test('« + » adds the cheapest offer in stock', () => {
  const p = product('p', [
    offer(),
    offer({ id: 'o2', priceMinor: 90_000 }),
    offer({ id: 'o3', priceMinor: 50_000, availableQuantity: 0 }),
  ]);
  assert.equal(quickOffer(p), 'o2');
  assert.equal(
    quickOffer(product('p', [offer({ seller: { id: 'x' } })]), (id) => id === 'x'),
    null,
  );
});

test('« + » never guesses a size, a pack or a pre-order', () => {
  assert.equal(quickOffer(product('p', [offer({ variantLabel: 'M' })])), null);
  assert.equal(quickOffer(product('p', [offer()], { variants: [{ id: 'v', label: 'M' }] })), null);
  assert.equal(quickOffer(product('p', [offer({ packs: [{ size: 3, priceMinor: 1 }] })])), null);
  assert.equal(quickOffer(product('p', [offer({ preorder: { minDays: 1, maxDays: 2 } })])), null);
  assert.equal(quickOffer(product('p', [offer({ availableQuantity: 0 })])), null);
});

test('« Pour vous » follows the category viewed most, the latest on a tie', () => {
  const of = (slug: string) => product(slug, [offer()], { category: { slug, title: {} } });
  assert.equal(favouriteCategory([of('mode'), of('tech'), of('tech')])?.slug, 'tech');
  assert.equal(favouriteCategory([of('mode'), of('tech')])?.slug, 'mode');
  assert.equal(favouriteCategory([]), null);
});

test('one popup per launch', () => {
  newLaunch();
  assert.equal(claimPopup(), true);
  assert.equal(claimPopup(), false);
  newLaunch();
  assert.equal(claimPopup(), true);
});

test('the cart reminder: back after 6 hours, once a day, never on a first visit', () => {
  const h = 3_600_000;
  const now = 1_000 * h;
  const due = (over: object) =>
    cartReminderDue({ now, count: 2, lastVisit: now - 7 * h, lastShown: 0, ...over });
  assert.equal(due({}), true);
  assert.equal(due({ count: 0 }), false);
  assert.equal(due({ lastVisit: now - 5 * h }), false);
  assert.equal(due({ lastVisit: 0 }), false);
  assert.equal(due({ lastShown: now - 23 * h }), false);
  assert.equal(priceAlertDue(now, now - 29 * 24 * h), false);
  assert.equal(priceAlertDue(now, 0), true);
});

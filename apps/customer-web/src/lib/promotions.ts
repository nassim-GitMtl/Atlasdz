/**
 * Promotions on the home page and product page (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY).
 * Only real data: the cut is from the shop's own regular price, the countdown from the
 * promotion's real end; nothing about stock or sales.
 */
import type { Locale } from './i18n';

interface PromoOffer {
  readonly priceMinor: number;
  readonly regularPriceMinor?: number | null | undefined;
  readonly promotionEndsAt?: string | null | undefined;
  readonly autoDiscount?:
    | {
        readonly percentOff: number;
        readonly minSubtotalMinor: number;
        readonly endsAt: string | null;
      }
    | null
    | undefined;
  readonly seller: { readonly id: string; readonly name: string; readonly slug: string };
}

interface PromoProduct {
  readonly slug: string;
  readonly offers: readonly PromoOffer[];
}

/** The cut, rounded, from the shop's regular price; null when the offer is not on promotion. */
export function promoPercent(offer: Pick<PromoOffer, 'priceMinor' | 'regularPriceMinor'>) {
  const regular = offer.regularPriceMinor;
  if (!regular || regular <= offer.priceMinor) return null;
  return Math.round((1 - offer.priceMinor / regular) * 100);
}

const UNITS = {
  fr: { d: 'j', h: 'h', m: 'min' },
  ar: { d: 'ي', h: 'س', m: 'د' },
  en: { d: 'd', h: 'h', m: 'min' },
} as const;

/** « 5 h 12 min », « 1 j 3 h », « 30 min » until endsAt; null once ended or without an end. */
export function endsInLabel(
  endsAt: string | null | undefined,
  locale: Locale,
  now: number = Date.now(),
): string | null {
  if (!endsAt) return null;
  const minutes = Math.floor((Date.parse(endsAt) - now) / 60_000);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  const u = UNITS[locale];
  const days = Math.floor(minutes / 1440);
  const hrs = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hrs > 0 ? `${days} ${u.d} ${hrs} ${u.h}` : `${days} ${u.d}`;
  if (hrs > 0) return mins > 0 ? `${hrs} ${u.h} ${mins} ${u.m}` : `${hrs} ${u.h}`;
  return `${mins} ${u.m}`;
}

/** The offer of a product whose promotion is running (the biggest cut when several). */
export function promoOffer<O extends PromoOffer>(
  offers: readonly O[],
  now: number = Date.now(),
): O | null {
  let best: O | null = null;
  for (const offer of offers) {
    const cut = promoPercent(offer);
    if (cut === null) continue;
    if (offer.promotionEndsAt && Date.parse(offer.promotionEndsAt) <= now) continue;
    if (best === null || cut > (promoPercent(best) ?? 0)) best = offer;
  }
  return best;
}

/**
 * The three tabs: promotions ending soonest first, all reduced prices biggest cut first, and
 * one entry per shop with an automatic discount (with one of its products to link to).
 */
export function splitPromotions<P extends PromoProduct>(
  products: readonly P[],
  now: number = Date.now(),
) {
  const seen = new Set<string>();
  const unique = products.filter((p) => !seen.has(p.slug) && seen.add(p.slug));
  const running = unique
    .map((product) => ({ product, offer: promoOffer(product.offers, now) }))
    .filter((row): row is { product: P; offer: P['offers'][number] } => row.offer !== null);
  const end = (row: (typeof running)[number]) =>
    row.offer.promotionEndsAt ? Date.parse(row.offer.promotionEndsAt) : Infinity;
  const ending = running
    .filter((row) => row.offer.promotionEndsAt)
    .sort((a, b) => end(a) - end(b))
    .map((row) => row.product);
  const reduced = [...running]
    .sort((a, b) => (promoPercent(b.offer) ?? 0) - (promoPercent(a.offer) ?? 0) || end(a) - end(b))
    .map((row) => row.product);
  const shopSeen = new Set<string>();
  const shops: {
    shop: P['offers'][number]['seller'];
    discount: NonNullable<PromoOffer['autoDiscount']>;
    product: P;
  }[] = [];
  for (const product of unique)
    for (const offer of product.offers)
      if (offer.autoDiscount && !shopSeen.has(offer.seller.id)) {
        shopSeen.add(offer.seller.id);
        shops.push({ shop: offer.seller, discount: offer.autoDiscount, product });
      }
  return { ending, reduced, shops };
}

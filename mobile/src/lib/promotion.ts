import type { OfferPromotion } from './types';
import { parseDinars } from './collections';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A seller's promotion from the form: whole days in Algiers time (UTC+1), at most 90 days,
 * strictly below the regular price. Null when the box is off; 'invalid' when incomplete.
 */
export function parsePromotion(
  enabled: boolean,
  price: string,
  start: string,
  end: string,
  regularMinor: number | null,
): OfferPromotion | null | 'invalid' {
  if (!enabled) return null;
  const priceMinor = parseDinars(price);
  if (priceMinor === null || priceMinor <= 0 || regularMinor === null || priceMinor >= regularMinor)
    return 'invalid';
  if (!DAY.test(start.trim()) || !DAY.test(end.trim())) return 'invalid';
  const startsAt = `${start.trim()}T00:00:00+01:00`;
  const endsAt = `${end.trim()}T23:59:59+01:00`;
  const span = Date.parse(endsAt) - Date.parse(startsAt);
  if (!Number.isFinite(span) || span <= 0 || span > 90 * 86_400_000) return 'invalid';
  return { priceMinor, startsAt, endsAt };
}

/** yyyy-mm-dd of an instant in Algiers time, to prefill the form. */
export const algiersDay = (iso: string) =>
  new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);

/** The seller's own price minus a whole percent, rounded to the dinar (promotion shortcuts). */
export const percentPrice = (regularMinor: number | null, percent: number) =>
  regularMinor === null ? null : Math.round((regularMinor * (100 - percent)) / 100 / 100) * 100;

/** First and last day (yyyy-mm-dd, Algiers) of a promotion starting today and lasting `days`. */
export function promoWindow(now: Date, days: number) {
  const start = algiersDay(now.toISOString());
  const end = new Date(Date.parse(`${start}T00:00:00Z`) + (days - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { start, end };
}

/** Whole-percent discount shown next to the real regular price. */
export const discountPercent = (priceMinor: number, regularMinor: number) =>
  Math.round((1 - priceMinor / regularMinor) * 100);

const UNITS = {
  fr: { d: 'j', h: 'h', m: 'min' },
  ar: { d: 'ي', h: 'س', m: 'د' },
  en: { d: 'd', h: 'h', m: 'min' },
} as const;

/** « 5 h 12 min », « 1 j 3 h » until the promotion's real end; null once ended (owner, 2026-12-23). */
export function endsInLabel(
  endsAt: string | null | undefined,
  locale: 'fr' | 'ar' | 'en',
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

interface PromoOffer {
  readonly priceMinor: number;
  readonly regularPriceMinor?: number | null | undefined;
  readonly promotionEndsAt?: string | null | undefined;
}

/** Products with a running price promotion, the soonest end first (the home « Promotions »). */
export function byEndingSoon<P extends { readonly offers: readonly PromoOffer[] }>(
  products: readonly P[],
  now: number = Date.now(),
): P[] {
  const end = (product: P) =>
    Math.min(
      ...product.offers
        .filter(
          (o) =>
            o.regularPriceMinor &&
            o.regularPriceMinor > o.priceMinor &&
            o.promotionEndsAt &&
            Date.parse(o.promotionEndsAt) > now,
        )
        .map((o) => Date.parse(o.promotionEndsAt as string)),
    );
  return products
    .map((product) => ({ product, at: end(product) }))
    .filter((row) => Number.isFinite(row.at))
    .sort((a, b) => a.at - b.at)
    .map((row) => row.product);
}

/**
 * The offer page's « Promotion » card (owner-approved canvas HRvYYzU9CywwtLmrhpSwxh): the
 * price the cut is measured from, the 5 % ceiling, the promotion's phase and its whole days in
 * Algiers time (start 00:00, end 23:59, as the form sends them).
 */
import { promotionMaxPrice } from '@atlas/contracts';
import { PROMO_PERCENTS, promoPrice } from './promo-plan.ts';

/** Algiers is UTC+1 all year (no summer time). */
const ALGIERS_OFFSET_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** A promotion lasts at most 90 days: first day 00:00 to last day 23:59 is 89 days apart. */
const MAX_DAYS_APART = 89;

/** The lower of the typed price and the offer's reference (a raise in the last 30 days). */
export function referencePrice(
  typedMinor: number | undefined,
  offer:
    | { readonly priceMinor: number; readonly promotionReferenceMinor?: number | undefined }
    | undefined,
): number | undefined {
  const saved = offer ? (offer.promotionReferenceMinor ?? offer.priceMinor) : undefined;
  if (typedMinor === undefined) return saved;
  return saved === undefined ? typedMinor : Math.min(typedMinor, saved);
}

export interface PromoFigures {
  readonly referenceMinor: number;
  readonly promoMinor: number;
  /** The highest promotion price allowed: at least 5 % below the reference. */
  readonly maxMinor: number;
  readonly cutMinor: number;
  readonly percent: number;
  readonly ok: boolean;
}

export function promoFigures(referenceMinor: number, promoMinor: number): PromoFigures {
  const maxMinor = promotionMaxPrice(referenceMinor);
  const cutMinor = referenceMinor - promoMinor;
  return {
    referenceMinor,
    promoMinor,
    maxMinor,
    cutMinor,
    percent: Math.round((cutMinor * 100) / referenceMinor),
    ok: promoMinor >= 100 && promoMinor <= maxMinor,
  };
}

type Window = { readonly startsAt: string; readonly endsAt: string };

export type PromoPhase = 'none' | 'scheduled' | 'running' | 'ended';

export function promoPhase(promotion: Window | null | undefined, now: number): PromoPhase {
  if (!promotion) return 'none';
  if (now < Date.parse(promotion.startsAt)) return 'scheduled';
  return now < Date.parse(promotion.endsAt) ? 'running' : 'ended';
}

/** Whole days, hours and minutes until an instant; zero once it has passed. */
export function timeUntil(iso: string, now: number) {
  const left = Math.max(0, Date.parse(iso) - now);
  const minutes = Math.floor(left / 60_000);
  return {
    days: Math.floor(minutes / 1440),
    hours: Math.floor((minutes % 1440) / 60),
    minutes: minutes % 60,
  };
}

/** yyyy-mm-dd of an instant in Algiers. */
export function algiersDay(at: string | number): string {
  const ms = typeof at === 'number' ? at : Date.parse(at);
  return new Date(ms + ALGIERS_OFFSET_MS).toISOString().slice(0, 10);
}

/** yyyy-mm-dd plus whole days. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const daysApart = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** A duration chip: from today in Algiers to `days` days later at 23:59. */
export function chipDays(days: number, now: number) {
  const start = algiersDay(now);
  return { start, end: addDays(start, days) };
}

/** « Prolonger d'une semaine »: the new last day, capped at 90 days; null when already there. */
export function extendEnd(promotion: Window, now: number): string | null {
  const start = algiersDay(promotion.startsAt);
  const end = algiersDay(Math.max(Date.parse(promotion.endsAt), now));
  const limit = addDays(start, MAX_DAYS_APART);
  const wanted = addDays(end, 7);
  if (end >= limit) return null;
  return wanted < limit ? wanted : limit;
}

/** Why chosen dates would be refused, before sending them. */
export function datesProblem(
  start: string,
  end: string,
  today: string,
): 'missing' | 'order' | 'past' | 'long' | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(start) || !day.test(end)) return 'missing';
  if (end < start) return 'order';
  if (end < today) return 'past';
  return daysApart(start, end) > MAX_DAYS_APART ? 'long' : null;
}

/** A saved promotion back in the card: its chip when one gives that price, else its price. */
export function draftFromPromotion(
  promotion: Window & { readonly priceMinor: number },
  referenceMinor: number,
) {
  const percent =
    PROMO_PERCENTS.find((value) => promoPrice(referenceMinor, value) === promotion.priceMinor) ??
    null;
  return {
    percent,
    customMinor: percent === null ? promotion.priceMinor : null,
    start: algiersDay(promotion.startsAt),
    end: algiersDay(promotion.endsAt),
  };
}

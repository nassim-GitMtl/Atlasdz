/**
 * « Mettre en promo » (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v): a cut and a duration
 * picked in one tap each, turned into the offer's promotion price and window.
 */
export const PROMO_PERCENTS = [10, 15, 20, 30, 50] as const;
export const PROMO_DAYS = [3, 7, 14, 30] as const;

/** The price after the cut, rounded down to the whole dinar, never below 1 DA. */
export function promoPrice(priceMinor: number, percent: number): number {
  const cut = Math.floor((priceMinor * (100 - percent)) / 100 / 100) * 100;
  return Math.max(100, cut);
}

/** Algiers is UTC+1 all year (no summer time). */
const ALGIERS_OFFSET_MS = 3_600_000;

/** From now until 23:59 in Algiers, `days` days after today there. */
export function promoWindow(days: number, now: number = Date.now()) {
  const local = new Date(now + ALGIERS_OFFSET_MS);
  const end = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + days,
    23,
    59,
  );
  return {
    startsAt: new Date(now).toISOString(),
    endsAt: new Date(end - ALGIERS_OFFSET_MS).toISOString(),
  };
}

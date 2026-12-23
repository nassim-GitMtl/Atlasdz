/**
 * Promotions in the cart and on the « Promotions » screen (canvas AUSBq5b2AN5nG175oMzi8v),
 * the same rules as the website's apps/customer-web/src/lib/promotions.ts. Only real data: the
 * cut is from the shop's own regular price, the end is the promotion's real end.
 */

interface PromoOffer {
  readonly priceMinor: number;
  readonly regularPriceMinor?: number | null | undefined;
  readonly promotionEndsAt?: string | null | undefined;
}

/** The cut, rounded, from the shop's regular price; null when the offer is not on promotion. */
export function promoPercent(offer: Pick<PromoOffer, 'priceMinor' | 'regularPriceMinor'>) {
  const regular = offer.regularPriceMinor;
  if (!regular || regular <= offer.priceMinor) return null;
  return Math.round((1 - offer.priceMinor / regular) * 100);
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

export type PromoSort = 'ending' | 'percent' | 'saving' | 'price';

/** Running promotions only, at least minPercent off, optionally ending within endsWithinHours. */
export function listPromotions<
  P extends { readonly slug: string; readonly offers: readonly PromoOffer[] },
>(
  products: readonly P[],
  options: {
    readonly sort: PromoSort;
    readonly minPercent?: number;
    readonly endsWithinHours?: number;
  },
  now: number = Date.now(),
): P[] {
  const seen = new Set<string>();
  const rows = products
    .filter((p) => !seen.has(p.slug) && seen.add(p.slug))
    .map((product) => ({ product, offer: promoOffer(product.offers, now) }))
    .filter((row): row is { product: P; offer: P['offers'][number] } => row.offer !== null)
    .map((row) => ({
      ...row,
      cut: promoPercent(row.offer) ?? 0,
      saving: (row.offer.regularPriceMinor ?? row.offer.priceMinor) - row.offer.priceMinor,
      end: row.offer.promotionEndsAt ? Date.parse(row.offer.promotionEndsAt) : Infinity,
    }))
    .filter((row) => row.cut >= (options.minPercent ?? 0))
    .filter(
      (row) =>
        options.endsWithinHours === undefined ||
        row.end <= now + options.endsWithinHours * 3_600_000,
    );
  const by: Record<PromoSort, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
    ending: (a, b) => a.end - b.end,
    percent: (a, b) => b.cut - a.cut || a.end - b.end,
    saving: (a, b) => b.saving - a.saving || a.end - b.end,
    price: (a, b) => a.offer.priceMinor - b.offer.priceMinor,
  };
  return rows.sort(by[options.sort]).map((row) => row.product);
}

/** What the promotions save on the available single-piece lines (packs have their own price). */
export function cartSavings(
  lines: readonly {
    readonly quantity: number;
    readonly packSize: number;
    readonly itemPriceMinor: number | null;
    readonly state: string;
    readonly offer: {
      readonly priceMinor: number;
      readonly regularPriceMinor?: number | null | undefined;
    } | null;
  }[],
): number {
  let total = 0;
  for (const line of lines) {
    const regular = line.offer?.regularPriceMinor;
    if (line.state !== 'AVAILABLE' || line.packSize !== 1 || !regular) continue;
    if (line.itemPriceMinor === null || regular <= line.itemPriceMinor) continue;
    total += (regular - line.itemPriceMinor) * line.quantity;
  }
  return total;
}

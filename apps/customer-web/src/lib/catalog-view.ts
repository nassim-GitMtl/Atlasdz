import type { CatalogProduct } from '@atlas/contracts';

import type { Locale } from './i18n';
import { offerAvailable, startingChoice } from './packs.ts';

export type ProductSort = 'recommended' | 'price-asc' | 'price-desc' | 'fastest' | 'newest';
type CatalogOffer = CatalogProduct['offers'][number];

export function offerTotal(offer: CatalogOffer): number {
  // Destination-specific shipping is unknown until checkout; never sort by legacy offer fees.
  return startingChoice(offer).priceMinor;
}

export function compareOffers(left: CatalogOffer, right: CatalogOffer): number {
  const availability = Number(offerAvailable(right)) - Number(offerAvailable(left));
  if (availability !== 0) return availability;
  return offerTotal(left) - offerTotal(right) || left.handlingDays - right.handlingDays;
}

export function bestOffer(product: CatalogProduct): CatalogOffer {
  const [offer] = [...product.offers].sort(compareOffers);
  if (!offer) throw new Error('Catalog contract requires at least one offer');
  return offer;
}

export function sortProducts(
  products: readonly CatalogProduct[],
  sort: ProductSort,
): CatalogProduct[] {
  const sorted = [...products];
  if (sort === 'price-asc') {
    return sorted.sort((left, right) => offerTotal(bestOffer(left)) - offerTotal(bestOffer(right)));
  }
  if (sort === 'price-desc') {
    return sorted.sort((left, right) => offerTotal(bestOffer(right)) - offerTotal(bestOffer(left)));
  }
  if (sort === 'fastest') {
    return sorted.sort(
      (left, right) => bestOffer(left).handlingDays - bestOffer(right).handlingDays,
    );
  }
  return sorted;
}

export function parseSort(value: string | undefined): ProductSort {
  if (value === 'price-asc' || value === 'price-desc' || value === 'fastest' || value === 'newest')
    return value;
  return 'recommended';
}

export function formatMoney(amountMinor: number, locale: Locale): string {
  return (
    new Intl.NumberFormat(locale === 'ar' ? 'ar-DZ' : 'fr-DZ', {
      style: 'currency',
      currency: 'DZD',
      // Whole dinars, or both centime digits (4 500,50 DA, not 4 500,5 DA), as in the app.
      minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
      .format(amountMinor / 100)
      // The narrow space Intl uses between thousands is nearly invisible in Manrope.
      .replace(/\u202f/g, '\u00a0')
  );
}

/** The shop's real departments shown with the closest picture. */
const CATEGORY_PICTURE: Record<string, string> = {
  'beaute-soins': 'beauty',
  electronique: 'phones',
  'maison-cuisine': 'kitchen',
  'mode-vetements': 'fashion',
  'enfants-jouets': 'baby',
  artisanat: 'home',
  'sport-loisirs': 'auto',
};
export function categoryImage(slug: string): string {
  const supported = new Set(['phones', 'kitchen', 'beauty', 'fashion', 'home', 'auto', 'baby']);
  const picture = CATEGORY_PICTURE[slug] ?? slug;
  return supported.has(picture)
    ? `/assets/category-${picture}.png`
    : '/assets/hero-mobile-bazaar.png';
}

/** A whole-dinar price bound from the URL (`min`/`max`), or undefined when absent or invalid. */
/** A commune id from the URL (the API checks it exists). */
export function parseCommune(value: string | undefined): string | undefined {
  const id = value?.trim().toLowerCase();
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
    ? id
    : undefined;
}

/** Both price bounds; a minimum above the maximum is swapped (and reported) rather than giving 0 results. */
export function parsePriceRange(
  min: string | undefined,
  max: string | undefined,
): { minPrice?: number; maxPrice?: number; swapped: boolean } {
  const low = parsePriceBound(min);
  const high = parsePriceBound(max);
  if (low !== undefined && high !== undefined && low > high) {
    return { minPrice: high, maxPrice: low, swapped: true };
  }
  return {
    ...(low !== undefined ? { minPrice: low } : {}),
    ...(high !== undefined ? { maxPrice: high } : {}),
    swapped: false,
  };
}

export function parsePriceBound(value: string | undefined): number | undefined {
  if (value === undefined || !/^\d{1,8}$/.test(value.trim())) return undefined;
  const dinars = Number(value.trim());
  // The API accepts prices up to 2 000 000 000 centimes (20 000 000 DA).
  return dinars <= 20_000_000 ? dinars : undefined;
}

/** Shop filters in the address (owner, 2026-12-20): brand=a,b fast free pickup promo ready verified stars=4. */
export interface Refine {
  readonly brands: readonly string[];
  readonly fast: boolean;
  readonly free: boolean;
  readonly pickup: boolean;
  readonly promo: boolean;
  readonly ready: boolean;
  /** « ✈️ Import sur commande »: only pre-order imports (owner, 2026-12-21). */
  readonly imported: boolean;
  readonly verified: boolean;
  readonly stars: boolean;
}
/** Days a « Expédié en 3 jours max » offer is prepared in (not a delivery promise). */
export const FAST_HANDLING_DAYS = 3;

export function parseRefine(read: (key: string) => string | undefined): Refine {
  const on = (key: string) => read(key) === '1';
  const brands = (read('brand') ?? '')
    .split(',')
    .map((brand) => brand.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 20);
  return {
    brands: [...new Set(brands)],
    fast: on('fast'),
    free: on('free'),
    pickup: on('pickup'),
    promo: on('promo'),
    ready: on('ready'),
    imported: on('import'),
    verified: on('verified'),
    stars: read('stars') === '4',
  };
}

/** The address parameters of these filters (only the ones switched on). */
export function refineParams(refine: Refine): Record<string, string> {
  return {
    ...(refine.brands.length ? { brand: refine.brands.join(',') } : {}),
    ...(refine.fast ? { fast: '1' } : {}),
    ...(refine.free ? { free: '1' } : {}),
    ...(refine.pickup ? { pickup: '1' } : {}),
    ...(refine.promo ? { promo: '1' } : {}),
    ...(refine.ready ? { ready: '1' } : {}),
    ...(refine.imported ? { import: '1' } : {}),
    ...(refine.verified ? { verified: '1' } : {}),
    ...(refine.stars ? { stars: '4' } : {}),
  };
}

/** The API's product filters for these choices. */
export function refineFilters(refine: Refine) {
  return {
    ...(refine.brands.length ? { brands: refine.brands } : {}),
    ...(refine.fast ? { maxHandlingDays: FAST_HANDLING_DAYS } : {}),
    ...(refine.free ? { freeShipping: true } : {}),
    ...(refine.pickup ? { stopDesk: true } : {}),
    ...(refine.promo ? { promo: true } : {}),
    ...(refine.ready ? { readyOnly: true } : {}),
    ...(refine.imported ? { importOnly: true } : {}),
    ...(refine.verified ? { verified: true } : {}),
    ...(refine.stars ? { minRating: 4 } : {}),
  };
}

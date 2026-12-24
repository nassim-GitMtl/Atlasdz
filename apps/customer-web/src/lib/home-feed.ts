import type { CatalogProduct } from '@atlas/contracts';
import { offerAvailable } from './packs.ts';

// The home's rules, the same as the app's (mobile/src/lib/home-feed.ts).

/** « Petits prix »: 2 000 DA at most, in centimes. */
export const SMALL_PRICE_MINOR = 200_000;
/** Paid ads at the top at most; the others go to the « Sponsorisé » row. */
const PAID = 3;

type Ad = { readonly promotionId: string; readonly product: CatalogProduct };

/** The top of the home: only the shops' paid « Accueil » ads, accepted by the team. */
export function homeSlides<T extends Ad>(
  ads: readonly T[],
): { readonly slides: readonly T[]; readonly rest: readonly T[] } {
  const shown = ads.filter(({ product }) => product.offers.some(offerAvailable));
  return { slides: shown.slice(0, PAID), rest: shown.slice(PAID) };
}

/**
 * The offer the « + » of a card adds: the cheapest one in stock, when there is nothing to choose.
 * Null for sizes, colours, packs or a pre-order: the product page asks first.
 */
export function quickOffer(product: CatalogProduct): CatalogProduct['offers'][number] | null {
  if (product.variants?.length) return null;
  if (product.offers.some((offer) => offer.variantLabel || offer.packs?.length || offer.preorder))
    return null;
  return (
    product.offers
      .filter((offer) => offer.sellsUnit !== false && offer.availableQuantity > 0)
      .sort((a, b) => a.priceMinor - b.priceMinor)[0] ?? null
  );
}

/** « Pour vous »: the category seen most among the products viewed lately (the latest wins). */
export function favouriteCategory(
  viewed: readonly CatalogProduct[],
): CatalogProduct['category'] | null {
  const seen = new Map<string, number>();
  for (const { category } of viewed) seen.set(category.slug, (seen.get(category.slug) ?? 0) + 1);
  const most = Math.max(0, ...seen.values());
  return viewed.find(({ category }) => seen.get(category.slug) === most)?.category ?? null;
}

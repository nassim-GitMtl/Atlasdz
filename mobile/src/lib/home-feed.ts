import { offerAvailable } from './packs';
import type { SponsoredItem } from './sponsored';
import type { CatalogProduct } from './types';

/** « Petits prix »: 2 000 DA at most, in centimes. */
export const SMALL_PRICE_MINOR = 200_000;
/** Paid ads at the top at most (rule approved with canvas AUSBq5b2AN5nG175oMzi8v). */
const PAID = 3;

/** The cheapest offer a buyer can order now, from a shop they did not block. */
export const bestOffer = (
  product: CatalogProduct,
  blocked: (sellerId: string) => boolean = () => false,
) =>
  product.offers
    .filter((offer) => offerAvailable(offer) && !blocked(offer.seller.id))
    .sort((a, b) => a.priceMinor - b.priceMinor)[0];

/**
 * The top of the home (owner, 2026-12-23: « the top should be accepted by admin, they need to pay
 * for it »): only the shops' « Accueil » ads, which start once the team accepts them. `rest`: the
 * ads past the third, for the « Sponsorisé » row below (the API picks their order at random).
 */
export function homeSlides(
  ads: readonly SponsoredItem[],
  blocked: (sellerId: string) => boolean = () => false,
): { readonly slides: readonly SponsoredItem[]; readonly rest: readonly SponsoredItem[] } {
  const shown = ads.filter(({ product }) => bestOffer(product, blocked));
  return { slides: shown.slice(0, PAID), rest: shown.slice(PAID) };
}

/**
 * The offer the « + » of a card adds: the cheapest one in stock, when there is nothing to
 * choose. Null for sizes, colours, packs or a pre-order: the product page asks first.
 */
export function quickOffer(
  product: CatalogProduct,
  blocked: (sellerId: string) => boolean = () => false,
): string | null {
  if (product.variants?.length) return null;
  const offers = product.offers.filter((offer) => !blocked(offer.seller.id));
  if (offers.some((offer) => offer.variantLabel || offer.packs?.length || offer.preorder))
    return null;
  const [best] = offers
    .filter((offer) => offer.sellsUnit !== false && offer.availableQuantity > 0)
    .sort((a, b) => a.priceMinor - b.priceMinor);
  return best?.id ?? null;
}

/** « Pour vous »: the category seen most among the products viewed lately (the latest wins a tie). */
export function favouriteCategory(
  viewed: readonly CatalogProduct[],
): CatalogProduct['category'] | null {
  const seen = new Map<string, number>();
  for (const { category } of viewed) seen.set(category.slug, (seen.get(category.slug) ?? 0) + 1);
  const most = Math.max(0, ...seen.values());
  return viewed.find(({ category }) => seen.get(category.slug) === most)?.category ?? null;
}

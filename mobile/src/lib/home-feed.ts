import { offerAvailable } from './packs';
import type { CatalogProduct, Localized } from './types';

/** « Petits prix »: 2 000 DA at most, in centimes. */
export const SMALL_PRICE_MINOR = 200_000;
/** Banners at most, so the last one is still seen. */
const SLIDES = 6;

type Category = {
  readonly slug: string;
  readonly title: Localized;
  readonly productCount: number;
};
export type HomeSlide =
  | { readonly kind: 'deal'; readonly key: string; readonly product: CatalogProduct }
  | {
      readonly kind: 'small';
      readonly key: string;
      readonly fromMinor: number;
      readonly imageUrl: string;
    }
  | {
      readonly kind: 'category';
      readonly key: string;
      readonly category: Category;
      readonly imageUrl: string;
    };

const lowest = (product: CatalogProduct) =>
  Math.min(...product.offers.filter(offerAvailable).map((offer) => offer.priceMinor));

/**
 * The home banners (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY): running promotions first,
 * the soonest end first; then small prices and the busiest categories, so the banner never
 * depends on how many promotions run. Every price and count comes from the catalogue.
 */
export function homeSlides(
  deals: readonly CatalogProduct[],
  small: readonly CatalogProduct[],
  categories: readonly {
    readonly category: Category;
    readonly products: readonly CatalogProduct[];
  }[],
): HomeSlide[] {
  const slides: HomeSlide[] = deals
    .slice(0, SLIDES)
    .map((product) => ({ kind: 'deal', key: `deal-${product.id}`, product }));
  const cheapest = small[0];
  if (cheapest && Number.isFinite(lowest(cheapest)))
    slides.push({
      kind: 'small',
      key: 'small',
      fromMinor: lowest(cheapest),
      imageUrl: cheapest.imageUrl,
    });
  for (const { category, products } of categories) {
    const first = products[0];
    if (first && slides.length < Math.max(4, deals.length + 1))
      slides.push({
        kind: 'category',
        key: `category-${category.slug}`,
        category,
        imageUrl: first.imageUrl,
      });
  }
  return slides.slice(0, SLIDES);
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

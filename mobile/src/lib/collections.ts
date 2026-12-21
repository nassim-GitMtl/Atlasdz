import type { CatalogProduct, DeliveryContact, Locale, Localized, SellerOrder } from './types';
import { offerAvailable, purchasableOffers, startingChoice } from './packs';

/** What the phone keeps about a product for favorites and recently viewed. */
export interface ProductSummary {
  readonly slug: string;
  readonly title: Localized;
  readonly imageUrl: string;
  readonly priceMinor: number;
  readonly packSize?: number;
}

export const summarize = (product: CatalogProduct): ProductSummary => {
  const choice = purchasableOffers(product.offers)
    .map(startingChoice)
    .sort((a, b) => a.priceMinor - b.priceMinor)[0];
  return {
    slug: product.slug,
    title: product.title,
    imageUrl: product.imageUrl,
    priceMinor: choice?.priceMinor ?? 0,
    ...(choice && choice.size > 1 ? { packSize: choice.size } : {}),
  };
};

/**
 * Saved products (favorites, recently viewed) as the catalogue lists them now: current price,
 * title and photo, in the saved order. Products no longer on sale are left out, so the phone
 * never shows a price that is no longer offered.
 */
export function currentSummaries(
  saved: readonly ProductSummary[],
  products: readonly CatalogProduct[],
): ProductSummary[] {
  const listed = new Map(
    products.filter((product) => product.offers.length > 0).map((p) => [p.slug, summarize(p)]),
  );
  return saved.flatMap((item) => listed.get(item.slug) ?? []);
}

/** Adds the product at the front, or removes it when already a favorite. */
export function toggleFavorite(list: readonly ProductSummary[], item: ProductSummary) {
  return list.some((entry) => entry.slug === item.slug)
    ? list.filter((entry) => entry.slug !== item.slug)
    : [item, ...list];
}

/** Most recent first, no duplicates, at most `max` items. */
export function rememberViewed(list: readonly ProductSummary[], item: ProductSummary, max = 12) {
  const first = list[0];
  // Already the latest and unchanged: keep the same list (no storage write, no re-render).
  if (first && first.slug === item.slug && first.priceMinor === item.priceMinor) return list;
  return [item, ...list.filter((entry) => entry.slug !== item.slug)].slice(0, max);
}

/** A delivery address with the commune it was used for (on the account when signed in). */
export interface SavedAddress {
  /** Set for an address kept on the account (owner, 2026-12-18). */
  readonly id?: string;
  readonly contact: DeliveryContact;
  readonly destinationId: string;
  readonly destinationLabel: string;
  readonly wilayaId: string;
  readonly deliveryMode?: 'HOME' | 'STOP_DESK';
}

/** The last commune and delivery way (owner, 2026-12-18), offered again at the cart and checkout. */
export interface DeliveryChoice {
  readonly destinationId: string;
  readonly wilayaId: string | null;
  readonly mode: 'HOME' | 'STOP_DESK';
}

export const addressKey = (address: SavedAddress) =>
  [
    address.contact.recipientName.trim().toLowerCase(),
    address.contact.phone,
    (address.contact.addressLine ?? '').trim().toLowerCase(),
    address.destinationId,
  ].join('|');

/** Newest first; the same address used again moves to the top. At most `max` addresses. */
export function saveAddress(list: readonly SavedAddress[], address: SavedAddress, max = 8) {
  const key = addressKey(address);
  return [address, ...list.filter((entry) => addressKey(entry) !== key)].slice(0, max);
}

export type SortMode = 'relevance' | 'priceAsc' | 'priceDesc';

const lowest = (product: CatalogProduct) =>
  Math.min(...purchasableOffers(product.offers).map((offer) => startingChoice(offer).priceMinor));

export function sortProducts(products: readonly CatalogProduct[], mode: SortMode) {
  if (mode === 'relevance') return [...products];
  const direction = mode === 'priceAsc' ? 1 : -1;
  return [...products].sort((a, b) => direction * (lowest(a) - lowest(b)));
}

/** The shop website's category pictures (apps/customer-web/src/lib/catalog-view.ts). */
export function categoryImage(slug: string): string {
  const pictured = new Set(['phones', 'kitchen', 'beauty', 'fashion', 'home', 'auto', 'baby']);
  return pictured.has(slug) ? `/assets/category-${slug}.png` : '/assets/hero-mobile-bazaar.png';
}

type Status = SellerOrder['status'];
export type SellerAction = 'ACCEPT' | 'PREPARE' | 'SHIP' | 'REPORT_DELIVERY' | 'CONFIRM_DELIVERY';

/** The seller's next step for an order (same order of steps as Seller Center). */
export function nextSellerAction(status: Status): SellerAction | null {
  if (status === 'AWAITING_SELLER') return 'ACCEPT';
  // Simple steps (owner, 2026-12-10): accepted orders ship in one tap (prepared on the way).
  if (status === 'ACCEPTED' || status === 'PREPARING') return 'SHIP';
  if (status === 'SHIPPED') return 'REPORT_DELIVERY';
  // The customer confirms, or the shop after checking (owner, 2026-12-11).
  if (status === 'DELIVERY_REPORTED') return 'CONFIRM_DELIVERY';
  return null;
}

export const canReject = (status: Status) => status === 'AWAITING_SELLER';
export const canReportFailure = (status: Status) => status === 'SHIPPED';

export type SellerOrderFilter = 'active' | 'shipping' | 'done';

export function sellerOrderFilter(status: Status): SellerOrderFilter {
  if (['AWAITING_SELLER', 'ACCEPTED', 'PREPARING'].includes(status)) return 'active';
  if (['SHIPPED', 'DELIVERY_REPORTED'].includes(status)) return 'shipping';
  return 'done';
}

/** Dashboard figures from the seller's orders. */
export function sellerSummary(orders: readonly SellerOrder[]) {
  const count = (status: Status) => orders.filter((order) => order.status === status).length;
  return {
    toAccept: count('AWAITING_SELLER'),
    toPrepare: count('ACCEPTED'),
    toShip: count('PREPARING'),
    inDelivery: count('SHIPPED') + count('DELIVERY_REPORTED'),
    deliveredMinor: orders
      .filter((order) => order.status === 'DELIVERED')
      .reduce((sum, order) => sum + order.snapshot.totalMinor, 0),
  };
}

/** Dinars typed by a seller (e.g. "4500" or "4 500,50") to the API's minor units. */
export function parseDinars(raw: string): number | null {
  const cleaned = raw.replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export const dinarsText = (minor: number) =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

/**
 * The option a product page starts on: the one asked for, else the first some seller has in
 * stock, else the first. Null for a product without options.
 */
export function defaultVariant(product: CatalogProduct, asked?: string | null): string | null {
  const variants = product.variants ?? [];
  if (variants.length === 0) return null;
  const inStock = (id: string) =>
    product.offers.some((offer) => offer.variantId === id && offerAvailable(offer));
  return (
    variants.find((variant) => variant.id === asked)?.id ??
    variants.find((variant) => inStock(variant.id))?.id ??
    variants[0]?.id ??
    null
  );
}

/** Offers for the chosen option (every offer for a product without options). */
export const offersFor = (product: CatalogProduct, variantId: string | null) =>
  variantId === null || !product.variants?.length
    ? product.offers
    : product.offers.filter((offer) => offer.variantId === variantId);

/** "T-shirt — M": a title with the option bought, if any. */
export const withVariant = (title: string, label?: string | null) =>
  label ? `${title} — ${label}` : title;

/** « … — Pack de 3 » for a pack bought (owner, 2026-12-21); unchanged for single pieces. */
export const withPack = (title: string, packSize: number | null | undefined, locale: Locale) =>
  packSize && packSize > 1
    ? `${title} — ${locale === 'ar' ? `حزمة من ${packSize}` : locale === 'en' ? `Pack of ${packSize}` : `Pack de ${packSize}`}`
    : title;

/** "S, M,  L" or one per line → ['S', 'M', 'L'] (empty entries dropped). */
export const splitOptions = (text: string) =>
  text
    .split(/[,\n]/)
    .map((label) => label.trim())
    .filter(Boolean);

/** Options the API accepts: 2 to 30 values of at most 40 characters, each once (any case). */
export function optionsValid(labels: readonly string[]): boolean {
  return (
    labels.length >= 2 &&
    labels.length <= 30 &&
    labels.every((label) => label.length <= 40) &&
    new Set(labels.map((label) => label.toLowerCase())).size === labels.length
  );
}

/** The simple steps every screen shows (owner, 2026-12-10); details stay underneath. */
export type SimpleStep = 'NEW' | 'ACCEPTED' | 'SHIPPED' | 'DELIVERED' | 'PROBLEM';
export const SIMPLE_STEPS = ['NEW', 'ACCEPTED', 'SHIPPED', 'DELIVERED'] as const;
export function simpleStep(status: Status): SimpleStep {
  if (status === 'AWAITING_SELLER') return 'NEW';
  if (status === 'ACCEPTED' || status === 'PREPARING') return 'ACCEPTED';
  if (status === 'SHIPPED') return 'SHIPPED';
  if (status === 'DELIVERY_REPORTED' || status === 'DELIVERED') return 'DELIVERED';
  return 'PROBLEM';
}

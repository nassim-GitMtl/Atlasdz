import {
  FeaturedShopsSchema,
  SponsoredClickSchema,
  SponsoredListSchema,
  DeliveryFeesSchema,
  ShopDesksSchema,
  DeliveryOptionsSchema,
  CourierDeskListSchema,
  CatalogProductListSchema,
  CatalogProductSchema,
  CatalogCategoryListSchema,
  CatalogSellerSchema,
  DeliveryDestinationSchema,
  ReviewPageSchema,
  type CatalogProduct,
  type CatalogSeller,
  type ReviewPage,
  ProductQuestionListSchema,
  type ProductQuestionList,
} from '@atlas/contracts';
import { z } from 'zod';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3000';
const REQUEST_TIMEOUT_MS = 5_000;
/**
 * Public catalogue answers are shared for a short time (CPU over quota, 2026-12-22): one API
 * call serves every visitor, and robots, of the same page for this long. Stock, prices and
 * delivery fees are checked again by the API at checkout.
 */
const CATALOG_SECONDS = 60;

export class CatalogNotFoundError extends Error {
  constructor(resource: string) {
    super(`${resource} was not found`);
    this.name = 'CatalogNotFoundError';
  }
}

export class CatalogServiceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CatalogServiceError';
  }
}

function apiBaseUrl(): URL {
  const configured = process.env.CATALOG_API_BASE_URL ?? DEFAULT_API_BASE_URL;
  let url: URL;
  try {
    url = new URL(configured);
  } catch (error) {
    throw new CatalogServiceError('CATALOG_API_BASE_URL is not a valid URL', { cause: error });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CatalogServiceError('CATALOG_API_BASE_URL must use HTTP or HTTPS');
  }
  return url;
}

async function requestJson<T>(
  path: string,
  schema: z.ZodType<T>,
  resource: string,
  revalidate = 0,
): Promise<T> {
  const url = new URL(path, apiBaseUrl());
  let response: Response;
  try {
    response = await fetch(url, {
      ...(revalidate ? { next: { revalidate } } : { cache: 'no-store' as const }),
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new CatalogServiceError('The catalog API could not be reached', { cause: error });
  }

  if (response.status === 404) throw new CatalogNotFoundError(resource);
  if (!response.ok) {
    throw new CatalogServiceError(`The catalog API returned HTTP ${response.status}`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new CatalogServiceError('The catalog API returned invalid JSON', { cause: error });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new CatalogServiceError('The catalog API response does not match the public contract', {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

export interface ProductFilters {
  readonly query?: string | undefined;
  readonly category?: string | undefined;
  readonly seller?: string | undefined;
}

export async function getProducts(filters: ProductFilters = {}): Promise<CatalogProduct[]> {
  const query = new URLSearchParams();
  if (filters.query) query.set('query', filters.query);
  if (filters.category) query.set('category', filters.category);
  if (filters.seller) query.set('seller', filters.seller);
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  const result = await requestJson(
    `/api/v1/catalog/products${suffix}`,
    CatalogProductListSchema,
    'product list',
    CATALOG_SECONDS,
  );
  return result.items;
}

export function getProduct(slug: string): Promise<CatalogProduct> {
  return requestJson(
    `/api/v1/catalog/products/${encodeURIComponent(slug)}`,
    CatalogProductSchema,
    'product',
    CATALOG_SECONDS,
  );
}

/** The shop receiving « Demander une importation » (owner, 2026-12-21); null: no button. */
export async function getImportShop(): Promise<{ slug: string; name: string } | null> {
  const result = await requestJson(
    '/api/v1/catalog/import-shop',
    z.object({ shop: z.object({ slug: z.string(), name: z.string() }).nullable() }),
    'import shop',
    5 * CATALOG_SECONDS,
  ).catch(() => ({ shop: null }));
  return result.shop;
}

export function getSeller(slug: string): Promise<CatalogSeller> {
  return requestJson(
    `/api/v1/catalog/sellers/${encodeURIComponent(slug)}`,
    CatalogSellerSchema,
    'seller',
    CATALOG_SECONDS,
  );
}

/** Published reviews of a product or of a seller's shop (newest first, with the averages). */
/** Public questions about a product, with the sellers' answers. */
export function getQuestions(slug: string): Promise<ProductQuestionList> {
  return requestJson(
    `/api/v1/catalog/products/${encodeURIComponent(slug)}/questions`,
    ProductQuestionListSchema,
    'questions',
  );
}

export function getReviews(kind: 'products' | 'sellers', slug: string): Promise<ReviewPage> {
  return requestJson(
    `/api/v1/catalog/${kind}/${encodeURIComponent(slug)}/reviews`,
    ReviewPageSchema,
    'reviews',
  );
}

/** Wilayas and communes for the checkout form (public: needed before any account exists). */
export async function getDestinations() {
  return (
    await requestJson(
      '/api/v1/delivery/destinations',
      z.object({ items: DeliveryDestinationSchema.array().max(2000) }),
      'destinations',
      3600,
    )
  ).items;
}

/** The communes each seller delivers to now (every open shop without sellers). */
export async function getCoverage(sellerIds?: readonly string[]) {
  const query = sellerIds ? `?sellerIds=${sellerIds.map(encodeURIComponent).join(',')}` : '';
  return (
    await requestJson(
      `/api/v1/delivery/coverage${query}`,
      z.object({
        items: z
          .object({ sellerId: z.uuid(), destinationIds: z.array(z.uuid()).max(2000) })
          .array()
          .max(500),
      }),
      'coverage',
    )
  ).items;
}

export interface ProductPage {
  readonly items: CatalogProduct[];
  /** Matches in the whole catalogue. */
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly similar?: boolean;
  /** Brands of every match (the brand filter left out), most common first. */
  readonly brands: readonly { readonly name: string; readonly count: number }[];
}

/** One page of results, sorted and filtered by the API across the whole catalogue. */
export async function getProductPage(
  filters: ProductFilters & {
    readonly sort?: string | undefined;
    readonly available?: boolean;
    /** Price range in minor units. */
    readonly minPrice?: number;
    readonly maxPrice?: number;
    /** Only these products (at most 60). */
    readonly slugs?: readonly string[];
    /** Only products a seller delivers to this commune. */
    readonly deliversTo?: string;
    /** Only flash sales (promotions ending within 48 hours), soonest end first. */
    readonly flash?: boolean;
    /** « Près de chez vous » with deliversTo: free shipping there, or a shop in that wilaya. */
    readonly near?: 'FREE_SHIPPING' | 'LOCAL_SHOPS';
    /** Shop filters (owner, 2026-12-20). */
    readonly brands?: readonly string[];
    readonly maxHandlingDays?: number;
    readonly freeShipping?: boolean;
    readonly stopDesk?: boolean;
    readonly promo?: boolean;
    readonly readyOnly?: boolean;
    /** Only pre-order imports (owner, 2026-12-21). */
    readonly importOnly?: boolean;
    readonly verified?: boolean;
    readonly minRating?: number;
    readonly page?: number;
    readonly limit?: number;
  } = {},
  placement?: 'homepage',
): Promise<ProductPage> {
  const query = new URLSearchParams();
  if (filters.query) query.set('query', filters.query);
  if (filters.category) query.set('category', filters.category);
  if (filters.seller) query.set('seller', filters.seller);
  if (filters.sort) query.set('sort', filters.sort);
  if (filters.available) query.set('available', 'true');
  if (filters.minPrice !== undefined) query.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice !== undefined) query.set('maxPrice', String(filters.maxPrice));
  if (filters.slugs?.length) query.set('slugs', filters.slugs.join(','));
  if (filters.deliversTo) query.set('deliversTo', filters.deliversTo);
  if (filters.flash) query.set('flash', 'true');
  if (filters.near && filters.deliversTo) query.set('near', filters.near);
  if (filters.brands?.length) query.set('brands', filters.brands.join(','));
  if (filters.maxHandlingDays) query.set('maxHandlingDays', String(filters.maxHandlingDays));
  if (filters.minRating) query.set('minRating', String(filters.minRating));
  for (const key of [
    'freeShipping',
    'stopDesk',
    'promo',
    'readyOnly',
    'importOnly',
    'verified',
  ] as const)
    if (filters[key]) query.set(key, 'true');
  if (filters.page && filters.page > 1) query.set('page', String(filters.page));
  query.set('limit', String(filters.limit ?? 24));
  const result = await requestJson(
    `/api/v1/catalog/products?${query.toString()}`,
    CatalogProductListSchema,
    'product list',
    placement === 'homepage' ? 30 : CATALOG_SECONDS,
  );
  return {
    items: result.items,
    total: result.total ?? result.items.length,
    page: result.page ?? 1,
    pageSize: result.pageSize ?? result.items.length,
    ...(result.similar ? { similar: true } : {}),
    brands: result.brands ?? [],
  };
}

/** Categories that have products on sale (the browsing filters). */
async function loadCategories(query?: string) {
  const params = query ? `?${new URLSearchParams({ query })}` : '';
  return (
    await requestJson(
      `/api/v1/catalog/categories${params}`,
      CatalogCategoryListSchema,
      'categories',
      CATALOG_SECONDS,
    )
  ).items;
}

// Share unfiltered navigation data across metadata, header and page renders on a warm worker.
// Return separate arrays because the category directory sorts its result in place.
let navigation: { expires: number; value: ReturnType<typeof loadCategories> } | undefined;
export async function getCategories(query?: string) {
  if (query) return loadCategories(query);
  if (!navigation || Date.now() >= navigation.expires) {
    const value = loadCategories();
    navigation = { expires: Date.now() + 10_000, value };
    void value.catch(() => {
      if (navigation?.value === value) navigation = undefined;
    });
  }
  return [...(await navigation.value)];
}

/** Each seller's delivery fee to one commune, or that it does not deliver there. */
export async function getDeliveryFees(destinationId: string, sellerIds: readonly string[]) {
  const params = new URLSearchParams({ destinationId, sellerIds: sellerIds.join(',') });
  return (
    await requestJson(
      `/api/v1/delivery/fees?${params.toString()}`,
      DeliveryFeesSchema,
      'delivery fees',
    )
  ).items;
}

/** The shop's Yalidine offices for one commune (livraison simple, 2026-12-22). */
export async function getShopDesks(sellerId: string, destinationId: string) {
  const params = new URLSearchParams({ sellerId, destinationId });
  return requestJson(`/api/v1/delivery/desks?${params.toString()}`, ShopDesksSchema, 'shop desks');
}

/** Atlas DZ's couriers that reach the commune, per shop (price includes the Atlas DZ fee). */
export async function getDeliveryOptions(destinationId: string, sellerIds: readonly string[]) {
  const params = new URLSearchParams({ destinationId, sellerIds: sellerIds.join(',') });
  return (
    await requestJson(
      `/api/v1/catalog/delivery/options?${params.toString()}`,
      DeliveryOptionsSchema,
      'delivery options',
    )
  ).sellers;
}

/** A courier's offices in the customer's wilaya, their commune first. */
export async function getCourierDesks(accountId: string, destinationId: string) {
  const params = new URLSearchParams({ accountId, destinationId });
  return (
    await requestJson(
      `/api/v1/catalog/delivery/desks?${params.toString()}`,
      CourierDeskListSchema,
      'courier offices',
    )
  ).items;
}

// Successful empty slots only. A non-empty response increments paid views in the API,
// so never replay or coalesce it. Keep search terms out of the process cache.
const emptySlots = new Map<string, number>();
async function sponsoredSlot(params: URLSearchParams) {
  const key = params.toString();
  const cacheable = !params.has('q') && key.length <= 256;
  if (cacheable && (emptySlots.get(key) ?? 0) > Date.now()) return { items: [] };
  const result = await requestJson(
    `/api/v1/catalog/sponsored?${key}`,
    SponsoredListSchema,
    'sponsored',
  );
  if (cacheable && result.items.length === 0) {
    if (emptySlots.size >= 256) emptySlots.clear();
    emptySlots.set(key, Date.now() + 30_000);
  }
  return result;
}

/**
 * Paid placements, shown first and always marked "Sponsorisé" (never an error for the page:
 * without them the page simply shows its usual results).
 */
export async function getSponsoredProducts(
  placement: 'SEARCH' | 'CATEGORY' | 'HOME' | 'PRODUCT' | 'CART',
  filter: {
    readonly query?: string | undefined;
    readonly category?: string | undefined;
    readonly except?: string | undefined;
  } = {},
): Promise<{ readonly promotionId: string; readonly product: CatalogProduct }[]> {
  const params = new URLSearchParams({ placement });
  if (filter.query) params.set('q', filter.query);
  if (filter.category) params.set('category', filter.category);
  if (filter.except) params.set('except', filter.except);
  const list = await sponsoredSlot(params).catch(() => ({ items: [] }));
  const found = await Promise.all(
    list.items.map((item) =>
      getProduct(item.productSlug)
        .then((product) => ({ promotionId: item.promotionId, product }))
        .catch(() => null),
    ),
  );
  return found.filter((item) => item !== null);
}

export async function getFeaturedShops() {
  return requestJson('/api/v1/catalog/featured-shops', FeaturedShopsSchema, 'featured shops')
    .then((list) => list.items)
    .catch(() => []);
}

export async function getCategoryBanner(category: string) {
  const list = await sponsoredSlot(new URLSearchParams({ placement: 'BANNER', category })).catch(
    () => ({ items: [] }),
  );
  return list.items.find((item) => item.headline && item.shopName) ?? null;
}

/** Counts a click on a sponsored product or shop (best effort). */
export async function countSponsoredClick(promotionId: string): Promise<string | null> {
  const response = await fetch(
    new URL(`/api/v1/catalog/sponsored/${encodeURIComponent(promotionId)}/click`, apiBaseUrl()),
    {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  ).catch(() => null);
  if (!response?.ok) return null;
  const body = SponsoredClickSchema.safeParse(await response.json().catch(() => null));
  return body.success ? body.data.clickId : null;
}

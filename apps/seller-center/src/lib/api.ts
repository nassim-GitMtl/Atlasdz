import {
  TeamTicketDetailSchema,
  TeamTicketListSchema,
  type CreateTeamTicketInput,
  type StaffCreateTeamTicketInput,
  SellerOrderOfficeSchema,
  ShippingOfficeSchema,
  type ShippingOfficeInput,
  CatalogProductSchema,
  OnboardingSchema,
  ShopProfileSchema,
  type SubmitShopProfileInput,
  BillAlertSchema,
  SellerReviewPageSchema,
  SellerReviewSchema,
  CatalogProductListSchema,
  CatalogCategorySchema,
  CatalogEntrySchema,
  ProductSubmissionSchema,
  ModerationSettingsSchema,
  SellerBillingSchema,
  PublicSellerPlansSchema,
  PromotionSchema,
  type SubmitProductInput,
  type ReviewProductInput,
  SellerOfferSchema,
  SellerOrderSchema,
  DeliveryDestinationSchema,
  SellerDeliveryRateSchema,
  SessionListSchema,
  NotificationPageSchema,
  NotificationReadAllResultSchema,
  type NotificationKind,
  NotificationReadResultSchema,
  type NotificationReadInput,
  type SetSellerDeliveryRateInput,
  type SetAllWilayaRatesInput,
  type CreateOfferInput,
  type UpdateOfferInput,
  SupportDetailSchema,
  MessageInboxSchema,
  SellerWaitingMessagesSchema,
  SupportListSchema,
  type SupportActionInput,
  type ProcessSellerOrderInput,
  type ChangeShipmentInput,
  AccountsSchema,
  OfferCostListSchema,
  type AddExpenseInput,
  type SaveCostsInput,
  ParcelReturnListSchema,
  ParcelReturnSchema,
  type LostReturnInput,
  type ReceiveReturnInput,
  type ReturnView,
  type SellerRejectionReason,
  SellerOrderNoteSchema,
  SellerCouponSchema,
  type CreateSellerCouponInput,
  type AddSellerOrderNoteInput,
  SellerQuestionListSchema,
  REPORT_REASONS,
  CourierAccountSchema,
  CourierProviderSchema,
  CourierParcelSchema,
  CourierStopDeskSchema,
  type ConnectCourierInput,
  type CourierProvider,
  FreeShippingSchema,
  type FreeShipping,
  SellerCarriersSchema,
  type CarrierChoice,
  type CreateShopOrderInput,
  type EditSellerOrderInput,
} from '@atlas/contracts';
import { z } from 'zod';
import { apiOrigin } from './security.ts';

export type ApiFailure = 'invalid' | 'unauthorized' | 'forbidden' | 'conflict' | 'unavailable';
export class SellerApiError extends Error {
  readonly code: ApiFailure;
  /** Why the first refused field was refused (e.g. VARIANT_REQUIRED), when the API says. */
  readonly reason: string | undefined;
  constructor(code: ApiFailure, reason?: string) {
    super(code);
    this.name = 'SellerApiError';
    this.code = code;
    this.reason = reason;
  }
}
const fieldReason = async (response: Response): Promise<string | undefined> => {
  const body = (await response.json().catch(() => null)) as {
    code?: unknown;
    details?: { fields?: { reason?: unknown }[] };
  } | null;
  const reason =
    body?.details?.fields?.[0]?.reason ??
    (body?.code === 'VALIDATION_FAILED' ? undefined : body?.code);
  return typeof reason === 'string' && /^[A-Z][A-Z0-9_]{2,119}$/.test(reason) ? reason : undefined;
};
/** Checkout (and delivery settings) switched off in this environment, e.g. a test copy. */
const disabledReason = async (response: Response): Promise<string | undefined> => {
  const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
  return body?.code === 'CHECKOUT_DISABLED' ? 'CHECKOUT_DISABLED' : undefined;
};
const OfferListSchema = z.object({ items: z.array(SellerOfferSchema).max(1000) }).strict();
const SessionSchema = z
  .object({ accessToken: z.string().min(1).max(8192), expiresAt: z.iso.datetime() })
  .strict();

export const getPublicSellerPlans = () =>
  request('/api/v1/catalog/seller-plans', PublicSellerPlansSchema);

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  token?: string,
  body?: unknown,
  method?: 'DELETE',
  /** Longer for courier price imports (the API reads the courier for a few seconds). */
  timeoutMs = 8000,
): Promise<T> {
  try {
    const response = await fetch(new URL(path, apiOrigin(process.env)), {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const codes: Record<number, ApiFailure> = {
        400: 'invalid',
        401: 'unauthorized',
        403: 'forbidden',
        409: 'conflict',
        422: 'invalid',
      };
      throw new SellerApiError(
        codes[response.status] ?? 'unavailable',
        // The API's own code for a refusal (e.g. ORDER_STOCK_INSUFFICIENT), when it says.
        response.status === 422 || response.status === 409
          ? await fieldReason(response)
          : response.status === 503
            ? await disabledReason(response)
            : undefined,
      );
    }
    const result = schema.safeParse(response.status === 204 ? undefined : await response.json());
    if (!result.success) throw new SellerApiError('unavailable');
    return result.data;
  } catch (error) {
    if (error instanceof SellerApiError) throw error;
    throw new SellerApiError('unavailable');
  }
}

export const listProducts = () => request('/api/v1/catalog/products', CatalogProductListSchema);
const ProductSubmissionsSchema = z
  .object({ items: ProductSubmissionSchema.array().max(100) })
  .strict();
// The shop's own products (proposed by it or already sold by it).
const OfferProductsSchema = z.object({ items: CatalogEntrySchema.array().max(1000) }).strict();
export const listOfferProducts = (token: string) =>
  request('/api/v1/seller/products/catalog', OfferProductsSchema, token);
export const listReviewProducts = (token: string) =>
  request('/api/v1/admin/products/catalog', OfferProductsSchema, token);
export const listProductCategories = (token: string) =>
  request(
    '/api/v1/seller/products/categories',
    z.object({ items: CatalogCategorySchema.array().max(100) }).strict(),
    token,
  );
export const listProductSubmissions = (
  token: string,
  staff = false,
  status = 'PENDING_REVIEW',
  page = 1,
) =>
  request(
    `/api/v1/${staff ? 'admin' : 'seller'}/products${staff ? `?status=${encodeURIComponent(status)}&page=${page}` : ''}`,
    ProductSubmissionsSchema,
    token,
  );
export const getProductSubmission = (token: string, id: string) =>
  request(`/api/v1/seller/products/${encodeURIComponent(id)}`, ProductSubmissionSchema, token);
export const getReviewSubmission = (token: string, id: string) =>
  request(`/api/v1/admin/products/${encodeURIComponent(id)}`, ProductSubmissionSchema, token);
export const submitProduct = (token: string, input: SubmitProductInput) =>
  request('/api/v1/seller/products', ProductSubmissionSchema, token, input);
export const reviewProduct = (token: string, id: string, input: ReviewProductInput) =>
  request(
    `/api/v1/admin/products/${encodeURIComponent(id)}/review`,
    ProductSubmissionSchema,
    token,
    input,
  );
export const listNotifications = (
  token: string,
  options: {
    cursor?: string | undefined;
    unread?: boolean;
    kind?: NotificationKind | undefined;
  } = {},
) => {
  // Always with each order's summary (amount, items, commune) for a useful line.
  const query = new URLSearchParams({ detail: '1' });
  if (options.cursor) query.set('cursor', options.cursor);
  if (options.unread) query.set('unread', '1');
  if (options.kind) query.set('kind', options.kind);
  return request(`/api/v1/notifications?${query.toString()}`, NotificationPageSchema, token);
};
export const readAllNotifications = (token: string) =>
  request('/api/v1/notifications/read-all', NotificationReadAllResultSchema, token, {});
export const readNotification = (token: string, input: NotificationReadInput) =>
  request('/api/v1/notifications/read', NotificationReadResultSchema, token, input);
export const listDeliveryDestinations = (token: string) =>
  request(
    '/api/v1/delivery/destinations',
    z.object({ items: DeliveryDestinationSchema.array().max(2000) }).strict(),
    token,
  );
/** The couriers a shop may pick at acceptance, and its default (owner, 2026-12-12). */
export const getSellerCarriers = (token: string) =>
  request('/api/v1/seller/delivery/carriers', SellerCarriersSchema, token);
export const setDefaultCarrier = (token: string, carrier: CarrierChoice) =>
  request('/api/v1/seller/delivery/carriers/default', SellerCarriersSchema, token, { carrier });
/** « Livraison gratuite dès X DA » (owner, 2026-12-12). */
export const getFreeShipping = (token: string) =>
  request('/api/v1/seller/delivery/free-shipping', FreeShippingSchema, token);
export const setFreeShipping = (token: string, input: FreeShipping) =>
  request('/api/v1/seller/delivery/free-shipping', FreeShippingSchema, token, input);
export const listDeliveryRates = (token: string) =>
  request(
    '/api/v1/seller/delivery',
    z.object({ items: SellerDeliveryRateSchema.array().max(2000) }).strict(),
    token,
  );
export const setDeliveryRate = (token: string, id: string, input: SetSellerDeliveryRateInput) =>
  request(
    `/api/v1/seller/delivery/${encodeURIComponent(id)}`,
    SellerDeliveryRateSchema,
    token,
    input,
  );
/** « Même prix partout » (livraison simple): both fees for every wilaya. */
export const setAllWilayaRates = (token: string, input: SetAllWilayaRatesInput) =>
  request(
    '/api/v1/seller/delivery/all',
    z.object({ items: SellerDeliveryRateSchema.array() }),
    token,
    input,
  );
/** « Vous vendez déjà ce produit ? »: published products matching the words (first page). */
export const searchCatalog = (token: string, query: string) =>
  request(
    `/api/v1/catalog/products?query=${encodeURIComponent(query)}`,
    CatalogProductListSchema,
    token,
  );
/** One published product, by its address. */
export const getCatalogProduct = (token: string, slug: string) =>
  request(`/api/v1/catalog/products/${encodeURIComponent(slug)}`, CatalogProductSchema, token);
/** Shop set-up progress (Tableau de bord card and « Démarrage »). */
export const getOnboarding = (token: string) =>
  request('/api/v1/seller/onboarding', OnboardingSchema, token);
/** Ma boutique: the shop's profile and its change waiting for staff. */
export const getShopProfile = (token: string) =>
  request('/api/v1/seller/profile', ShopProfileSchema, token);
export const submitShopProfile = (token: string, input: SubmitShopProfileInput) =>
  request('/api/v1/seller/profile', ShopProfileSchema, token, input);
export const cancelShopProfile = (token: string) =>
  request('/api/v1/seller/profile/cancel', z.object({}).passthrough(), token, {});
/** Where the shop hands its parcels to couriers (Atlas DZ courier prices start there). */
const Pickup = z.object({ communeId: z.uuid().nullable() }).strict();
export const getPickup = (token: string) => request('/api/v1/seller/pickup', Pickup, token);
export const setPickup = (token: string, communeId: string) =>
  request('/api/v1/seller/pickup', Pickup, token, { communeId });
export const listCouriers = (token: string) =>
  request(
    '/api/v1/seller/couriers',
    z.object({ items: CourierAccountSchema.array().max(10) }).strict(),
    token,
  );
const RateImportSchema = z.object({
  id: z.uuid(),
  provider: CourierProviderSchema,
  fromWilaya: z.string(),
  status: z.enum(['FETCHING', 'READY', 'APPLIED', 'FAILED']),
  done: z.number().int(),
  total: z.number().int().nullable(),
  failure: z.string().nullable(),
  createdAt: z.string(),
  appliedAt: z.string().nullable(),
  preview: z
    .object({
      summary: z.object({
        wilayasServed: z.number().int(),
        wilayasOff: z.number().int(),
        communesServed: z.number().int(),
        communesOff: z.number().int(),
        ownPrice: z.number().int(),
        unmatched: z.number().int(),
        stopDesks: z.number().int(),
      }),
      unmatched: z.array(z.string()).max(100),
      wilayas: z
        .array(
          z.object({
            code: z.string(),
            enabled: z.boolean(),
            feeMinor: z.number().int(),
            deskMinor: z.number().int().nullable(),
          }),
        )
        .max(80),
    })
    .nullable(),
});
export type RateImport = z.infer<typeof RateImportSchema>;
const RATE_IMPORT_TIMEOUT = 25_000;
export const latestRateImport = (token: string) =>
  request('/api/v1/seller/courier-rates', z.object({ item: RateImportSchema.nullable() }), token);
export const startRateImport = (
  token: string,
  input: { provider: CourierProvider; fromWilaya: string },
) =>
  request(
    '/api/v1/seller/courier-rates',
    z.object({ item: RateImportSchema }),
    token,
    input,
    undefined,
    RATE_IMPORT_TIMEOUT,
  );
export const continueRateImport = (token: string, id: string) =>
  request(
    `/api/v1/seller/courier-rates/${encodeURIComponent(id)}/continue`,
    z.object({ item: RateImportSchema }),
    token,
    {},
    undefined,
    RATE_IMPORT_TIMEOUT,
  );
export const applyRateImport = (token: string, id: string) =>
  request(
    `/api/v1/seller/courier-rates/${encodeURIComponent(id)}/apply`,
    z.object({ item: RateImportSchema, changed: z.number().int() }),
    token,
    {},
    undefined,
    RATE_IMPORT_TIMEOUT,
  );
export const connectCourier = (token: string, input: ConnectCourierInput) =>
  request('/api/v1/seller/couriers', CourierAccountSchema, token, input);
export const removeCourier = (token: string, provider: CourierProvider) =>
  request(
    `/api/v1/seller/couriers/${encodeURIComponent(provider)}/remove`,
    z.object({ removed: z.literal(true) }).strict(),
    token,
    {},
  );
export const getOrderParcel = (token: string, sellerOrderId: string) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}/parcel`,
    z.object({ parcel: CourierParcelSchema.nullable() }).strict(),
    token,
  );
export const createOrderParcel = (
  token: string,
  sellerOrderId: string,
  provider: CourierProvider,
  stopDeskId?: string,
) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}/parcel`,
    CourierParcelSchema,
    token,
    { provider, ...(stopDeskId ? { stopDeskId } : {}) },
  );
export const listStopDesks = (token: string, sellerOrderId: string, provider: CourierProvider) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}/parcel/stop-desks?provider=${encodeURIComponent(provider)}`,
    z.object({ items: CourierStopDeskSchema.array().max(200) }).strict(),
    token,
  );
export const listOffers = (token: string) =>
  request('/api/v1/seller/offers', OfferListSchema, token);
/** Low-stock alerts (owner, 2026-12-18): items left that make an offer « stock bas » (0 = never). */
const LowStockSchema = z.object({ threshold: z.number().int().min(0).max(999) });
export const getLowStockThreshold = (token: string) =>
  request('/api/v1/seller/low-stock', LowStockSchema, token);
export const setLowStockThreshold = (token: string, threshold: number) =>
  request('/api/v1/seller/low-stock', LowStockSchema, token, { threshold });
export const listPendingOffers = (token: string) =>
  request('/api/v1/admin/offers?status=PENDING_REVIEW', OfferListSchema, token);
export const createOffer = (token: string, input: CreateOfferInput) =>
  request('/api/v1/seller/offers', SellerOfferSchema, token, input);
/** Plan, current month, statements and promotions ("Abonnement et factures"). */
export const getSellerBilling = (token: string) =>
  request('/api/v1/seller/billing', SellerBillingSchema, token);
export const setSellerPlan = (token: string, plan: 'FREE' | 'PRO') =>
  request('/api/v1/seller/billing/plan', z.object({ plan: z.string() }), token, { plan });
export const declareAdTopup = (
  token: string,
  input: { amountMinor: number; method: 'CCP' | 'BARIDIMOB' | 'TRANSFER'; reference: string },
) => request('/api/v1/seller/billing/topups', z.object({ done: z.boolean() }), token, input);
export const saveProBanner = (token: string, text: string) =>
  request('/api/v1/seller/billing/banner', z.object({ done: z.boolean() }), token, { text });
/** The oldest unpaid bill, for the banner at the top of every page. */
export const getBillAlert = (token: string) =>
  request('/api/v1/seller/billing/alert', BillAlertSchema, token);
export const requestPromotion = (
  token: string,
  input: {
    kind: 'SEARCH' | 'CATEGORY' | 'HOME' | 'SHOP' | 'PACK' | 'PRODUCT' | 'CART' | 'BANNER';
    offerId?: string | undefined;
    days: number;
    startsOn: string;
    autoRenew?: boolean | undefined;
    headline?: string | undefined;
  },
) => request('/api/v1/seller/billing/promotions', PromotionSchema, token, input);
export const renewPromotion = (token: string, id: string) =>
  request(
    `/api/v1/seller/billing/promotions/${encodeURIComponent(id)}/renew`,
    PromotionSchema,
    token,
    {},
  );
export const setPromotionAutoRenew = (token: string, id: string, on: boolean) =>
  request(
    `/api/v1/seller/billing/promotions/${encodeURIComponent(id)}/auto-renew`,
    z.object({ autoRenew: z.boolean() }),
    token,
    { on },
  );
export const cancelPromotion = (token: string, id: string) =>
  request(
    `/api/v1/seller/billing/promotions/${encodeURIComponent(id)}/cancel`,
    z.object({ status: z.string() }),
    token,
    {},
  );
/** « Masquer » / « Remettre en vente » / « Supprimer » one of the shop's offers. */
export const setOfferVisibility = (
  token: string,
  id: string,
  action: 'HIDE' | 'SHOW' | 'DELETE',
  expectedVersion: number,
) =>
  request(`/api/v1/seller/offers/${encodeURIComponent(id)}/visibility`, SellerOfferSchema, token, {
    action,
    expectedVersion,
  });
/** « Supprimer » a product of the shop (its offers are withdrawn; past orders keep them). */
export const removeProduct = (token: string, id: string) =>
  request(`/api/v1/seller/products/${encodeURIComponent(id)}/remove`, z.undefined(), token, {});
/** After its photos: approved at once when staff switched on automatic approval. */
export const autoApproveProduct = (token: string, id: string) =>
  request(
    `/api/v1/seller/products/${encodeURIComponent(id)}/auto-approve`,
    ProductSubmissionSchema,
    token,
    {},
  );
/** Staff: automatic approval for every seller, and the sellers switched on one by one. */
export const getModerationSettings = (token: string) =>
  request('/api/v1/admin/moderation-settings', ModerationSettingsSchema, token);
export const setAutoApprove = (token: string, sellerId: string | null, autoApprove: boolean) =>
  request(
    sellerId === null
      ? '/api/v1/admin/moderation-settings'
      : `/api/v1/admin/moderation-settings/sellers/${encodeURIComponent(sellerId)}`,
    ModerationSettingsSchema,
    token,
    { autoApprove },
  );
export const getOffer = (token: string, id: string) =>
  request(`/api/v1/seller/offers/${encodeURIComponent(id)}`, SellerOfferSchema, token);
export const updateOffer = (token: string, id: string, input: UpdateOfferInput) =>
  request(`/api/v1/seller/offers/${encodeURIComponent(id)}`, SellerOfferSchema, token, input);
export const approveOffer = (token: string, id: string) =>
  request(`/api/v1/admin/offers/${encodeURIComponent(id)}/approve`, SellerOfferSchema, token, {});
export const rejectOffer = (token: string, id: string, reason: string) =>
  request(`/api/v1/admin/offers/${encodeURIComponent(id)}/reject`, SellerOfferSchema, token, {
    reason,
  });
export const createLocalSession = (account: 'seller' | 'admin') =>
  request('/api/v1/local/session', SessionSchema, undefined, { account });
export async function revokeSellerSession(token: string): Promise<void> {
  const sessions = await request('/api/v1/auth/sessions', SessionListSchema, token);
  const current = sessions.sessions.filter((session) => session.current);
  // A successful list must identify one current family. Never guess or silently report logout.
  if (current.length !== 1 || !current[0]) throw new SellerApiError('unavailable');
  await request(
    `/api/v1/auth/sessions/${encodeURIComponent(current[0].id)}`,
    z.undefined(),
    token,
    undefined,
    'DELETE',
  );
}
/** Newest first; `statuses` limits to some states (every open order), `limit` up to 500. */
export const listSellerOrders = (
  token: string,
  options: {
    readonly statuses?: readonly string[];
    readonly limit?: number;
    /** An order id from the previous page: continue with the orders placed before it. */
    readonly before?: string;
  } = {},
) => {
  const query = new URLSearchParams();
  if (options.statuses?.length) query.set('status', options.statuses.join(','));
  if (options.limit) query.set('limit', String(options.limit));
  if (options.before) query.set('before', options.before);
  const suffix = query.size ? `?${query.toString()}` : '';
  return request(
    `/api/v1/seller/orders${suffix}`,
    z.object({ items: SellerOrderSchema.array().max(500) }).strict(),
    token,
  );
};
export const getSellerOrder = (token: string, id: string) =>
  request(`/api/v1/seller/orders/${encodeURIComponent(id)}`, SellerOrderSchema, token);
export const listCoupons = (token: string) =>
  request('/api/v1/seller/coupons', z.object({ items: SellerCouponSchema.array() }), token);
export const createCoupon = (token: string, input: CreateSellerCouponInput) =>
  request('/api/v1/seller/coupons', SellerCouponSchema, token, input);
export const setCouponActive = (token: string, id: string, active: boolean) =>
  request(
    `/api/v1/seller/coupons/${encodeURIComponent(id)}/${active ? 'enable' : 'disable'}`,
    SellerCouponSchema,
    token,
    {},
  );
export const listOrderNotes = (token: string, id: string) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(id)}/notes`,
    z.object({ items: SellerOrderNoteSchema.array() }),
    token,
  );
export const addOrderNote = (token: string, id: string, input: AddSellerOrderNoteInput) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(id)}/notes`,
    SellerOrderNoteSchema,
    token,
    input,
  );
export const listSupport = (token: string, staff: boolean, cursor?: string) =>
  request(
    `/api/v1/${staff ? 'admin/' : ''}support${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    SupportListSchema,
    token,
  );
export const getSupport = (token: string, id: string, staff: boolean, before?: string) =>
  request(
    `/api/v1/${staff ? 'admin/' : ''}support/${encodeURIComponent(id)}${before ? `?beforeVersion=${encodeURIComponent(before)}` : ''}`,
    SupportDetailSchema,
    token,
  );
/** Order messages (2026-12-10): inbox, write on an order's thread, mark it read. */
export const getMessages = (token: string) =>
  request('/api/v1/messages', MessageInboxSchema, token);
export const sendOrderMessage = (
  token: string,
  sellerOrderId: string,
  input: { requestId: string; body: string },
) =>
  request(
    `/api/v1/messages/orders/${encodeURIComponent(sellerOrderId)}`,
    SupportDetailSchema,
    token,
    input,
  );
/** « À répondre » (2026-12-23): conversations neither answered nor closed, newest first. */
export const getWaitingMessages = (token: string) =>
  request('/api/v1/seller/messages/waiting', SellerWaitingMessagesSchema, token);
export const closeMessage = (
  token: string,
  input: { kind: 'ORDER' | 'SHOP' | 'QUESTION'; threadId: string; at?: string },
) => request('/api/v1/seller/messages/close', z.object({ closed: z.boolean() }), token, input);
export const readThread = (token: string, caseId: string) =>
  request(`/api/v1/messages/${encodeURIComponent(caseId)}/read`, z.unknown(), token, {});
export const getOrderSupport = (token: string, id: string) =>
  request(
    `/api/v1/support/order/${encodeURIComponent(id)}`,
    z.object({ detail: SupportDetailSchema.nullable() }).strict(),
    token,
  ).then((result) => result.detail);
export const actSupport = (token: string, id: string, staff: boolean, input: SupportActionInput) =>
  request(
    `/api/v1/${staff ? 'admin/' : ''}support/${encodeURIComponent(id)}`,
    SupportDetailSchema,
    token,
    input,
  );
export const rejectSellerOrder = (
  token: string,
  id: string,
  expectedVersion: number,
  reasonCode: SellerRejectionReason,
) =>
  request(`/api/v1/seller/orders/${encodeURIComponent(id)}/reject`, SellerOrderSchema, token, {
    expectedVersion,
    reasonCode,
  });
/** The shop records how it confirmed the order with the client (2026-12-12/18). */
export const confirmForCustomer = (
  token: string,
  id: string,
  input: { channel: 'PHONE' | 'WHATSAPP'; note?: string },
) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(id)}/customer-confirmed`,
    SellerOrderSchema,
    token,
    input,
  );
/** The shop's courier offices (owner, 2026-12-19): name, address, Google Maps link. */
export const listShippingOffices = (token: string) =>
  request(
    '/api/v1/seller/shipping-offices',
    z.object({ items: ShippingOfficeSchema.array().max(30) }).strict(),
    token,
  );
export const addShippingOffice = (token: string, input: ShippingOfficeInput) =>
  request('/api/v1/seller/shipping-offices', ShippingOfficeSchema, token, input);
export const removeShippingOffice = (token: string, id: string) =>
  request(
    `/api/v1/seller/shipping-offices/${encodeURIComponent(id)}`,
    z.undefined(),
    token,
    undefined,
    'DELETE',
  );
/** The office a pickup order goes to; the client sees it with its map. */
export const chooseOrderOffice = (token: string, sellerOrderId: string, officeId: string) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}/office`,
    z.object({ pickupOffice: SellerOrderOfficeSchema }).strict(),
    token,
    { officeId },
  );
// Pre-orders (owner, 2026-12-20): the list to accept and the import list.
const PreorderListSchema = z.object({ items: z.array(SellerOrderSchema).max(500) }).strict();
export const getSellerPreorders = (token: string) =>
  request('/api/v1/seller/preorders', PreorderListSchema, token);
export const setPreorderStage = (
  token: string,
  sellerOrderIds: readonly string[],
  stage: 'BOUGHT' | 'ARRIVED',
) =>
  request('/api/v1/seller/preorders/stage', PreorderListSchema, token, { sellerOrderIds, stage });
/** « Bilan » (owner, 2026-12-24): sales, costs and profit of a month; private to the shop. */
export const getAccounts = (token: string, month?: string) =>
  request(
    `/api/v1/seller/accounts${month ? `?month=${encodeURIComponent(month)}` : ''}`,
    AccountsSchema,
    token,
  );
export const listOfferCosts = (token: string) =>
  request('/api/v1/seller/accounts/costs', OfferCostListSchema, token);
export const saveOfferCosts = (token: string, input: SaveCostsInput) =>
  request('/api/v1/seller/accounts/costs', z.object({ saved: z.number() }), token, input);
export const addExpense = (token: string, input: AddExpenseInput) =>
  request('/api/v1/seller/accounts/expenses', z.object({ id: z.string() }), token, input);
export const removeExpense = (token: string, id: string) =>
  request(
    `/api/v1/seller/accounts/expenses/${encodeURIComponent(id)}`,
    z.object({ removed: z.boolean() }),
    token,
    undefined,
    'DELETE',
  );
/** « Retours » (owner, 2026-12-24): parcels the customer did not take, back to the shop. */
export const listReturns = (token: string, view: ReturnView) =>
  request(`/api/v1/seller/returns?view=${view}`, ParcelReturnListSchema, token);
export const getReturn = (token: string, sellerOrderId: string) =>
  request(`/api/v1/seller/returns/${encodeURIComponent(sellerOrderId)}`, ParcelReturnSchema, token);
export const receiveReturn = (token: string, sellerOrderId: string, input: ReceiveReturnInput) =>
  request(
    `/api/v1/seller/returns/${encodeURIComponent(sellerOrderId)}/receive`,
    ParcelReturnSchema,
    token,
    input,
  );
export const loseReturn = (token: string, sellerOrderId: string, input: LostReturnInput) =>
  request(
    `/api/v1/seller/returns/${encodeURIComponent(sellerOrderId)}/lost`,
    ParcelReturnSchema,
    token,
    input,
  );
/** An order the shop records itself, and its edits (owner, 2026-12-22). */
export const createShopOrder = (token: string, input: CreateShopOrderInput) =>
  request('/api/v1/seller/orders', SellerOrderSchema, token, input);
export const editSellerOrder = (token: string, id: string, input: EditSellerOrderInput) =>
  request(`/api/v1/seller/orders/${encodeURIComponent(id)}/edit`, SellerOrderSchema, token, input);
/** « Modifier le suivi » (owner, 2026-12-24). */
export const changeShipment = (token: string, id: string, input: ChangeShipmentInput) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(id)}/tracking`,
    SellerOrderSchema,
    token,
    input,
  );
export const processSellerOrder = (token: string, id: string, command: ProcessSellerOrderInput) =>
  request(
    `/api/v1/seller/orders/${encodeURIComponent(id)}/transition`,
    SellerOrderSchema,
    token,
    command,
  );

export const listSellerReviews = (token: string, cursor?: string) =>
  request(
    `/api/v1/seller/reviews${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    SellerReviewPageSchema,
    token,
  );
export const replyToReview = (token: string, id: string, body: string, expectedVersion: number) =>
  request(`/api/v1/seller/reviews/${encodeURIComponent(id)}/reply`, SellerReviewSchema, token, {
    body,
    expectedVersion,
  });

/** Questions on the seller's products (unanswered first) and answering them. */
export const listSellerQuestions = (token: string) =>
  request('/api/v1/seller/questions', SellerQuestionListSchema, token);
export const answerQuestion = (token: string, id: string, body: string) =>
  request(
    `/api/v1/seller/questions/${encodeURIComponent(id)}/answer`,
    z.object({ status: z.literal('ANSWERED') }),
    token,
    { body },
  );
const StaffQuestion = z.object({
  id: z.uuid(),
  body: z.string(),
  status: z.enum(['PUBLISHED', 'HIDDEN']),
  createdAt: z.string(),
  productSlug: z.string(),
  customerId: z.uuid(),
});
export type StaffQuestion = z.infer<typeof StaffQuestion>;
const ProductReportGroup = z.object({
  productId: z.uuid(),
  slug: z.string(),
  title: z.string(),
  productStatus: z.string(),
  count: z.number().int(),
  reasons: z.partialRecord(z.enum(REPORT_REASONS), z.number().int()),
  latestAt: z.string(),
  details: z.string().array(),
});
export type ProductReportGroup = z.infer<typeof ProductReportGroup>;
export const listProductReports = (token: string) =>
  request('/api/v1/admin/reports', z.object({ items: ProductReportGroup.array() }), token);
export const resolveProductReports = (
  token: string,
  productId: string,
  action: 'DISMISS' | 'REMOVE_PRODUCT',
) =>
  request(
    `/api/v1/admin/reports/${encodeURIComponent(productId)}/resolve`,
    z.object({ status: z.enum(['DISMISSED', 'ACTIONED']) }),
    token,
    { action },
  );
export const listStaffQuestions = (token: string) =>
  request('/api/v1/admin/questions', z.object({ items: StaffQuestion.array() }), token);
export const hideQuestion = (token: string, id: string) =>
  request(
    `/api/v1/admin/questions/${encodeURIComponent(id)}/hide`,
    z.object({ status: z.literal('HIDDEN') }),
    token,
    {},
  );

/** Clients writing before an order (owner, 2026-12-18): one conversation per client. */
const ShopChatSummarySchema = z.object({
  id: z.string(),
  client: z.string().nullable(),
  product: z
    .object({ slug: z.string(), title: z.object({ fr: z.string(), ar: z.string() }).nullable() })
    .nullable(),
  updatedAt: z.string(),
  last: z.object({ body: z.string(), author: z.enum(['CUSTOMER', 'SELLER']) }).nullable(),
  unread: z.boolean(),
});
export type ShopChatSummary = z.infer<typeof ShopChatSummarySchema>;
const ShopChatSchema = ShopChatSummarySchema.extend({
  messages: z.array(
    z.object({
      id: z.string(),
      mine: z.boolean(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
});
export type ShopChat = z.infer<typeof ShopChatSchema>;
export const listShopChats = (token: string) =>
  request(
    '/api/v1/shop-chat',
    z.object({ items: z.array(ShopChatSummarySchema), unread: z.number() }),
    token,
  );
export const getShopChat = (token: string, id: string) =>
  request(`/api/v1/shop-chat/${encodeURIComponent(id)}`, ShopChatSchema, token);
export const answerShopChat = (token: string, id: string, body: string) =>
  request(`/api/v1/shop-chat/${encodeURIComponent(id)}`, ShopChatSchema, token, { body });

/** « Aide Atlas » (owner, 2026-12-22): the shop's requests, or every shop's for the team. */
const teamBase = (staff: boolean) =>
  staff ? '/api/v1/admin/team-tickets' : '/api/v1/seller/team-tickets';
export const listTeamTickets = (
  token: string,
  staff = false,
  status?: 'OPEN',
  kind?: 'CUSTOMER' | 'SELLER',
) => {
  const query = new URLSearchParams({ ...(status ? { status } : {}), ...(kind ? { kind } : {}) });
  return request(
    `${teamBase(staff)}${query.size > 0 ? `?${query.toString()}` : ''}`,
    TeamTicketListSchema,
    token,
  );
};
export const getTeamTicket = (token: string, id: string, staff = false) =>
  request(`${teamBase(staff)}/${encodeURIComponent(id)}`, TeamTicketDetailSchema, token);
export const createTeamTicket = (
  token: string,
  input: CreateTeamTicketInput | StaffCreateTeamTicketInput,
  staff = false,
) => request(teamBase(staff), TeamTicketDetailSchema, token, input);
export const sendTeamTicket = (token: string, id: string, body: string, staff = false) =>
  request(`${teamBase(staff)}/${encodeURIComponent(id)}/messages`, TeamTicketDetailSchema, token, {
    body,
  });
export const closeTeamTicket = (token: string, id: string, staff = false) =>
  request(`${teamBase(staff)}/${encodeURIComponent(id)}/close`, TeamTicketDetailSchema, token, {});
/** A photo in a request (raw JPEG, PNG or WebP up to 5 MiB). */
export async function sendTeamTicketPhoto(
  token: string,
  id: string,
  bytes: ArrayBuffer,
  contentType: string,
  staff = false,
): Promise<'ok' | 'invalid' | 'unavailable'> {
  try {
    const response = await fetch(
      new URL(`${teamBase(staff)}/${encodeURIComponent(id)}/photo`, apiOrigin(process.env)),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: { authorization: `Bearer ${token}`, 'content-type': contentType },
        body: bytes,
      },
    );
    if (response.ok) return 'ok';
    return [413, 415, 422].includes(response.status) ? 'invalid' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

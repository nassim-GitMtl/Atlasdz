import {
  SellerTermsSchema,
  StaffInboxSchema,
  type SellerLegal,
  type SellerTermsInput,
  ParcelReturnListSchema,
  ParcelReturnSchema,
  type ReturnView,
} from '@atlas/contracts';
import {
  PlacesSchema,
  RevenueReportSchema,
  SpeedReportSchema,
  AdminContentReportListSchema,
  AdminProfileChangeListSchema,
  CourierPriceGridSchema,
  DeliveryFeeSettingsSchema,
  PlatformCouriersSchema,
  SellerCreditSchema,
  AdminBillingSchema,
  SellerBillingSchema,
  SellerOrderSchema,
  type BillingSettings,
} from '@atlas/contracts';
import { z } from 'zod';
import { apiOrigin } from './security.ts';

export class AdminApiError extends Error {
  constructor(
    readonly code: 'unauthorized' | 'forbidden' | 'invalid' | 'conflict' | 'unavailable',
  ) {
    super(code);
  }
}

async function call<T>(path: string, schema: z.ZodType<T>, token: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(new URL(path, apiOrigin(process.env)), {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new AdminApiError('unavailable');
  }
  if (!response.ok) {
    const map: Record<number, AdminApiError['code']> = {
      401: 'unauthorized',
      403: 'forbidden',
      404: 'invalid',
      409: 'conflict',
      422: 'invalid',
    };
    throw new AdminApiError(map[response.status] ?? 'unavailable');
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new AdminApiError('unavailable');
  return parsed.data;
}

export const getDashboard = (token: string) =>
  call('/api/v1/admin/dashboard', z.record(z.string(), z.number()), token);

const Category = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.object({ fr: z.string(), ar: z.string(), en: z.string().optional() }),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  restrictionClass: z.enum(['STANDARD', 'REVIEW_REQUIRED', 'PROHIBITED']),
  products: z.number(),
});
export type AdminCategory = z.infer<typeof Category>;
export const getCategories = (token: string) =>
  call('/api/v1/admin/categories', z.object({ items: Category.array() }), token);
export const createCategory = (
  token: string,
  input: { slug: string; titleFr: string; titleAr: string; titleEn: string },
) => call('/api/v1/admin/categories', z.object({ status: z.string() }), token, input);
export const updateCategory = (
  token: string,
  id: string,
  input: {
    titleFr: string;
    titleAr: string;
    titleEn: string;
    status: string;
    restrictionClass: string;
  },
) =>
  call(
    `/api/v1/admin/categories/${encodeURIComponent(id)}`,
    z.object({ status: z.string() }),
    token,
    input,
  );

const Seller = z.object({
  sellerId: z.uuid(),
  slug: z.string(),
  name: z.string(),
  status: z.string(),
  suspendedReason: z.string().nullable(),
  createdAt: z.string(),
  approvedOffers: z.number(),
  orders: z.number(),
  closedAt: z.string().nullable().optional(),
});
export type AdminSeller = z.infer<typeof Seller>;
export const getSellers = (token: string) =>
  call('/api/v1/admin/sellers/all', z.object({ items: Seller.array() }), token);
export const setSellerStatus = (token: string, id: string, status: string, reason?: string) =>
  call(
    `/api/v1/admin/sellers/${encodeURIComponent(id)}/status`,
    z.object({ status: z.string() }),
    token,
    { status, ...(reason ? { reason } : {}) },
  );
export const removeGalleryPhoto = (token: string, productId: string, mediaId: string) =>
  call(
    `/api/v1/admin/products/${encodeURIComponent(productId)}/gallery/${encodeURIComponent(mediaId)}/remove`,
    z.object({ status: z.string() }),
    token,
    {},
  );
/** Staff edit a published product (owner, 2026-12-11). */
export const adminEditProduct = (
  token: string,
  productId: string,
  input: {
    titleFr: string;
    titleAr: string;
    titleEn: string | null;
    descriptionFr: string;
    descriptionAr: string;
    descriptionEn: string | null;
    categoryId: string;
    specs: { key: string; value: string }[];
  },
) =>
  call(
    `/api/v1/admin/products/${encodeURIComponent(productId)}/content`,
    z.object({ productId: z.string(), slug: z.string() }),
    token,
    input,
  );
export const adminMakeCover = (token: string, productId: string, mediaId: string) =>
  call(
    `/api/v1/admin/products/${encodeURIComponent(productId)}/gallery/${encodeURIComponent(mediaId)}/cover`,
    z.object({ imageUrl: z.string() }),
    token,
    {},
  );
/** A photo added by staff: `image` replaces the cover, `gallery` adds one. */
export async function adminUploadProductPhoto(
  token: string,
  productId: string,
  bytes: ArrayBuffer,
  contentType: string,
  target: 'image' | 'gallery',
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(
      new URL(
        `/api/v1/admin/products/${encodeURIComponent(productId)}/${target}`,
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: { authorization: `Bearer ${token}`, 'content-type': contentType },
        body: bytes,
      },
    );
  } catch {
    throw new AdminApiError('unavailable');
  }
  if (response.ok) return;
  if (response.status === 401) throw new AdminApiError('unauthorized');
  if (response.status === 403) throw new AdminApiError('forbidden');
  if (response.status === 409) throw new AdminApiError('conflict');
  if ([404, 413, 415, 422].includes(response.status)) throw new AdminApiError('invalid');
  throw new AdminApiError('unavailable');
}
export const removePhoto = (token: string, productId: string) =>
  call(
    `/api/v1/admin/products/${encodeURIComponent(productId)}/photo/remove`,
    z.object({ status: z.string() }),
    token,
    {},
  );

const Review = z.object({
  id: z.uuid(),
  rating: z.number().int().min(1).max(5),
  body: z.string().nullable(),
  productTitle: z.object({ fr: z.string(), ar: z.string() }),
  sellerName: z.string(),
  reply: z.string().nullable(),
  createdAt: z.string(),
  status: z.enum(['PUBLISHED', 'HIDDEN']),
  version: z.number().int().positive(),
  moderationReason: z.string().nullable(),
});
export type AdminReview = z.infer<typeof Review>;
export const getReviews = (token: string) =>
  call('/api/v1/admin/reviews', z.object({ items: Review.array() }), token);
export const moderateReview = (
  token: string,
  id: string,
  input:
    | { readonly action: 'HIDE'; readonly reason: string; readonly expectedVersion: number }
    | { readonly action: 'PUBLISH'; readonly expectedVersion: number },
) =>
  call(
    `/api/v1/admin/reviews/${encodeURIComponent(id)}`,
    z.object({ id: z.uuid(), status: z.enum(['PUBLISHED', 'HIDDEN']) }),
    token,
    input,
  );

const Localized = z.object({ fr: z.string(), ar: z.string() });
const SellerDetail = z.object({
  seller: z.object({
    sellerId: z.uuid(),
    slug: z.string(),
    name: z.string(),
    status: z.string(),
    suspendedReason: z.string().nullable(),
    description: Localized,
    createdAt: z.string(),
    closedAt: z.string().nullable(),
    /** Declared register and NIF (null while incomplete), and the staff check of them. */
    legal: z
      .object({
        legalName: z.string(),
        registerKind: z.string(),
        registerNumber: z.string(),
        taxId: z.string(),
      })
      .nullable()
      .optional(),
    whatsapp: z.string().nullable().optional(),
    phones: z.object({ phone1: z.string().nullable(), phone2: z.string().nullable() }).optional(),
    holidayUntil: z.string().nullable().optional(),
    contact: z
      .object({
        address: z.string().nullable(),
        phone: z.string().nullable(),
        email: z.string().nullable(),
      })
      .optional(),
    verification: z
      .object({
        verifiedAt: z.string(),
        verifiedBy: z.string().nullable(),
        /** False when the seller changed its declared identity since the check. */
        current: z.boolean(),
      })
      .nullable()
      .optional(),
  }),
  users: z.array(
    z.object({
      userId: z.uuid(),
      email: z.string(),
      phone: z.string().nullable(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
  offers: z.array(
    z.object({
      offerId: z.uuid(),
      productId: z.uuid(),
      title: Localized,
      /** The size or colour sold (absent from an older API). */
      variantLabel: z.string().nullish(),
      priceMinor: z.number(),
      availableQuantity: z.number(),
      status: z.string(),
      /** Needed to correct price and stock (absent from an older API). */
      version: z.number().optional(),
      promotion: z.object({ priceMinor: z.number(), endsAt: z.string().nullable() }).nullable(),
    }),
  ),
  orders: z.array(
    z.object({
      sellerOrderId: z.uuid(),
      status: z.string(),
      totalMinor: z.number(),
      createdAt: z.string(),
      recipient: z.string().nullable(),
    }),
  ),
  orderCounts: z.record(z.string(), z.number()),
  reviews: z.array(
    z.object({
      reviewId: z.uuid(),
      rating: z.number(),
      body: z.string().nullable(),
      status: z.string(),
      product: z.string(),
      createdAt: z.string(),
    }),
  ),
  activeDeliveryRates: z.number(),
  /** Everything else the shop has (optional: an older API leaves them out). */
  products: z
    .array(
      z.object({
        submissionId: z.uuid(),
        status: z.string(),
        title: z.object({ fr: z.string(), ar: z.string() }),
        category: z.string(),
        productId: z.uuid().nullable(),
        reviewReason: z.string().nullable(),
        createdAt: z.string(),
      }),
    )
    .optional(),
  coupons: z
    .array(
      z.object({
        couponId: z.uuid(),
        code: z.string(),
        percentOff: z.number().nullable(),
        amountOffMinor: z.number().nullable().optional(),
        minSubtotalMinor: z.number(),
        maxUses: z.number().nullable(),
        usedCount: z.number(),
        endsAt: z.string().nullable(),
        active: z.boolean(),
      }),
    )
    .optional(),
  deliveryRates: z
    .array(
      z.object({
        destinationId: z.uuid(),
        kind: z.string(),
        name: z.string(),
        enabled: z.boolean(),
        shippingFeeMinor: z.number(),
        codCollector: z.enum(['SELLER', 'SELLER_COURIER']),
        version: z.number(),
        wilaya: z.object({ code: z.string(), name: z.string() }).optional(),
        useWilayaRate: z.boolean().optional(),
        stopDeskFeeMinor: z.number().nullable().optional(),
        deliveryDays: z.object({ min: z.number(), max: z.number() }).nullable().optional(),
      }),
    )
    .optional(),
});
export type AdminSellerDetail = z.infer<typeof SellerDetail>;
const Done = z.object({}).passthrough();
const path = (id: string) => encodeURIComponent(id);
export const getSellerDetail = (token: string, id: string) =>
  call(`/api/v1/admin/sellers/${path(id)}/detail`, SellerDetail, token);
/** Staff confirm they checked the register document and NIF (verified badge). */
export const verifySeller = (token: string, id: string) =>
  call(`/api/v1/admin/sellers/${path(id)}/verification`, Done, token, {
    checks: { register: true, taxId: true },
  });
export const removeSellerVerification = (token: string, id: string, reason: string) =>
  call(`/api/v1/admin/sellers/${path(id)}/verification/remove`, Done, token, { reason });
/** Revenue (staff): the month, settings, payments, promotion requests, rates. */
export const getAdminBilling = (token: string, month?: string) =>
  call(
    `/api/v1/admin/billing${month ? `?month=${encodeURIComponent(month)}` : ''}`,
    AdminBillingSchema,
    token,
  );
export const saveBillingSettings = (token: string, settings: BillingSettings) =>
  call('/api/v1/admin/billing/settings', Done, token, settings);
export const decideAdTopup = (token: string, id: string, approved: boolean) =>
  call(`/api/v1/admin/billing/topups/${path(id)}/decision`, Done, token, {
    approved,
    confirmed: true,
  });
export const markStatementPaid = (
  token: string,
  id: string,
  method: 'CCP' | 'BARIDIMOB' | 'TRANSFER' | 'CASH' | 'OTHER',
) => call(`/api/v1/admin/billing/statements/${path(id)}/paid`, Done, token, { method });
export const decidePromotion = (token: string, id: string, approve: boolean, reason?: string) =>
  call(`/api/v1/admin/billing/promotions/${path(id)}`, Done, token, {
    approve,
    ...(reason ? { reason } : {}),
  });
export const stopPromotion = (token: string, id: string, reason?: string) =>
  call(`/api/v1/admin/billing/promotions/${path(id)}/stop`, Done, token, reason ? { reason } : {});
export const getRevenueReport = (token: string, months: 6 | 12) =>
  call(`/api/v1/admin/billing/report?months=${months}`, RevenueReportSchema, token);
// À valider › Profils: shops' profile changes waiting for staff.
export const getProfileChanges = (token: string) =>
  call('/api/v1/admin/profile-changes', AdminProfileChangeListSchema, token);
export const approveProfileChange = (token: string, id: string) =>
  call(`/api/v1/admin/profile-changes/${path(id)}/approve`, Done, token, {});
export const refuseProfileChange = (token: string, id: string, reason: string) =>
  call(`/api/v1/admin/profile-changes/${path(id)}/refuse`, Done, token, { reason });
// Admin › Livraison: Atlas DZ's courier accounts, fee and price grid.
export const getPlatformCouriers = (token: string) =>
  call('/api/v1/admin/delivery/couriers', PlatformCouriersSchema, token);
export const connectPlatformCourier = (
  token: string,
  input: { provider: string; name: string; host?: string; apiId?: string; token: string },
) => call('/api/v1/admin/delivery/couriers', Done, token, input);
export const updatePlatformCourier = (
  token: string,
  id: string,
  change: { enabled?: boolean; name?: string },
) => call(`/api/v1/admin/delivery/couriers/${path(id)}`, Done, token, change);
export const refreshPlatformCourier = (token: string, id: string) =>
  call(`/api/v1/admin/delivery/couriers/${path(id)}/refresh`, Done, token, {});
export const removePlatformCourier = (token: string, id: string) =>
  call(`/api/v1/admin/delivery/couriers/${path(id)}/remove`, Done, token, {});
export const saveDeliveryFees = (
  token: string,
  fees: { feeMinor: number; feeBps: number; roundToMinor: number; staleDays: number },
) => call('/api/v1/admin/delivery/fees', DeliveryFeeSettingsSchema, token, fees);
export const getCourierPriceGrid = (token: string, from: number, to: number) =>
  call(`/api/v1/admin/delivery/prices?from=${from}&to=${to}`, CourierPriceGridSchema, token);
export const getContentReports = (token: string, status: 'OPEN' | 'KEPT' | 'REMOVED') =>
  call(`/api/v1/admin/content-reports?status=${status}`, AdminContentReportListSchema, token);
export const decideContentReport = (
  token: string,
  input: { kind: string; targetId: string; decision: 'KEEP' | 'REMOVE' },
) => call('/api/v1/admin/content-reports/decide', Done, token, input);
export const getSpeed = (token: string, days: 1 | 7 | 28) =>
  call(`/api/v1/admin/speed?days=${days}`, SpeedReportSchema, token);
export const getPlaces = (token: string) =>
  call('/api/v1/admin/billing/places', PlacesSchema, token);
export const savePlaceLimits = (
  token: string,
  limits: Partial<
    Record<'SEARCH' | 'CATEGORY' | 'HOME' | 'SHOP' | 'PRODUCT' | 'CART' | 'BANNER', number | null>
  >,
) => call('/api/v1/admin/billing/places', PlacesSchema, token, { limits });
export const getSellerCredit = (token: string, sellerId: string) =>
  call(`/api/v1/admin/billing/sellers/${path(sellerId)}/credit`, SellerCreditSchema, token);
export const adjustSellerCredit = (
  token: string,
  sellerId: string,
  input: {
    direction: 'ADD' | 'REMOVE';
    amountMinor: number;
    reason: 'GOODWILL' | 'CORRECTION' | 'REFUND' | 'OTHER';
    note: string;
  },
) =>
  call(`/api/v1/admin/billing/sellers/${path(sellerId)}/credit`, SellerCreditSchema, token, input);
/** A shop's own promotion terms (billing restructure, 2026-12-10). */
export const getSellerTerms = (token: string, sellerId: string) =>
  call(`/api/v1/admin/billing/sellers/${path(sellerId)}/terms`, SellerTermsSchema, token);
export const setSellerTerms = (token: string, sellerId: string, input: SellerTermsInput) =>
  call(`/api/v1/admin/billing/sellers/${path(sellerId)}/terms`, SellerTermsSchema, token, input);
export const giftPromotion = (
  token: string,
  sellerId: string,
  input: {
    kind: 'SEARCH' | 'CATEGORY' | 'HOME' | 'SHOP' | 'PRODUCT' | 'CART';
    offerId?: string;
    days: number;
  },
) => call(`/api/v1/admin/billing/sellers/${path(sellerId)}/gift`, Done, token, input);
export const decideSubscription = (token: string, id: string, approve: boolean, reason?: string) =>
  call(`/api/v1/admin/billing/subscriptions/${path(id)}/decision`, Done, token, {
    approve,
    ...(reason ? { reason } : {}),
  });
export const getSellerBillingAdmin = (token: string, sellerId: string) =>
  call(`/api/v1/admin/billing/sellers/${path(sellerId)}`, SellerBillingSchema, token);
export const setSellerBilling = (
  token: string,
  sellerId: string,
  input: { plan?: 'FREE' | 'PRO'; commissionBps?: number | null },
) => call(`/api/v1/admin/billing/sellers/${path(sellerId)}`, Done, token, input);
export const setCategoryCommission = (token: string, id: string, commissionBps: number | null) =>
  call(`/api/v1/admin/billing/categories/${path(id)}`, Done, token, { commissionBps });

/** Staff corrections on the vendor page. */
export const updateSellerProfile = (
  token: string,
  id: string,
  profile: { name: string; descriptionFr: string; descriptionAr: string },
) => call(`/api/v1/admin/sellers/${path(id)}/profile`, Done, token, profile);
export const changeCoupon = (token: string, id: string, change: 'on' | 'off' | 'delete') =>
  call(`/api/v1/admin/coupons/${path(id)}/${change}`, Done, token, {});
export const setOfferTerms = (
  token: string,
  id: string,
  terms: { priceMinor: number; availableQuantity: number; expectedVersion: number },
) => call(`/api/v1/admin/offers/${path(id)}/terms`, Done, token, terms);
/** Staff edit what the shop itself edits (owner, 2026-12-11). */
export const adminSetSellerWhatsapp = (token: string, sellerId: string, phone: string | null) =>
  call(
    `/api/v1/admin/sellers/${path(sellerId)}/whatsapp`,
    z.object({ whatsapp: z.string().nullable() }),
    token,
    { phone },
  );
export const adminSetSellerPhones = (
  token: string,
  sellerId: string,
  phone1: string,
  phone2: string | null,
) =>
  call(`/api/v1/admin/sellers/${path(sellerId)}/phones`, z.object({ phones: z.unknown() }), token, {
    phone1,
    phone2,
  });
export const adminSetSellerHoliday = (token: string, sellerId: string, until: string | null) =>
  call(
    `/api/v1/admin/sellers/${path(sellerId)}/holiday`,
    z.object({ holidayUntil: z.string().nullable() }),
    token,
    { until },
  );
export const adminSetSellerLegal = (token: string, sellerId: string, legal: SellerLegal) =>
  call(
    `/api/v1/admin/sellers/${path(sellerId)}/legal`,
    z.object({ legal: z.unknown() }),
    token,
    legal,
  );
export const adminCreateCoupon = (
  token: string,
  sellerId: string,
  input: {
    code?: string;
    automatic?: true;
    percentOff: number;
    minSubtotalMinor: number;
    maxUses: number | null;
    endsAt: string | null;
  },
) =>
  call(
    `/api/v1/admin/sellers/${path(sellerId)}/coupons`,
    z.object({ id: z.string() }).loose(),
    token,
    input,
  );
export const setSellerDeliveryRate = (
  token: string,
  sellerId: string,
  destinationId: string,
  rate: {
    expectedVersion: number;
    enabled: boolean;
    shippingFeeMinor: number;
    codCollector: 'SELLER' | 'SELLER_COURIER';
    useWilayaRate?: boolean;
    deliveryDays?: { min: number; max: number } | null;
  },
) =>
  call(
    `/api/v1/admin/sellers/${path(sellerId)}/delivery/${path(destinationId)}`,
    Done,
    token,
    rate,
  );
export const closeSeller = (token: string, id: string) =>
  call(`/api/v1/admin/sellers/${path(id)}/close`, Done, token, {});
export const setOfferStatusAdmin = (token: string, id: string, status: 'SUSPENDED' | 'APPROVED') =>
  call(`/api/v1/admin/offers/${path(id)}/status`, Done, token, { status });
export const removeOfferAdmin = (token: string, id: string) =>
  call(`/api/v1/admin/offers/${path(id)}/remove`, z.object({ outcome: z.string() }), token, {});
export const removeProductAdmin = (token: string, id: string) =>
  call(`/api/v1/admin/products/${path(id)}/remove`, Done, token, {});
export const deleteReviewAdmin = (token: string, id: string) =>
  call(`/api/v1/admin/reviews/${path(id)}/delete`, Done, token, {});
const Customer = z.object({
  userId: z.uuid(),
  email: z.string(),
  status: z.string(),
  createdAt: z.string(),
  orders: z.number(),
  openOrders: z.number(),
});
export type AdminCustomer = z.infer<typeof Customer>;
export const findCustomers = (token: string, email: string) =>
  call(
    `/api/v1/admin/customers?email=${encodeURIComponent(email)}`,
    z.object({ items: Customer.array() }),
    token,
  );
export const closeCustomer = (token: string, id: string) =>
  call(`/api/v1/admin/customers/${path(id)}/close`, Done, token, {});

const AuditEvent = z.object({
  id: z.uuid(),
  occurredAt: z.string(),
  actorType: z.string(),
  actorId: z.string().nullable(),
  actorEmail: z.string().nullable(),
  action: z.string(),
  outcome: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  reason: z.string().nullable(),
  details: z.string().nullable(),
});
export type AdminAuditEvent = z.infer<typeof AuditEvent>;
/** Who did what, newest first (filters: area = action prefix, actor type, entity or actor id). */
export const auditLog = (
  token: string,
  filters: { area?: string; actor?: string; entity?: string; beforeAt?: string; beforeId?: string },
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return call(
    `/api/v1/admin/audit?${query.toString()}`,
    z.object({
      items: AuditEvent.array(),
      next: z.object({ at: z.string(), id: z.uuid() }).nullable(),
    }),
    token,
  );
};

// The marketplace team (administrator only, except `staffIsAdministrator`).
const StaffMember = z.object({
  userId: z.string(),
  email: z.string(),
  role: z.enum(['ADMIN', 'STAFF']),
  /** The member's role (null for administrators; missing from older API versions). */
  roleId: z.uuid().nullable().optional(),
  roleName: z.string().nullable().optional(),
  since: z.string(),
  active: z.boolean(),
});
export type StaffMember = z.infer<typeof StaffMember>;
export const getStaff = (token: string) =>
  call('/api/v1/admin/staff', z.object({ items: StaffMember.array() }), token);
export const inviteStaff = (token: string, email: string, locale: 'fr' | 'ar' | 'en') =>
  call(
    '/api/v1/admin/staff/invite',
    z.object({ userId: z.string(), setPasswordToken: z.string(), expiresAt: z.string() }),
    token,
    { email, locale },
  );
export const removeStaff = (token: string, userId: string) =>
  call(
    `/api/v1/admin/staff/${encodeURIComponent(userId)}/remove`,
    z.object({ removed: z.boolean() }),
    token,
    {},
  );
/** Display only (menus): the API checks every administrator call itself. */
export const staffIsAdministrator = (token: string) =>
  call('/api/v1/admin/staff/me', z.object({ administrator: z.boolean() }), token)
    .then((result) => result.administrator)
    .catch(() => false);

// Orders desk (staff): every order across shops, read-only.
const AdminOrderRow = z.object({
  sellerOrderId: z.string(),
  orderId: z.string(),
  status: z.string(),
  createdAt: z.string(),
  acceptanceDeadline: z.string(),
  late: z.boolean(),
  totalMinor: z.number(),
  seller: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    phone: z.string().nullish(),
  }),
  buyer: z.object({
    email: z.string().nullable(),
    name: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  live: z.boolean(),
});
export type AdminOrderRow = z.infer<typeof AdminOrderRow>;
export const getAdminOrders = (
  token: string,
  input: { readonly q?: string; readonly view?: string; readonly cursor?: string },
) => {
  const params = new URLSearchParams();
  if (input.q) params.set('q', input.q);
  if (input.view && input.view !== 'all') params.set('view', input.view);
  if (input.cursor) params.set('cursor', input.cursor);
  const query = params.toString();
  return call(
    `/api/v1/admin/orders${query ? `?${query}` : ''}`,
    z.object({ items: AdminOrderRow.array(), nextCursor: z.string().nullable() }),
    token,
  );
};
export const getAdminOrder = (token: string, sellerOrderId: string) =>
  call(
    `/api/v1/admin/orders/${encodeURIComponent(sellerOrderId)}`,
    z.object({
      order: SellerOrderSchema,
      seller: z.object({
        id: z.string(),
        name: z.string(),
        slug: z.string(),
        phone: z.string().nullish(),
        email: z.string().nullish(),
      }),
      buyerEmail: z.string().nullable(),
      late: z.boolean(),
    }),
    token,
  );

// To-do dashboard: what waits for staff, and daily trends of real orders.
const Queues = z.object({
  sellers: z.number(),
  products: z.number(),
  offers: z.number(),
  reports: z.number(),
  escalations: z.number(),
  lateOrders: z.number(),
  profiles: z.number().optional(),
});
export type StaffQueues = z.infer<typeof Queues>;
export const getQueues = (token: string) => call('/api/v1/admin/dashboard/queues', Queues, token);
/** WhatsApp messages (sent, logged only, failed) and whether sending is on (2026-12-10). */
export const getWhatsAppLog = (token: string) =>
  call(
    '/api/v1/admin/whatsapp',
    z.object({
      sending: z.boolean(),
      items: z.array(
        z.object({
          id: z.string(),
          sellerOrderId: z.string().nullable(),
          toPhone: z.string(),
          template: z.string(),
          language: z.string(),
          params: z.array(z.string()),
          status: z.enum(['LOGGED', 'SENT', 'FAILED']),
          note: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
    }),
    token,
  );
/** The team's work feed (optionally one group: approvals or support). */
export const getInbox = (token: string, group?: 'APPROVAL' | 'SUPPORT') =>
  call(`/api/v1/admin/inbox${group ? `?group=${group}` : ''}`, StaffInboxSchema, token);
const DayTrend = z.object({
  day: z.string(),
  orders: z.number(),
  deliveredMinor: z.number(),
  failed: z.number(),
});
export type DayTrend = z.infer<typeof DayTrend>;
export const getTrends = (token: string, days: 7 | 30) =>
  call(
    `/api/v1/admin/dashboard/trends?days=${days}`,
    z.object({ days: DayTrend.array().max(31) }),
    token,
  );

// Seller performance (staff): 90 days of real orders per shop, with flags.
const Performance = z.object({
  sellerId: z.string(),
  name: z.string(),
  slug: z.string(),
  status: z.string(),
  received: z.number(),
  accepted: z.number(),
  rejected: z.number(),
  expired: z.number(),
  delivered: z.number(),
  failed: z.number(),
  acceptanceRate: z.number().nullable(),
  medianAcceptHours: z.number().nullable(),
  failureRate: z.number().nullable(),
  rating: z.number().nullable(),
  reviews: z.number(),
  flags: z.array(z.enum(['LOW_ACCEPTANCE', 'SLOW_ACCEPTANCE', 'FAILED_DELIVERIES', 'LOW_RATING'])),
});
export type SellerPerformance = z.infer<typeof Performance>;
export const getSellerPerformance = (token: string, sellerId?: string) =>
  call(
    `/api/v1/admin/sellers/performance${sellerId ? `?sellerId=${encodeURIComponent(sellerId)}` : ''}`,
    z.object({ days: z.number(), items: Performance.array() }),
    token,
  );

const Words3 = z.object({ fr: z.string(), ar: z.string(), en: z.string() });
/** Atlas DZ announcements to every client (owner, 2026-12-18): the latest 20. */
export const getAnnouncements = (token: string) =>
  call(
    '/api/v1/admin/announcements',
    z.object({
      items: z.array(
        z.object({
          id: z.string(),
          title: Words3,
          body: Words3,
          path: z.string().nullable(),
          recipients: z.number(),
          audience: z.enum(['ALL', 'DEALS']).default('ALL'),
          createdAt: z.string(),
        }),
      ),
    }),
    token,
  );
export const sendAnnouncement = (
  token: string,
  input: {
    title: z.infer<typeof Words3>;
    body: z.infer<typeof Words3>;
    path: string | null;
    audience: 'ALL' | 'DEALS';
  },
) =>
  call(
    '/api/v1/admin/announcements',
    z.object({ id: z.string(), recipients: z.number() }),
    token,
    input,
  );

/** « Retours » (owner, 2026-12-24): every shop's undelivered parcels, read-only. */
export const getAdminReturns = (token: string, view: ReturnView) =>
  call(`/api/v1/admin/returns?view=${view}`, ParcelReturnListSchema, token);
export const getAdminReturn = (token: string, sellerOrderId: string) =>
  call(`/api/v1/admin/returns/${encodeURIComponent(sellerOrderId)}`, ParcelReturnSchema, token);

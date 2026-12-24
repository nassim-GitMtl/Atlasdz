import { z } from 'zod';

import { CatalogLocalizedTextSchema } from './catalog.js';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Revenue (migration 000061). Cash on delivery: the seller collects the money and Atlas DZ bills
 * the seller once a month (commission on delivered sales, Pro plan, paid promotions); payments
 * are made offline and recorded by staff. Amounts are centimes, rates basis points (100 = 1 %).
 */
const Minor = z.number().int().min(0).max(100_000_000_000);
const Bps = z.number().int().min(0).max(5000);

export const SellerPlanSchema = z.enum(['FREE', 'PRO']);
export type SellerPlan = z.infer<typeof SellerPlanSchema>;
export const PromotionKindSchema = z.enum([
  'SEARCH',
  'CATEGORY',
  'HOME',
  'SHOP',
  'PRODUCT',
  'CART',
  'BANNER',
]);
export type PromotionKind = z.infer<typeof PromotionKindSchema>;
export const PromotionStatusSchema = z.enum([
  'REQUESTED',
  'SCHEDULED',
  'ACTIVE',
  'REJECTED',
  'ENDED',
  'CANCELLED',
]);
export const PaymentMethodSchema = z.enum(['CCP', 'BARIDIMOB', 'TRANSFER', 'CASH', 'OTHER']);

export const BillingSettingsSchema = z
  .object({
    commissionBps: Bps,
    proCommissionBps: Bps,
    proPriceMinor: Minor,
    freeOfferLimit: z.number().int().min(1).max(100_000),
    searchDayMinor: Minor,
    categoryDayMinor: Minor,
    homeDayMinor: Minor,
    featuredWeekMinor: Minor,
    /** "Produits similaires" on product pages of the same category. */
    productDayMinor: Minor,
    /** "Vous aimerez aussi" in the cart. */
    cartDayMinor: Minor,
    /** One category banner per category, by the week. */
    bannerWeekMinor: Minor,
    graceDays: z.number().int().min(1).max(90),
    /** Promotions start by themselves when the shop is approved and the product in stock. */
    autoStart: z.boolean(),
    /** Discount on a pack (search + category + home together). */
    packDiscountBps: Bps,
    paymentDetails: z.string().max(1000),
  })
  .strict();
export type BillingSettings = z.infer<typeof BillingSettingsSchema>;

/** Public plan prices only. Payment instructions and operational settings stay private. */
export const PublicSellerPlansSchema = BillingSettingsSchema.pick({
  commissionBps: true,
  proCommissionBps: true,
  proPriceMinor: true,
  freeOfferLimit: true,
});

/** One month's bill: closed (stored, with a reference) or the month in progress (estimate). */
/** One line of a bill (billing by days, 2026-12-10). Dates: end exclusive. */
export const StatementLineSchema = z
  .object({
    kind: z.enum(['PLAN', 'PROMOTION', 'COMMISSION', 'COURIER_FEE', 'CREDIT']),
    /** The promotion's place, for promotion lines. */
    place: z.string().max(20).nullable(),
    /** The promoted product, if any. */
    title: z.string().max(300).nullable(),
    startsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    endsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    days: z.number().int().min(0).nullable(),
    /** Per day (promotion) or per month (plan). */
    unitMinor: z.number().int().min(0).nullable(),
    amountMinor: z.number().int(),
  })
  .strict();
export type StatementLine = z.infer<typeof StatementLineSchema>;

export const StatementSchema = z
  .object({
    statementId: UuidSchema.nullable(),
    sellerId: UuidSchema,
    sellerName: z.string().max(160),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    reference: z.string().max(40).nullable(),
    deliveredOrders: z.number().int().min(0),
    salesMinor: Minor,
    commissionMinor: Minor,
    promotionsMinor: Minor,
    adCreditMinor: Minor,
    planMinor: Minor,
    /** The Atlas DZ fee in delivered parcels' courier prices (the shop collected it). */
    courierFeesMinor: Minor.optional(),
    totalMinor: Minor,
    status: z.enum(['IN_PROGRESS', 'DUE', 'OVERDUE', 'PAID', 'NOTHING_DUE']),
    dueAt: IsoTimestampSchema.nullable(),
    paidAt: IsoTimestampSchema.nullable(),
    paidMethod: PaymentMethodSchema.nullable(),
    /** The bill's lines (seller views; empty for bills closed before 2026-12-10). */
    lines: z.array(StatementLineSchema).max(500).optional(),
  })
  .strict();
export type Statement = z.infer<typeof StatementSchema>;

/** A Pro subscription: requested, active from the day staff approve, ended on approval. */
export const SubscriptionSchema = z
  .object({
    id: UuidSchema,
    sellerId: UuidSchema,
    sellerName: z.string().max(160),
    status: z.enum(['REQUESTED', 'ACTIVE', 'ENDED', 'REJECTED', 'CANCELLED']),
    monthlyPriceMinor: Minor,
    requestedAt: IsoTimestampSchema,
    startsAt: IsoTimestampSchema.nullable(),
    endsAt: IsoTimestampSchema.nullable(),
    /** The shop asked to go back to Free (staff decide). */
    endRequestedAt: IsoTimestampSchema.nullable(),
    reason: z.string().max(300).nullable(),
  })
  .strict();
export type Subscription = z.infer<typeof SubscriptionSchema>;
export const DecideSubscriptionInputSchema = z
  .object({ approve: z.boolean(), reason: z.string().trim().min(1).max(300).optional() })
  .strict();

/** A shop's own promotion terms, set by staff (missing price: the standard one). */
export const SellerPlaceTermSchema = z
  .object({
    kind: z.enum(['SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER']),
    allowed: z.boolean(),
    /** The shop's own price per unit (a day; a week for SHOP and BANNER); null: standard. */
    priceMinor: Minor.nullable(),
  })
  .strict();
export const SellerTermsInputSchema = z
  .object({
    discountBps: Bps,
    places: z.array(SellerPlaceTermSchema).max(7),
  })
  .strict();
export type SellerTermsInput = z.infer<typeof SellerTermsInputSchema>;
export const SellerTermsSchema = SellerTermsInputSchema.extend({
  places: z
    .array(
      SellerPlaceTermSchema.extend({
        /** The standard price per unit, and the unit. */
        standardMinor: Minor,
        unit: z.enum(['DAY', 'WEEK']),
        /** What the shop pays per unit: own or standard price, less the discount. */
        effectiveMinor: Minor,
      }).strict(),
    )
    .max(7),
}).strict();
export type SellerTerms = z.infer<typeof SellerTermsSchema>;
export const GiftPromotionInputSchema = z
  .object({
    kind: z.enum(['SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART']),
    offerId: UuidSchema.optional(),
    days: z.number().int().min(1).max(90),
  })
  .strict();

export const PromotionNotShownSchema = z.enum([
  'SHOP_NOT_APPROVED',
  'SHOP_PAUSED',
  'SHOP_HOLIDAY',
  'NO_STOCK',
  'PRODUCT_UNAVAILABLE',
]);
export type PromotionNotShown = z.infer<typeof PromotionNotShownSchema>;
export const PromotionSchema = z
  .object({
    promotionId: UuidSchema,
    sellerId: UuidSchema,
    sellerName: z.string().max(160),
    sellerSlug: z.string().max(200),
    sellerPlan: SellerPlanSchema,
    kind: PromotionKindSchema,
    offerId: UuidSchema.nullable(),
    productTitle: z.string().max(500).nullable(),
    productSlug: z.string().max(200).nullable(),
    /** A category banner's line of text (checked by staff). */
    headline: z.string().max(80).nullable(),
    /** Why shoppers don't see it right now (null: shown, or would be once started). */
    notShownReason: PromotionNotShownSchema.nullable(),
    days: z.number().int().min(1).max(90),
    priceMinor: Minor,
    status: PromotionStatusSchema,
    startsAt: IsoTimestampSchema.nullable(),
    endsAt: IsoTimestampSchema.nullable(),
    views: z.number().int().min(0),
    clicks: z.number().int().min(0),
    reason: z.string().max(300).nullable(),
    createdAt: IsoTimestampSchema,
    /** Requested first day (Algiers, YYYY-MM-DD); null: as soon as possible. */
    startsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    autoRenew: z.boolean(),
    packId: UuidSchema.nullable(),
    /** Since when the days are paused (the product is sold out). */
    pausedAt: IsoTimestampSchema.nullable(),
    /** Seller orders placed within 7 days of a click, still open or delivered. */
    orders: z.number().int().min(0),
    salesMinor: Minor,
  })
  .strict();
export type Promotion = z.infer<typeof PromotionSchema>;

export const AdTopupInputSchema = z
  .object({
    amountMinor: z.number().int().min(100).max(100_000_000),
    method: z.enum(['CCP', 'BARIDIMOB', 'TRANSFER']),
    reference: z.string().trim().min(3).max(120),
  })
  .strict();
export const AdTopupDecisionSchema = z
  .object({ approved: z.boolean(), confirmed: z.literal(true) })
  .strict();
export const ProBannerInputSchema = z
  .object({
    text: z
      .string()
      .trim()
      .max(160)
      .refine((value) => value.length === 0 || value.length >= 3),
  })
  .strict();
/** One movement of a seller's ad credit: a confirmed top-up, a bill it paid, or a staff change. */
export const CreditEntrySchema = z
  .object({
    at: IsoTimestampSchema,
    kind: z.enum(['TOPUP', 'BILL', 'ADJUSTMENT']),
    /** Positive: credit added; negative: credit used or removed. */
    amountMinor: z.number().int().min(-100_000_000_000).max(100_000_000_000),
    afterMinor: z.number().int().min(0).max(100_000_000_000),
    reason: z.enum(['GOODWILL', 'CORRECTION', 'REFUND', 'OTHER']).nullable(),
    note: z.string().max(200).nullable(),
    /** The top-up's payment reference or the bill's reference. */
    reference: z.string().max(120).nullable(),
    method: z.string().max(20).nullable(),
  })
  .strict();
export type CreditEntry = z.infer<typeof CreditEntrySchema>;
export const SellerCreditSchema = z
  .object({ balanceMinor: Minor, history: z.array(CreditEntrySchema).max(500) })
  .strict();
export const AdjustCreditInputSchema = z
  .object({
    direction: z.enum(['ADD', 'REMOVE']),
    amountMinor: z.number().int().min(100).max(100_000_000),
    reason: z.enum(['GOODWILL', 'CORRECTION', 'REFUND', 'OTHER']),
    note: z.string().trim().min(3).max(200),
  })
  .strict();
/** The seller's oldest unpaid bill, for the banner at the top of Seller Center. */
export const BillAlertSchema = z
  .object({
    alert: z
      .object({
        statementId: UuidSchema,
        reference: z.string().max(40),
        month: z.string().regex(/^\d{4}-\d{2}$/),
        totalMinor: Minor,
        dueAt: IsoTimestampSchema,
        overdue: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const AdTopupSchema = z
  .object({
    id: UuidSchema,
    sellerId: UuidSchema,
    sellerName: z.string().max(160),
    amountMinor: Minor,
    method: z.enum(['CCP', 'BARIDIMOB', 'TRANSFER']),
    reference: z.string().max(120),
    status: z.enum(['REQUESTED', 'CONFIRMED', 'REJECTED']),
    createdAt: IsoTimestampSchema,
  })
  .strict();

/** What a seller sees on "Abonnement et factures" and "Mettre en avant". */
export const SellerBillingSchema = z
  .object({
    plan: SellerPlanSchema,
    /** Live or pending offers, and the free plan's limit. */
    offerCount: z.number().int().min(0),
    offerLimit: z.number().int().min(1),
    commissionBps: Bps,
    paused: z.boolean(),
    settings: BillingSettingsSchema,
    current: StatementSchema,
    statements: z.array(StatementSchema).max(36),
    promotions: z.array(PromotionSchema).max(100),
    /** Pro: one promotion of up to 7 days free each month, while not used. */
    freePromotionAvailable: z.boolean(),
    /** Staff only: the seller's own rate (null: the category's or the plan's). */
    sellerCommissionBps: Bps.nullable().optional(),
    adCreditMinor: Minor,
    topups: z.array(AdTopupSchema).max(100),
    /** The latest movements of the seller's ad credit (staff changes show their explanation). */
    creditHistory: z.array(CreditEntrySchema).max(20),
    proBanner: z.string().max(160).nullable(),
    /** How many promotions each place takes at once (per category where it applies). */
    capacity: z.record(PromotionKindSchema, z.number().int().min(0).max(1000).nullable()),
    /** The Pro subscription in force or waiting, else the last one (null: never Pro). */
    subscription: SubscriptionSchema.nullable(),
    /** This shop's places: allowed or not, and its price per unit (own terms applied). */
    terms: SellerTermsSchema,
    /** Places taken now (waiting, planned or running), by kind and category. */
    taken: z
      .array(
        z
          .object({
            kind: PromotionKindSchema,
            categorySlug: z.string().max(200).nullable(),
            count: z.number().int().min(0),
          })
          .strict(),
      )
      .max(2000),
  })
  .strict();
export type SellerBilling = z.infer<typeof SellerBillingSchema>;

export const SetPlanInputSchema = z.object({ plan: SellerPlanSchema }).strict();
export const RequestPromotionInputSchema = z
  .object({
    /** PACK: search, category and home together, at the pack discount. */
    kind: z.union([PromotionKindSchema, z.literal('PACK')]),
    offerId: UuidSchema.optional(),
    /** Days; a featured shop is sold by the week (7, 14, 21 or 28). */
    days: z.number().int().min(1).max(90),
    /** First day (Algiers), always chosen by the shop (owner, 2026-12-24). */
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    autoRenew: z.boolean().optional(),
    /** BANNER only: its line of text. */
    headline: z.string().trim().min(3).max(80).optional(),
  })
  .strict()
  .refine((value) => (value.kind === 'BANNER') === (value.headline !== undefined), 'headline')
  .refine((value) => value.kind !== 'BANNER' || value.days % 7 === 0, 'days')
  .refine((value) => (value.kind === 'SHOP') === (value.offerId === undefined), 'offerId')
  .refine((value) => value.kind !== 'SHOP' || value.days % 7 === 0, 'days');

/** Staff: the month's statements and what is waiting. */
export const AdminBillingSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    settings: BillingSettingsSchema,
    totals: z
      .object({
        dueMinor: Minor,
        paidMinor: Minor,
        overdueSellers: z.number().int().min(0),
        /** Ad credit sellers paid in advance and have not spent yet. */
        creditHeldMinor: Minor,
        salesMinor: Minor,
      })
      .strict(),
    statements: z.array(StatementSchema).max(5000),
    requests: z.array(PromotionSchema).max(500),
    /** Pro requests and requests to go back to Free, oldest first. */
    subscriptions: z.array(SubscriptionSchema).max(200),
    active: z.array(PromotionSchema).max(500),
    /** Promotions that ended in the month shown (their time ran out or staff stopped them). */
    ended: z.array(PromotionSchema).max(500),
    topups: z.array(AdTopupSchema).max(100),
    /** Categories with their own commission rate. */
    categoryRates: z
      .array(z.object({ categoryId: UuidSchema, commissionBps: Bps }).strict())
      .max(500),
  })
  .strict();
export type AdminBilling = z.infer<typeof AdminBillingSchema>;

export const MarkPaidInputSchema = z.object({ method: PaymentMethodSchema }).strict();
export const DecidePromotionInputSchema = z
  .object({ approve: z.boolean(), reason: z.string().trim().min(1).max(300).optional() })
  .strict();
/** The seller turns renewal at the end on or off. */
export const AutoRenewInputSchema = z.object({ on: z.boolean() }).strict();
/** A sponsored click: its id, kept by the shop so the buyer's next order can be credited. */
export const SponsoredClickSchema = z.object({ clickId: UuidSchema.nullable() }).strict();
/** The shop sends the clicks it kept with the buyer's new order. */
export const CreditOrderInputSchema = z
  .object({ clickIds: z.array(UuidSchema).min(1).max(10) })
  .strict();

/** Staff stop a running promotion early; only the days already run stay billed. */
export const StopPromotionInputSchema = z
  .object({ reason: z.string().trim().min(1).max(300).optional() })
  .strict();
export const SetSellerBillingInputSchema = z
  .object({ plan: SellerPlanSchema.optional(), commissionBps: Bps.nullable().optional() })
  .strict();
export const SetCategoryCommissionInputSchema = z
  .object({ commissionBps: Bps.nullable() })
  .strict();

/** Shop: sponsored products to show first (slugs), and featured shops. */
export const SponsoredListSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            promotionId: UuidSchema,
            productSlug: z.string().max(200),
            /** BANNER: its line of text and the shop it opens. */
            headline: z.string().max(80).optional(),
            shopSlug: z.string().max(200).optional(),
            shopName: z.string().max(160).optional(),
          })
          .strict(),
      )
      .max(12),
  })
  .strict();
export const FeaturedShopsSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            promotionId: UuidSchema,
            slug: z.string().max(200),
            name: z.string().max(160),
            logoUrl: z.string().max(200).nullable(),
            productCount: z.number().int().min(1),
            pro: z.boolean(),
            /** Up to three of the shop's products in stock, for the card's photos. */
            previews: z
              .array(
                z
                  .object({
                    slug: z.string().max(200),
                    title: CatalogLocalizedTextSchema,
                    imageUrl: z.string().max(200),
                  })
                  .strict(),
              )
              .max(3),
          })
          .strict(),
      )
      .max(12),
  })
  .strict();

/** Staff: revenue month by month by source, how each place fills and performs, top advertisers. */
export const RevenueReportSchema = z
  .object({
    months: z
      .array(
        z
          .object({
            month: z.string().regex(/^\d{4}-\d{2}$/),
            commissionMinor: Minor,
            promotionsMinor: Minor,
            planMinor: Minor,
            /** Ad credit used on the month's bills (already paid in advance). */
            creditMinor: Minor,
            /** The month in progress: an estimate until its bills are written. */
            estimate: z.boolean(),
          })
          .strict(),
      )
      .max(12),
    places: z
      .array(
        z
          .object({
            kind: PromotionKindSchema,
            limit: z.number().int().min(0).nullable(),
            perCategory: z.boolean(),
            /** Waiting, planned or running now. */
            taken: z.number().int().min(0),
            /** Places available now (limit × categories for category places); null: no limit. */
            capacity: z.number().int().min(0).nullable(),
            views: z.number().int().min(0),
            clicks: z.number().int().min(0),
            orders: z.number().int().min(0),
            revenueMinor: Minor,
          })
          .strict(),
      )
      .max(7),
    top: z
      .array(
        z
          .object({
            sellerId: UuidSchema,
            name: z.string().max(160),
            plan: SellerPlanSchema,
            spentMinor: Minor,
            orders: z.number().int().min(0),
            salesMinor: Minor,
          })
          .strict(),
      )
      .max(10),
    creditHeldMinor: Minor,
  })
  .strict();
export type RevenueReport = z.infer<typeof RevenueReportSchema>;

/** Staff: place limits, and who holds each category banner week by week. */
export const PlacesSchema = z
  .object({
    limits: z.record(PromotionKindSchema, z.number().int().min(0).max(1000).nullable()),
    /** Mondays (Algiers) of the weeks shown. */
    weeks: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(12),
    banners: z
      .array(
        z
          .object({
            categoryId: UuidSchema,
            category: CatalogLocalizedTextSchema,
            cells: z.array(
              z
                .object({
                  promotionId: UuidSchema,
                  sellerId: UuidSchema,
                  sellerName: z.string().max(160),
                  status: PromotionStatusSchema,
                })
                .strict()
                .nullable(),
            ),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export const SetPlaceLimitsInputSchema = z
  .object({
    limits: z.record(PromotionKindSchema, z.number().int().min(0).max(1000).nullable()),
  })
  .strict();

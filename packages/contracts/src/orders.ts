import { z } from 'zod';
import {
  CatalogLocalizedTextSchema,
  CatalogProductSchema,
  MAX_PACK_SIZE,
  PreorderSchema,
  SellerLegalSchema,
} from './catalog.js';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';
import { FailureReasonSchema } from './returns.js';
import { OrderCourierPickupSchema, OrderCourierStatusSchema } from './couriers.js';
import {
  CodCollectorSchema,
  DeliveryDaysSchema,
  DeliveryDestinationSchema,
  DeliveryModeSchema,
  DeskSchema,
} from './delivery.js';

const TotalSchema = z.number().int().min(0).max(10_100_000_000_000);
/** A seller discount code: 4–20 letters or digits, compared in upper case. */
export const CouponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4,20}$/);
const contactText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u);
// Format validation only: this does not verify a phone, address or geographic coverage.
export const DeliveryContactSchema = z
  .object({
    recipientName: contactText(2, 120),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{7,15}$/),
    /**
     * Optional since 2026-12-02 (simple checkout: name, phone, wilaya and commune; the seller or
     * courier calls for the exact place). Older orders keep theirs.
     */
    addressLine: contactText(5, 240).optional(),
    city: contactText(2, 120).optional(),
    /** Optional single-line hint for the courier: landmark, floor, best time to call. */
    note: contactText(2, 200).optional(),
  })
  .strict();
export type DeliveryContact = z.infer<typeof DeliveryContactSchema>;
/** One shop's parcel sent with one of Atlas DZ's couriers (checkout). */
export const CourierChoiceSchema = z
  .object({
    sellerId: UuidSchema,
    accountId: UuidSchema,
    mode: z.enum(['HOME', 'DESK']),
    /** Required for DESK: the courier office (from /catalog/delivery/desks). */
    deskId: z
      .string()
      .regex(/^[0-9A-Za-z_-]{1,40}$/)
      .optional(),
  })
  .strict()
  .refine((choice) => (choice.mode === 'DESK') === (choice.deskId !== undefined), {
    message: 'An office needs a desk, home delivery none',
  });
export type CourierChoice = z.infer<typeof CourierChoiceSchema>;
/** One shop's courier office picked by the customer (the shop's own Yalidine account). */
export const DeskChoiceSchema = z
  .object({ sellerId: UuidSchema, deskId: z.string().regex(/^[0-9A-Za-z_-]{1,40}$/) })
  .strict();
export type DeskChoice = z.infer<typeof DeskChoiceSchema>;
export const CreateCheckoutQuoteInputSchema = z
  .object({
    expectedCartVersion: z.number().int().min(1).max(2_147_483_646),
    destinationId: UuidSchema,
    deliveryContact: DeliveryContactSchema,
    /** Required when the cart holds pre-order items: the buyer accepts the estimated delay. */
    acceptPreorder: z.literal(true).optional(),
    /** Seller discount codes typed by the buyer; each must apply to one seller of the cart. */
    couponCodes: z.array(CouponCodeSchema).min(1).max(10).optional(),
    /** Omitted: home delivery. STOP_DESK only where every seller of the cart offers it. */
    deliveryMode: DeliveryModeSchema.optional(),
    /** Per shop: one of Atlas DZ's couriers instead of the shop's own delivery. */
    courierChoices: z.array(CourierChoiceSchema).max(20).optional(),
    /** Per shop: the office the customer picked (STOP_DESK only, checked by the API). */
    deskChoices: z.array(DeskChoiceSchema).max(20).optional(),
    /** Order only these cart offers (« Acheter », or the ticked ones); the rest stays in the cart. */
    onlyOfferIds: z.array(UuidSchema).min(1).max(100).optional(),
  })
  .strict();
export const CloseSellerOrderInputSchema = z
  .object({ expectedVersion: z.number().int().min(1).max(2_147_483_646) })
  .strict();
export const SellerRejectionReasonSchema = z.enum([
  'OUT_OF_STOCK',
  'DELIVERY_UNAVAILABLE',
  'UNABLE_TO_FULFILL',
  // Free cancel (owner, 2026-12-20): 2+ failed deliveries in 90 days; not held against the shop.
  'RISKY_CUSTOMER',
]);
export const RejectSellerOrderInputSchema = CloseSellerOrderInputSchema.extend({
  reasonCode: SellerRejectionReasonSchema,
}).strict();
// LIVE orders use SELLER_ARRANGED; the repository enforces the method matching the order's data class.
export const TestShipmentSchema = z
  .object({
    method: z.enum(['SELLER_ARRANGED_TEST', 'SELLER_ARRANGED']),
    carrier: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[\p{L}\p{N} ._-]+$/u),
    trackingReference: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();
/**
 * The courier a shop ships an order with (owner, 2026-12-12), chosen at acceptance: its own
 * Yalidine/EcoTrack account, an Atlas DZ courier, its own delivery, or another company.
 */
export const CarrierChoiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('OWN'), provider: z.enum(['yalidine', 'ecotrack']) }).strict(),
  z.object({ kind: z.literal('ATLAS'), accountId: UuidSchema }).strict(),
  z.object({ kind: z.literal('SHOP') }).strict(),
  z
    .object({
      kind: z.literal('OTHER'),
      name: z
        .string()
        .trim()
        .min(2)
        .max(60)
        .regex(/^[\p{L}\p{N} ._'&-]+$/u),
    })
    .strict(),
]);
export type CarrierChoice = z.infer<typeof CarrierChoiceSchema>;
/** The couriers a shop may pick from, and its default (GET /api/v1/seller/carriers). */
export const SellerCarriersSchema = z
  .object({
    options: z
      .array(z.object({ choice: CarrierChoiceSchema, label: z.string().min(2).max(80) }).strict())
      .max(20),
    default: CarrierChoiceSchema.nullable(),
  })
  .strict();
export type SellerCarriers = z.infer<typeof SellerCarriersSchema>;
/**
 * The parcel's own tracking number, or null: a shop that delivers itself (or a carrier without a
 * number) is saved with the order's reference, which tells the client nothing.
 */
export const ownTracking = (
  sellerOrderId: string,
  shipment: { readonly trackingReference: string },
): string | null =>
  shipment.trackingReference === sellerOrderId.slice(0, 8).toUpperCase()
    ? null
    : shipment.trackingReference;
/** « Livraison par la boutique », as saved in the shop's own language. */
const SHOP_LABELS: readonly string[] = [
  'Livraison par la boutique',
  'توصيل المتجر',
  'Shop delivery',
];
export const shopDelivers = (carrier: string): boolean => SHOP_LABELS.includes(carrier);
/** « Modifier le suivi » (owner, 2026-12-24): the parcel's company and tracking number, once shipped. */
export const ChangeShipmentInputSchema = CloseSellerOrderInputSchema.extend({
  shipment: TestShipmentSchema,
}).strict();
export type ChangeShipmentInput = z.infer<typeof ChangeShipmentInputSchema>;
export const ProcessSellerOrderInputSchema = z.discriminatedUnion('action', [
  CloseSellerOrderInputSchema.extend({
    action: z.literal('ACCEPT'),
    // The courier for this order (2026-12-12); absent: the shop's default, else its own delivery.
    carrier: CarrierChoiceSchema.optional(),
    /** Keep this courier as the shop's default. */
    rememberDefault: z.boolean().optional(),
    /** A pre-order: the deposit the shop received, in centimes (owner, 2026-12-20). */
    depositMinor: z.number().int().min(1).max(2_000_000_000).optional(),
  }).strict(),
  CloseSellerOrderInputSchema.extend({ action: z.literal('PREPARE') }).strict(),
  CloseSellerOrderInputSchema.extend({
    action: z.literal('SHIP'),
    shipment: TestShipmentSchema,
  }).strict(),
  CloseSellerOrderInputSchema.extend({ action: z.literal('REPORT_DELIVERY') }).strict(),
  CloseSellerOrderInputSchema.extend({
    action: z.literal('REPORT_DELIVERY_FAILED'),
    /** Why (owner, 2026-12-24); absent on an older app: « another reason ». */
    failureReason: FailureReasonSchema.optional(),
  }).strict(),
  // The shop confirms a reported delivery itself, after checking it (owner, 2026-12-11).
  CloseSellerOrderInputSchema.extend({
    action: z.literal('CONFIRM_DELIVERY'),
    verified: z.literal(true),
  }).strict(),
]);
/** A reported delivery nobody confirmed is confirmed automatically after this many days. */
export const DELIVERY_AUTO_CONFIRM_DAYS = 7;
export const OrderItemSnapshotSchema = z
  .object({
    offerId: UuidSchema,
    productId: UuidSchema,
    title: CatalogLocalizedTextSchema,
    imageUrl: CatalogProductSchema.shape.imageUrl,
    quantity: z.number().int().min(1).max(99),
    unitPriceMinor: z.number().int().min(1).max(2_000_000_000),
    offerVersion: z.number().int().positive(),
    handlingDays: z.number().int().min(0).max(30),
    preorder: PreorderSchema.nullish(),
    /** The option bought ("M", "Rouge"); absent for products without options. */
    variantLabel: z.string().min(1).max(40).nullish(),
    /** Pieces per item for a pack (owner, 2026-12-21); absent for single pieces. */
    packSize: z.number().int().min(2).max(MAX_PACK_SIZE).optional(),
  })
  .strict();
/**
 * Pre-orders (owner, 2026-12-20): accepted with the deposit the shop received (it collects it
 * itself), then TO_BUY → BOUGHT → ARRIVED in Algeria before the usual order flow.
 */
export const PreorderStageSchema = z.enum(['TO_BUY', 'BOUGHT', 'ARRIVED']);
export type PreorderStage = z.infer<typeof PreorderStageSchema>;
export const PreorderImportSchema = z
  .object({
    depositMinor: z.number().int().min(1).max(2_000_000_000),
    stage: PreorderStageSchema,
    acceptedAt: IsoTimestampSchema,
    boughtAt: IsoTimestampSchema.nullable(),
    arrivedAt: IsoTimestampSchema.nullable(),
  })
  .strict();
export type PreorderImport = z.infer<typeof PreorderImportSchema>;
/** Moves some accepted pre-orders one stage forward on the import list. */
export const PreorderStageInputSchema = z
  .object({
    sellerOrderIds: z.array(UuidSchema).min(1).max(200),
    stage: z.enum(['BOUGHT', 'ARRIVED']),
  })
  .strict();
export type PreorderStageInput = z.infer<typeof PreorderStageInputSchema>;
export const PreorderImportStageV1PayloadSchema = z
  .object({
    orderId: UuidSchema,
    sellerOrderId: UuidSchema,
    sellerId: UuidSchema,
    stage: z.enum(['BOUGHT', 'ARRIVED']),
    dataClass: z.enum(['synthetic', 'live']),
  })
  .strict();
export const SellerOrderSnapshotSchema = z
  .object({
    sellerId: UuidSchema,
    sellerName: z.string().min(1).max(160),
    items: z.array(OrderItemSnapshotSchema).min(1).max(50),
    itemsSubtotalMinor: TotalSchema,
    shippingFeeMinor: z.number().int().min(0).max(2_000_000_000),
    totalMinor: TotalSchema,
    deliveryRate: z
      .object({
        id: UuidSchema,
        version: z.number().int().positive(),
        destination: DeliveryDestinationSchema,
        codCollector: CodCollectorSchema,
        /** The delivery time the seller stated for this destination when the order was quoted. */
        deliveryDays: DeliveryDaysSchema.nullish(),
        /** The buyer chose to collect at the courier's office (absent: home delivery). */
        mode: z.literal('STOP_DESK').optional(),
        /** The office the customer picked, as the shop's courier lists it (last: JSON order). */
        desk: DeskSchema.extend({ provider: z.literal('yalidine') })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    /** The seller's legal identity (law 18-05) when the order was quoted; null if incomplete. */
    sellerLegal: SellerLegalSchema.nullish(),
    /** A seller discount code applied to this seller's items (already taken off totalMinor). */
    discount: z
      .object({
        code: CouponCodeSchema,
        /** Null for a code worth a fixed amount in dinars (owner, 2026-12-18). */
        percentOff: z.number().int().min(1).max(90).nullable(),
        amountMinor: z.number().int().min(0).max(2_000_000_000),
        /** Applied without a code (the shop's automatic discount). */
        automatic: z.literal(true).optional(),
      })
      .strict()
      .nullish(),
    /**
     * The courier the customer chose for this shop's parcel (Atlas DZ's account): its price is
     * shippingFeeMinor, made of the courier's price and the Atlas DZ fee. Absent: the shop's
     * own delivery.
     */
    courier: z
      .object({
        accountId: UuidSchema,
        name: z.string().min(1).max(60),
        mode: z.enum(['HOME', 'DESK']),
        desk: z
          .object({
            id: z.string().regex(/^[0-9A-Za-z_-]{1,40}$/),
            name: z.string().min(1).max(120),
            address: z.string().max(300).nullable(),
          })
          .strict()
          .nullable(),
        courierMinor: z.number().int().min(0).max(100_000_000),
        feeMinor: z.number().int().min(0).max(100_000_000),
      })
      .strict()
      .optional(),
    /** The shop's free shipping applied (owner, 2026-12-12): shippingFeeMinor is 0. */
    freeShipping: z.literal(true).optional(),
    /** A discount the shop set on its own order or edit (owner, 2026-12-22), taken off totalMinor. */
    shopDiscount: z
      .object({
        percentOff: z.number().int().min(1).max(90).nullable(),
        amountMinor: z.number().int().min(1).max(2_000_000_000),
      })
      .strict()
      .optional(),
  })
  .strict();
export const CheckoutQuoteSchema = z
  .object({
    id: UuidSchema,
    /** The buyer accepted the pre-order delay (kept as proof with the quote). */
    preorderAccepted: z.boolean().optional(),
    cartVersion: z.number().int().min(1),
    /** Only these cart offers are ordered (« Acheter »); absent: the whole cart. */
    onlyOfferIds: z.array(UuidSchema).max(100).optional(),
    createdAt: IsoTimestampSchema,
    expiresAt: IsoTimestampSchema,
    currency: z.literal('DZD'),
    totalMinor: TotalSchema,
    dataClass: z.enum(['synthetic', 'live']),
    paymentArrangement: z.enum(['TEST_ONLY_NO_PAYMENT', 'CASH_ON_DELIVERY']),
    delivery: z.enum(['LOCAL_TEST_NO_SHIPMENT', 'SELLER_DELIVERY']),
    destination: DeliveryDestinationSchema.optional(),
    // Historical placed orders remain readable; all new quotes require contact details.
    deliveryContact: DeliveryContactSchema.optional(),
    policy: z.discriminatedUnion('revision', [
      z
        .object({
          revision: z.literal('local-order-fixture-v1'),
          shippingRule: z.literal('SYNTHETIC_MAX_OFFER_FEE_PER_SELLER'),
          acceptanceWindowSeconds: z.number().int().min(1).max(86400),
        })
        .strict(),
      z
        .object({
          revision: z.literal('local-destination-cod-v2'),
          shippingRule: z.literal('ONE_SELLER_CHARGE_PER_ORDER_DESTINATION'),
          codModel: z.literal('SELLER_OR_COURIER_COLLECTS'),
          acceptanceWindowSeconds: z.number().int().min(1).max(86400),
        })
        .strict(),
      z
        .object({
          revision: z.literal('live-destination-cod-v1'),
          shippingRule: z.literal('ONE_SELLER_CHARGE_PER_ORDER_DESTINATION'),
          codModel: z.literal('SELLER_OR_COURIER_COLLECTS'),
          acceptanceWindowSeconds: z
            .number()
            .int()
            .min(60)
            .max(7 * 86400),
        })
        .strict(),
    ]),
    sellers: z.array(SellerOrderSnapshotSchema).min(1).max(50),
    /** Discount codes the quote was priced with (checked again when the order is placed). */
    couponCodes: z.array(CouponCodeSchema).max(10).optional(),
  })
  .strict()
  .superRefine((quote, context) => {
    const live = quote.dataClass === 'live';
    if (
      live !== (quote.paymentArrangement === 'CASH_ON_DELIVERY') ||
      live !== (quote.delivery === 'SELLER_DELIVERY') ||
      live !== (quote.policy.revision === 'live-destination-cod-v1')
    )
      context.addIssue({ code: 'custom', message: 'Quote data class and terms must agree' });
    const destinationBased = quote.policy.revision !== 'local-order-fixture-v1';
    if (
      destinationBased
        ? !quote.destination ||
          quote.sellers.some(
            (s) =>
              !s.deliveryRate ||
              JSON.stringify(s.deliveryRate.destination) !== JSON.stringify(quote.destination),
          )
        : quote.destination !== undefined || quote.sellers.some((s) => s.deliveryRate !== undefined)
    )
      context.addIssue({
        code: 'custom',
        message: 'Shipping policy and immutable destination/rates must match',
      });
  });
/** Hours a real order waits for the client's confirmation before it expires (2026-12-12). */
export const CUSTOMER_CONFIRMATION_HOURS = 48;
export const SellerOrderStatusSchema = z.enum([
  'AWAITING_SELLER',
  'ACCEPTED',
  'PREPARING',
  'SHIPPED',
  'DELIVERY_REPORTED',
  'DELIVERED',
  'DELIVERY_FAILED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
]);
export const SellerOrderHistorySchema = z
  .object({
    version: z.number().int().positive(),
    status: SellerOrderStatusSchema,
    attribution: z.enum(['SELLER', 'CUSTOMER', 'SYSTEM']),
    occurredAt: IsoTimestampSchema,
    reason: z.string().min(1).max(80),
  })
  .strict();
const MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.google.dz',
  'www.google.dz',
  'google.dz',
]);
/** A Google Maps link (https; short maps.app.goo.gl links included), nothing else. */
export function isGoogleMapsUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (!MAPS_HOSTS.has(url.hostname)) return false;
  if (url.hostname === 'maps.app.goo.gl' || url.hostname.startsWith('maps.google.')) return true;
  return url.pathname.startsWith('/maps');
}
const officeName = z.string().trim().min(2).max(120);
const officeAddress = z.string().trim().min(2).max(300);
const officeMapsUrl = z.string().trim().max(500).refine(isGoogleMapsUrl, 'A Google Maps link');
/** A shop's courier office (owner, 2026-12-19): where clients collect their parcels. */
export const ShippingOfficeInputSchema = z
  .object({
    name: officeName,
    address: officeAddress.optional(),
    mapsUrl: officeMapsUrl.optional(),
  })
  .strict();
export type ShippingOfficeInput = z.infer<typeof ShippingOfficeInputSchema>;
export const ShippingOfficeSchema = z
  .object({
    id: UuidSchema,
    name: z.string(),
    address: z.string().nullable(),
    mapsUrl: z.string().nullable(),
  })
  .strict();
export type ShippingOffice = z.infer<typeof ShippingOfficeSchema>;
/** The office chosen for one order, as copied when the shop picked it. */
export const SellerOrderOfficeSchema = z
  .object({ name: z.string(), address: z.string().nullable(), mapsUrl: z.string().nullable() })
  .strict();
export const ChooseOrderOfficeInputSchema = z.object({ officeId: UuidSchema }).strict();
/**
 * Orders the shop creates or edits (owner, 2026-12-22): where the sale came from, and why the
 * shop changed an order.
 */
export const ShopOrderSourceSchema = z.enum([
  'PHONE',
  'WHATSAPP',
  'INSTAGRAM',
  'FACEBOOK',
  'STORE',
]);
export type ShopOrderSource = z.infer<typeof ShopOrderSourceSchema>;
export const OrderEditReasonSchema = z.enum([
  'CUSTOMER_REQUEST',
  'OUT_OF_STOCK',
  'GOODWILL',
  'CORRECTION',
  'OTHER',
]);
export type OrderEditReason = z.infer<typeof OrderEditReasonSchema>;
/** One line the shop sets: its own offer, how many, single piece or pack, at the price it chose. */
export const ShopOrderLineSchema = z
  .object({
    offerId: UuidSchema,
    quantity: z.number().int().min(1).max(99),
    packSize: z.number().int().min(2).max(MAX_PACK_SIZE).optional(),
    unitPriceMinor: z.number().int().min(100).max(2_000_000_000),
  })
  .strict();
export const ShopDiscountInputSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('AMOUNT'),
      amountMinor: z.number().int().min(100).max(2_000_000_000),
    })
    .strict(),
  z.object({ kind: z.literal('PERCENT'), percentOff: z.number().int().min(1).max(90) }).strict(),
]);
export type ShopDiscountInput = z.infer<typeof ShopDiscountInputSchema>;
const shopLines = z
  .array(ShopOrderLineSchema)
  .min(1)
  .max(50)
  .refine((lines) => new Set(lines.map((line) => line.offerId)).size === lines.length, {
    message: 'Each product once',
  });
export const CreateShopOrderInputSchema = z
  .object({
    source: ShopOrderSourceSchema,
    contact: DeliveryContactSchema,
    /** The client's commune (or wilaya) from the delivery destinations. */
    destinationId: UuidSchema,
    deliveryMode: z.enum(['HOME', 'STOP_DESK']).default('HOME'),
    items: shopLines,
    discount: ShopDiscountInputSchema.optional(),
    /** Absent: the shop's own rate for this destination. */
    shippingFeeMinor: z.number().int().min(0).max(2_000_000_000).optional(),
    /** Kept as the shop's private note on the order. */
    note: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type CreateShopOrderInput = z.infer<typeof CreateShopOrderInputSchema>;
/** An edit: items/prices/discount/fee until shipping (absent: unchanged); the contact any time before delivery. */
export const EditSellerOrderInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: OrderEditReasonSchema,
    items: shopLines.optional(),
    discount: ShopDiscountInputSchema.nullable().optional(),
    shippingFeeMinor: z.number().int().min(0).max(2_000_000_000).optional(),
    contact: DeliveryContactSchema.optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.items !== undefined ||
      input.discount !== undefined ||
      input.shippingFeeMinor !== undefined ||
      input.contact !== undefined,
    {
      message: 'Nothing to change',
    },
  );
export type EditSellerOrderInput = z.infer<typeof EditSellerOrderInputSchema>;
export const SellerOrderEditSchema = z
  .object({
    revision: z.number().int().min(1).max(1000),
    editedAt: IsoTimestampSchema,
    reason: OrderEditReasonSchema,
    previousTotalMinor: TotalSchema,
    totalMinor: TotalSchema,
    /** The items before this edit, to show what was added or removed. */
    previousItems: z
      .array(
        z
          .object({
            offerId: UuidSchema,
            title: CatalogLocalizedTextSchema,
            quantity: z.number().int().min(1).max(99),
            unitPriceMinor: z.number().int().min(1).max(2_000_000_000),
            packSize: z.number().int().min(2).max(MAX_PACK_SIZE).optional(),
            variantLabel: z.string().min(1).max(40).nullish(),
          })
          .strip(),
      )
      .max(50),
  })
  .strict();
export type SellerOrderEdit = z.infer<typeof SellerOrderEditSchema>;

export const SellerOrderSchema = z
  .object({
    /** Created by the shop (absent: placed on Atlas DZ). */
    source: ShopOrderSourceSchema.optional(),
    /** The shop's edits, oldest first (absent: never edited). */
    edits: z.array(SellerOrderEditSchema).max(1000).optional(),
    /** The courier office the shop chose for a pickup order (owner, 2026-12-19). */
    pickupOffice: SellerOrderOfficeSchema.optional(),
    id: UuidSchema,
    /**
     * Orders placed under the client-confirmation rule (2026-12-12): when the client confirmed
     * (`by` CUSTOMER: their link or order page; SELLER: the shop recorded a phone/WhatsApp
     * confirmation), or that they answered « Ce n'est pas moi ». Absent on older orders.
     */
    customerConfirmation: z
      .object({
        confirmedAt: IsoTimestampSchema.nullable(),
        by: z.enum(['CUSTOMER', 'SELLER']).nullable(),
        disowned: z.boolean(),
        /**
         * The shop's own check (owner, 2026-12-18): « Accepter » opens only once it is set. The
         * client's answer alone is a hint. Channel null on records made before the rule.
         */
        shopConfirmedAt: IsoTimestampSchema.nullable().optional(),
        shopChannel: z.enum(['PHONE', 'WHATSAPP']).nullable().optional(),
      })
      .strict()
      .optional(),
    /** The courier the shop chose at acceptance (owner, 2026-12-12). */
    carrier: z
      .object({ choice: CarrierChoiceSchema, label: z.string().min(2).max(80) })
      .strict()
      .optional(),
    /** The shop's phone numbers (1 or 2), for the client on their own order (2026-12-12). */
    sellerPhones: z
      .array(z.string().regex(/^213([5-7][0-9]{8}|[2-4][0-9]{7})$/))
      .max(2)
      .optional(),
    /**
     * The product pages of the order's items now (not part of the snapshot), for the links in
     * the shop's WhatsApp confirmation (owner, 2026-12-19).
     */
    productLinks: z
      .array(
        z
          .object({ productId: UuidSchema, slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/) })
          .strict(),
      )
      .max(50)
      .optional(),
    /** The shop's own WhatsApp now (not part of the order snapshot), for the customer. */
    sellerWhatsapp: z
      .string()
      .regex(/^213[5-7][0-9]{8}$/)
      .optional(),
    orderId: UuidSchema,
    status: SellerOrderStatusSchema,
    version: z.number().int().positive(),
    createdAt: IsoTimestampSchema,
    acceptanceDeadline: IsoTimestampSchema,
    snapshot: SellerOrderSnapshotSchema,
    deliveryContact: DeliveryContactSchema.nullish(),
    dataClass: z.enum(['synthetic', 'live']),
    paymentState: z.enum(['NOT_APPLICABLE_TEST', 'CASH_ON_DELIVERY']),
    delivery: z.enum(['LOCAL_TEST_NO_SHIPMENT', 'SELLER_DELIVERY']),
    shipment: TestShipmentSchema.nullable(),
    /** The courier's last reading, once a parcel was created and read (absent otherwise). */
    courierStatus: OrderCourierStatusSchema.optional(),
    /** The courier office to collect from, when the parcel goes to a stop desk. */
    courierPickup: OrderCourierPickupSchema.optional(),
    rejectionReason: z
      .enum([
        'OUT_OF_STOCK',
        'DELIVERY_UNAVAILABLE',
        'UNABLE_TO_FULFILL',
        'RISKY_CUSTOMER',
        'LEGACY_TEST_REJECTION',
      ])
      .nullable(),
    history: SellerOrderHistorySchema.array().max(1100),
    /** An accepted pre-order: its deposit and where it is on the import list. */
    preorderImport: PreorderImportSchema.optional(),
  })
  .strict();
export const CustomerOrderSchema = z
  .object({
    id: UuidSchema,
    quote: CheckoutQuoteSchema,
    sellerOrders: z.array(SellerOrderSchema).min(1).max(50),
    paymentState: z.enum(['NOT_APPLICABLE_TEST', 'CASH_ON_DELIVERY']),
  })
  .strict();
export const OrderRoutingV1PayloadSchema = z
  .object({
    orderId: UuidSchema,
    sellerOrderId: UuidSchema,
    sellerId: UuidSchema,
    status: SellerOrderStatusSchema,
    dataClass: z.enum(['synthetic', 'live']),
  })
  .strict();
export type CheckoutQuote = z.infer<typeof CheckoutQuoteSchema>;
export type CustomerOrder = z.infer<typeof CustomerOrderSchema>;
export type SellerOrder = z.infer<typeof SellerOrderSchema>;

/** Estimated deposit on preorder items; delivery charges never determine the deposit. */
export function requestedPreorderDepositMinor(
  items: readonly {
    readonly lineSubtotalMinor: number | null;
    readonly preorder?: { readonly depositPercent?: number | null | undefined } | null | undefined;
  }[],
  totalMinor?: number,
): number | null {
  let deposit = 0;
  for (const item of items) {
    if (!item.preorder) continue;
    const percent = item.preorder.depositPercent;
    if (percent == null || item.lineSubtotalMinor === null) return null;
    deposit += (item.lineSubtotalMinor * percent) / 100;
  }
  const rounded = Math.ceil(deposit / 100) * 100;
  return totalMinor === undefined ? rounded : Math.min(rounded, totalMinor);
}

/** Recorded deposits are already paid; collect only the balance on delivery. */
export function remainingToCollectMinor(order: {
  readonly snapshot: { readonly totalMinor: number };
  readonly preorderImport?: { readonly depositMinor: number } | undefined;
}): number {
  return Math.max(0, order.snapshot.totalMinor - (order.preorderImport?.depositMinor ?? 0));
}
export type SellerOrderSnapshot = z.infer<typeof SellerOrderSnapshotSchema>;
export type ProcessSellerOrderInput = z.infer<typeof ProcessSellerOrderInputSchema>;
export type SellerRejectionReason = z.infer<typeof SellerRejectionReasonSchema>;

/** Private notes of the seller's team on one order (never shown to the customer). */
export const SELLER_ORDER_NOTE_KINDS = [
  'NOTE',
  'CALL_NO_ANSWER',
  'CALL_CONFIRMED',
  'CALL_CALLBACK',
  'WHATSAPP_CONFIRMED',
] as const;
/** How the shop checked the order with the client (owner, 2026-12-18). */
export const ShopConfirmationInputSchema = z
  .object({
    channel: z.enum(['PHONE', 'WHATSAPP']),
    note: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type ShopConfirmationInput = z.infer<typeof ShopConfirmationInputSchema>;
export const AddSellerOrderNoteInputSchema = z
  .object({
    kind: z.enum(SELLER_ORDER_NOTE_KINDS),
    body: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .regex(/^[^\p{Cc}\p{Cf}]+$/u)
      .optional(),
  })
  .strict()
  .refine((value) => value.kind !== 'NOTE' || value.body !== undefined, 'A note needs a text');
export const SellerOrderNoteSchema = z
  .object({
    id: UuidSchema,
    kind: z.enum(SELLER_ORDER_NOTE_KINDS),
    body: z.string().nullable(),
    author: z.string().nullable(),
    createdAt: IsoTimestampSchema,
  })
  .strict();
export type SellerOrderNote = z.infer<typeof SellerOrderNoteSchema>;
export type AddSellerOrderNoteInput = z.infer<typeof AddSellerOrderNoteInputSchema>;

export const SellerCouponSchema = z
  .object({
    id: UuidSchema,
    code: CouponCodeSchema,
    /** A code takes a percentage or a fixed amount in dinars off (owner, 2026-12-18). */
    percentOff: z.number().int().min(1).max(90).nullable(),
    amountOffMinor: z.number().int().min(100).max(2_000_000_000).nullable(),
    minSubtotalMinor: z.number().int().min(0).max(2_000_000_000),
    maxUses: z.number().int().min(1).max(100_000).nullable(),
    usedCount: z.number().int().min(0),
    endsAt: IsoTimestampSchema.nullable(),
    active: z.boolean(),
    /** Applied to every customer without a code (owner, 2026-12-11). */
    automatic: z.boolean(),
    createdAt: IsoTimestampSchema,
  })
  .strict();
export const CreateSellerCouponInputSchema = z
  .object({
    /** Required for a code to share; an automatic discount gets one made by the server. */
    code: CouponCodeSchema.optional(),
    automatic: z.boolean().optional(),
    /** Exactly one of the two; an automatic discount is always a percentage. */
    percentOff: z.number().int().min(1).max(90).optional(),
    amountOffMinor: z.number().int().min(100).max(2_000_000_000).optional(),
    minSubtotalMinor: z.number().int().min(0).max(2_000_000_000).optional(),
    maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
    endsAt: IsoTimestampSchema.nullable().optional(),
  })
  .strict()
  .refine((input) => (input.percentOff === undefined) !== (input.amountOffMinor === undefined), {
    message: 'A coupon takes a percentage or an amount off, not both.',
  })
  .refine((input) => !(input.automatic === true && input.amountOffMinor !== undefined), {
    message: 'An automatic discount is a percentage.',
  });
export type SellerCoupon = z.infer<typeof SellerCouponSchema>;
export type CreateSellerCouponInput = z.infer<typeof CreateSellerCouponInputSchema>;

/**
 * The simple steps every screen shows (owner, 2026-12-10): Nouvelle → Acceptée → Expédiée →
 * Livrée, or Problème. The detailed statuses stay underneath for history and rules.
 */
export type SimpleOrderStep = 'NEW' | 'ACCEPTED' | 'SHIPPED' | 'DELIVERED' | 'PROBLEM';
export const SIMPLE_ORDER_STEPS = ['NEW', 'ACCEPTED', 'SHIPPED', 'DELIVERED'] as const;
export function simpleOrderStep(status: z.infer<typeof SellerOrderStatusSchema>): SimpleOrderStep {
  switch (status) {
    case 'AWAITING_SELLER':
      return 'NEW';
    case 'ACCEPTED':
    case 'PREPARING':
      return 'ACCEPTED';
    case 'SHIPPED':
      return 'SHIPPED';
    // Reported by the shop: delivered, the customer confirms receipt.
    case 'DELIVERY_REPORTED':
    case 'DELIVERED':
      return 'DELIVERED';
    default:
      return 'PROBLEM';
  }
}

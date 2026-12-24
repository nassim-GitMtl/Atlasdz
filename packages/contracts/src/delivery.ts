import { z } from 'zod';
import { CatalogLocalizedTextSchema } from './catalog.js';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

export const DeliveryDestinationSchema = z
  .object({
    id: UuidSchema,
    datasetVersionId: UuidSchema,
    code: z.string().min(1).max(24),
    name: CatalogLocalizedTextSchema,
    dataClass: z.enum(['synthetic', 'reference']),
    kind: z.enum(['COMMUNE', 'WILAYA']).optional(),
    wilaya: z
      .object({
        id: UuidSchema,
        code: z.string().regex(/^[0-9]{2}$/),
        name: CatalogLocalizedTextSchema,
      })
      .strict()
      .optional(),
  })
  .strict();
export const CodCollectorSchema = z.enum(['SELLER', 'SELLER_COURIER']);
/** A courier office, as the courier lists it (name and address are never invented). */
export const DeskSchema = z
  .object({
    id: z.string().regex(/^[0-9A-Za-z_-]{1,40}$/),
    name: z.string().min(1).max(120),
    address: z.string().max(300).nullable(),
    communeName: z.string().min(1).max(120),
  })
  .strict();
export type Desk = z.infer<typeof DeskSchema>;
/**
 * The shop's courier offices for the customer's commune (livraison simple, 2026-12-22):
 * COMMUNE = desks in the commune, WILAYA = none there so the wilaya's, NONE = none at all.
 * connected = the shop's Yalidine account answered (false: the shop tells the office).
 */
export const ShopDesksSchema = z
  .object({
    connected: z.boolean(),
    scope: z.enum(['COMMUNE', 'WILAYA', 'NONE']),
    items: z.array(DeskSchema).max(200),
  })
  .strict();
export type ShopDesks = z.infer<typeof ShopDesksSchema>;
/** « Même prix partout »: both fees for every wilaya; null stops office delivery. */
export const SetAllWilayaRatesInputSchema = z
  .object({
    homeFeeMinor: z.number().int().min(0).max(2_000_000_000),
    deskFeeMinor: z.number().int().min(0).max(2_000_000_000).nullable(),
  })
  .strict();
export type SetAllWilayaRatesInput = z.infer<typeof SetAllWilayaRatesInputSchema>;
/** Seller-declared delivery time (days after shipping), shown as the seller's own estimate. */
export const DeliveryDaysSchema = z
  .object({ min: z.number().int().min(1).max(30), max: z.number().int().min(1).max(30) })
  .strict()
  .refine((value) => value.max >= value.min, 'max must not be below min');
export type DeliveryDays = z.infer<typeof DeliveryDaysSchema>;
export const SetSellerDeliveryRateInputSchema = z
  .object({
    expectedVersion: z.number().int().min(0).max(2_147_483_646),
    enabled: z.boolean(),
    shippingFeeMinor: z.number().int().min(0).max(2_000_000_000),
    codCollector: CodCollectorSchema,
    useWilayaRate: z.boolean().optional(),
    /** Omitted keeps the stored value; null clears it. */
    deliveryDays: DeliveryDaysSchema.nullable().optional(),
    /** Wilaya rates only: fee for collection at the courier's office; omitted keeps, null stops. */
    stopDeskFeeMinor: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  })
  .strict();
export const SellerDeliveryRateSchema = z
  .object({
    id: UuidSchema,
    sellerId: UuidSchema,
    destination: DeliveryDestinationSchema,
    version: z.number().int().positive(),
    enabled: z.boolean(),
    shippingFeeMinor: z.number().int().min(0).max(2_000_000_000),
    codCollector: CodCollectorSchema,
    updatedAt: IsoTimestampSchema,
    useWilayaRate: z.boolean().optional(),
    deliveryDays: DeliveryDaysSchema.nullable().optional(),
    /** Present on a wilaya rate that offers stop desk (collection at the courier's office). */
    stopDeskFeeMinor: z.number().int().min(0).max(2_000_000_000).optional(),
  })
  .strict();
/** Home delivery, or collection at the courier's office in the buyer's wilaya (stop desk). */
export const DeliveryModeSchema = z.enum(['HOME', 'STOP_DESK']);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;
export const DeliveryRateChangedV1PayloadSchema = z
  .object({
    sellerId: UuidSchema,
    destinationId: UuidSchema,
    rateId: UuidSchema,
    enabled: z.boolean(),
    dataClass: z.enum(['synthetic', 'reference']),
  })
  .strict();
export type DeliveryDestination = z.infer<typeof DeliveryDestinationSchema>;
export type SellerDeliveryRate = z.infer<typeof SellerDeliveryRateSchema>;
export type SetSellerDeliveryRateInput = z.infer<typeof SetSellerDeliveryRateInputSchema>;

/** Shoppers ask what each seller charges (or whether it delivers) to one commune. */
export const DeliveryFeesQuerySchema = z
  .object({
    destinationId: UuidSchema,
    sellerIds: z
      .string()
      .max(20 * 37)
      .transform((value) => [...new Set(value.split(',').filter(Boolean))])
      .pipe(z.array(UuidSchema).min(1).max(20)),
  })
  .strict();
export const DeliveryFeesSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            sellerId: UuidSchema,
            available: z.boolean(),
            shippingFeeMinor: z.number().int().min(0).max(2_000_000_000).nullable(),
            deliveryDays: DeliveryDaysSchema.nullable().optional(),
            /** Stop desk fee in the destination's wilaya; null when not offered. */
            stopDeskFeeMinor: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
            /** The shop's free shipping, when this destination qualifies (2026-12-12). */
            freeShipping: z
              .object({
                minSubtotalMinor: z.number().int().min(0),
                modes: z.enum(['BOTH', 'HOME', 'DESK']),
                /** DESK, once the amount is reached: what home costs then (home − office price). */
                homeFeeMinor: z.number().int().min(0).max(2_000_000_000).optional(),
              })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export type DeliveryFees = z.infer<typeof DeliveryFeesSchema>;

/**
 * A shop's free shipping (owner, 2026-12-12): « Livraison gratuite dès X DA » on home delivery,
 * office (stop desk) delivery or both. DESK: the office is free and a client who prefers home
 * pays only the difference (owner, 2026-12-24). Everywhere when both lists are empty, else in the
 * chosen wilayas and communes.
 */
export const FreeShippingSchema = z
  .object({
    enabled: z.boolean(),
    minSubtotalMinor: z.number().int().min(0).max(2_000_000_000),
    modes: z.enum(['BOTH', 'HOME', 'DESK']),
    wilayaIds: z.array(UuidSchema).max(69),
    /** Left out when saving: the communes already chosen stay (apps older than 2026-12-24). */
    communeIds: z.array(UuidSchema).max(2000).optional(),
  })
  .strict();
export type FreeShipping = z.infer<typeof FreeShippingSchema>;

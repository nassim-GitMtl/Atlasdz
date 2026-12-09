import { z } from 'zod';

import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/** Couriers a seller can connect (docs/implementation/COURIERS.md). */
export const COURIER_PROVIDERS = ['yalidine', 'ecotrack'] as const;
export const CourierProviderSchema = z.enum(COURIER_PROVIDERS);
export type CourierProvider = z.infer<typeof CourierProviderSchema>;

/** A courier running on EcoTrack has its own subdomain, e.g. `dhd.ecotrack.dz`. */
export const EcotrackHostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$/);

/** The seller's own courier credentials: sent once, stored encrypted, never returned. */
export const ConnectCourierInputSchema = z.discriminatedUnion('provider', [
  z
    .object({
      provider: z.literal('yalidine'),
      apiId: z.string().trim().min(4).max(200),
      token: z.string().trim().min(8).max(500),
      /** The wilaya parcels leave from (two-digit code). */
      fromWilayaCode: z.string().regex(/^[0-9]{2}$/),
    })
    .strict(),
  z
    .object({
      provider: z.literal('ecotrack'),
      host: EcotrackHostSchema,
      token: z.string().trim().min(8).max(500),
    })
    .strict(),
]);
export type ConnectCourierInput = z.infer<typeof ConnectCourierInputSchema>;

/** Import the seller's courier prices, from the wilaya its parcels leave (2-digit number). */
export const StartCourierRateImportInputSchema = z
  .object({
    provider: CourierProviderSchema,
    fromWilaya: z.string().regex(/^(0[1-9]|[1-5][0-9]|6[0-9])$/),
  })
  .strict();

export const CourierAccountSchema = z
  .object({
    provider: CourierProviderSchema,
    host: z.string().max(60).nullable(),
    fromWilayaName: z.string().max(80).nullable(),
    connectedAt: z.iso.datetime(),
  })
  .strict();
export type CourierAccount = z.infer<typeof CourierAccountSchema>;

/** A courier office the customer can collect the parcel from (stop desk). */
export const StopDeskIdSchema = z.string().regex(/^[0-9A-Za-z_-]{1,40}$/);
export const CourierStopDeskSchema = z
  .object({
    id: StopDeskIdSchema,
    name: z.string().min(1).max(120),
    address: z.string().max(300).nullable(),
    communeName: z.string().min(1).max(80),
  })
  .strict();
export type CourierStopDesk = z.infer<typeof CourierStopDeskSchema>;

export const CreateCourierParcelInputSchema = z
  .object({
    provider: CourierProviderSchema,
    /** Only when the customer agreed to collect at this office (Yalidine). */
    stopDeskId: StopDeskIdSchema.optional(),
  })
  .strict();

/** Where the customer collects a stop-desk parcel (shown on the order). */
export const OrderCourierPickupSchema = z
  .object({
    provider: CourierProviderSchema,
    name: z.string().min(1).max(120),
    address: z.string().max(300).nullable(),
  })
  .strict();
export type OrderCourierPickup = z.infer<typeof OrderCourierPickupSchema>;

/** Where a parcel is, from the courier's own status (OTHER: shown in the courier's words). */
export const COURIER_STAGES = [
  'PENDING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'ATTEMPT_FAILED',
  'DELIVERED',
  'RETURNING',
  'RETURNED',
  'CANCELLED',
  'OTHER',
] as const;
export const CourierStageSchema = z.enum(COURIER_STAGES);
export type CourierStage = z.infer<typeof CourierStageSchema>;

/** Stage names for buyer and seller (same words in the shop, Seller Center and app). */
export const COURIER_STAGE_LABELS: Readonly<
  Record<CourierStage, { readonly fr: string; readonly ar: string; readonly en: string }>
> = {
  PENDING: {
    fr: 'Colis enregistré chez le transporteur',
    ar: 'الطرد مسجَّل لدى شركة التوصيل',
    en: 'Parcel registered with the courier',
  },
  IN_TRANSIT: { fr: 'En transit', ar: 'في الطريق', en: 'In transit' },
  OUT_FOR_DELIVERY: { fr: 'En cours de livraison', ar: 'قيد التوصيل', en: 'Out for delivery' },
  ATTEMPT_FAILED: {
    fr: 'Tentative de livraison échouée',
    ar: 'تعذّرت محاولة التوصيل',
    en: 'Delivery attempt failed',
  },
  DELIVERED: { fr: 'Livré', ar: 'تم التوصيل', en: 'Delivered' },
  RETURNING: { fr: 'Retour en cours', ar: 'قيد الإرجاع', en: 'Being returned' },
  RETURNED: { fr: 'Retourné au vendeur', ar: 'أُعيد إلى البائع', en: 'Returned to the seller' },
  CANCELLED: {
    fr: 'Annulé chez le transporteur',
    ar: 'أُلغي لدى شركة التوصيل',
    en: 'Cancelled at the courier',
  },
  OTHER: { fr: 'Suivi du transporteur', ar: 'تتبع شركة التوصيل', en: 'Courier tracking' },
};

/** The courier's last reading, as shown on the order (buyer and seller). */
export const OrderCourierStatusSchema = z
  .object({
    provider: CourierProviderSchema,
    stage: CourierStageSchema,
    /** The courier's own wording. */
    status: z.string().min(1).max(120),
    readAt: z.iso.datetime(),
  })
  .strict();
export type OrderCourierStatus = z.infer<typeof OrderCourierStatusSchema>;

/** The parcel created at the courier for one seller order. */
export const CourierParcelSchema = z
  .object({
    sellerOrderId: UuidSchema,
    provider: CourierProviderSchema,
    tracking: z.string().min(1).max(80),
    labelUrl: z.string().max(500).nullable(),
    stopDesk: z
      .object({ name: z.string().min(1).max(120), address: z.string().max(300).nullable() })
      .strict()
      .nullable(),
    /** The courier's own wording, as last read. */
    status: z.string().max(120).nullable(),
    stage: CourierStageSchema.nullable(),
    statusReadAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type CourierParcel = z.infer<typeof CourierParcelSchema>;

// Atlas DZ's own courier accounts: customers choose the courier (canvas MoS7GT6tssXtYbMmMePeVo).
export const PlatformCourierProviderSchema = z.enum(['yalidine', 'guepex', 'ecotrack']);
export const ConnectPlatformCourierInputSchema = z
  .object({
    provider: PlatformCourierProviderSchema,
    name: z.string().trim().min(2).max(60),
    host: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$/)
      .optional(),
    apiId: z.string().trim().min(1).max(200).optional(),
    token: z.string().trim().min(8).max(400),
  })
  .strict();
export const UpdatePlatformCourierInputSchema = z
  .object({ enabled: z.boolean().optional(), name: z.string().trim().min(2).max(60).optional() })
  .strict();
export const DeliveryFeeSettingsSchema = z
  .object({
    feeMinor: z.number().int().min(0).max(10_000_000),
    feeBps: z.number().int().min(0).max(5000),
    roundToMinor: z.union([
      z.literal(0),
      z.literal(100),
      z.literal(1000),
      z.literal(5000),
      z.literal(10000),
    ]),
    staleDays: z.number().int().min(1).max(60),
  })
  .strict();
export type DeliveryFeeSettings = z.infer<typeof DeliveryFeeSettingsSchema>;
export const PlatformCouriersSchema = z
  .object({
    accounts: z.array(
      z
        .object({
          id: UuidSchema,
          provider: PlatformCourierProviderSchema,
          host: z.string().nullable(),
          name: z.string(),
          enabled: z.boolean(),
          status: z.enum(['NEW', 'OK', 'FAILED']),
          failure: z.string().nullable(),
          reading: z.boolean(),
          syncedAt: IsoTimestampSchema.nullable(),
          connectedAt: IsoTimestampSchema,
          communes: z.number().int(),
          wilayas: z.number().int(),
          desks: z.number().int(),
        })
        .strict(),
    ),
    fees: DeliveryFeeSettingsSchema,
    /** Wilayas where approved shops hand over parcels (prices are read from each). */
    pickupWilayas: z.number().int(),
  })
  .strict();
export type PlatformCouriers = z.infer<typeof PlatformCouriersSchema>;
export const CourierPriceGridSchema = z
  .object({
    fees: DeliveryFeeSettingsSchema,
    couriers: z.array(
      z.object({ id: UuidSchema, name: z.string(), offices: z.boolean() }).strict(),
    ),
    communes: z.array(
      z
        .object({
          id: UuidSchema,
          name: z.string(),
          prices: z.array(
            z
              .object({
                accountId: UuidSchema,
                homeMinor: z.number().int().nullable(),
                deskMinor: z.number().int().nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();
export type CourierPriceGrid = z.infer<typeof CourierPriceGridSchema>;
export const DeliveryOptionSchema = z
  .object({
    accountId: UuidSchema,
    courier: z.string(),
    mode: z.enum(['HOME', 'DESK']),
    priceMinor: z.number().int().min(0),
    courierMinor: z.number().int().min(0),
    feeMinor: z.number().int().min(0),
  })
  .strict();
export type DeliveryOption = z.infer<typeof DeliveryOptionSchema>;
/** Per shop of the cart: the couriers that reach the customer's commune. */
export const DeliveryOptionsSchema = z
  .object({ sellers: z.record(UuidSchema, z.array(DeliveryOptionSchema).max(20)) })
  .strict();
export type DeliveryOptions = z.infer<typeof DeliveryOptionsSchema>;
export const CourierDeskListSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: z.string(),
            name: z.string(),
            address: z.string().nullable(),
            communeName: z.string().nullable(),
            inCommune: z.boolean(),
          })
          .strict(),
      )
      .max(300),
  })
  .strict();
export type CourierDeskList = z.infer<typeof CourierDeskListSchema>;

/** The 58 wilayas as couriers number them (before the 2026 reform), official French names. */
export const COURIER_WILAYAS: readonly string[] = [
  'Adrar',
  'Chlef',
  'Laghouat',
  'Oum El Bouaghi',
  'Batna',
  'Béjaïa',
  'Biskra',
  'Béchar',
  'Blida',
  'Bouira',
  'Tamanrasset',
  'Tébessa',
  'Tlemcen',
  'Tiaret',
  'Tizi Ouzou',
  'Alger',
  'Djelfa',
  'Jijel',
  'Sétif',
  'Saïda',
  'Skikda',
  'Sidi Bel Abbès',
  'Annaba',
  'Guelma',
  'Constantine',
  'Médéa',
  'Mostaganem',
  "M'Sila",
  'Mascara',
  'Ouargla',
  'Oran',
  'El Bayadh',
  'Illizi',
  'Bordj Bou Arréridj',
  'Boumerdès',
  'El Tarf',
  'Tindouf',
  'Tissemsilt',
  'El Oued',
  'Khenchela',
  'Souk Ahras',
  'Tipaza',
  'Mila',
  'Aïn Defla',
  'Naâma',
  'Aïn Témouchent',
  'Ghardaïa',
  'Relizane',
  'Timimoun',
  'Bordj Badji Mokhtar',
  'Ouled Djellal',
  'Béni Abbès',
  'In Salah',
  'In Guezzam',
  'Touggourt',
  'Djanet',
  "El M'Ghair",
  'El Meniaa',
];

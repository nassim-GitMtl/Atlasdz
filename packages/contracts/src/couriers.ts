import { z } from 'zod';

import { UuidSchema } from './primitives.js';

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

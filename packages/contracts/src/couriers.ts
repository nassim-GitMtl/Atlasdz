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

export const CourierAccountSchema = z
  .object({
    provider: CourierProviderSchema,
    host: z.string().max(60).nullable(),
    fromWilayaName: z.string().max(80).nullable(),
    connectedAt: z.iso.datetime(),
  })
  .strict();
export type CourierAccount = z.infer<typeof CourierAccountSchema>;

export const CreateCourierParcelInputSchema = z
  .object({ provider: CourierProviderSchema })
  .strict();

/** The parcel created at the courier for one seller order. */
export const CourierParcelSchema = z
  .object({
    sellerOrderId: UuidSchema,
    provider: CourierProviderSchema,
    tracking: z.string().min(1).max(80),
    labelUrl: z.string().max(500).nullable(),
    /** The courier's own wording, as last read. */
    status: z.string().max(120).nullable(),
    statusReadAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type CourierParcel = z.infer<typeof CourierParcelSchema>;

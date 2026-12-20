import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Micro-importation (decree 25-170, owner 2026-12-20): the shop's auto-entrepreneur card, NIF,
 * ministry authorisation and BEA account, checked by staff before the "verified" badge.
 */
export const MicroImportStatusSchema = z.enum(['NONE', 'DRAFT', 'PENDING', 'VERIFIED', 'REFUSED']);
export type MicroImportStatus = z.infer<typeof MicroImportStatusSchema>;

export const MicroImportDetailsSchema = z
  .object({
    cardNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9/ .-]{4,40}$/),
    taxId: z
      .string()
      .trim()
      .regex(/^[0-9]{15,20}$/),
    authorisation: z.string().trim().min(3).max(60),
    beaLast4: z
      .string()
      .trim()
      .regex(/^[0-9]{4}$/),
  })
  .strict();
export type MicroImportDetails = z.infer<typeof MicroImportDetailsSchema>;

export const MicroImportProfileSchema = z
  .object({
    status: MicroImportStatusSchema,
    cardNumber: z.string().max(40).nullable(),
    taxId: z.string().max(20).nullable(),
    authorisation: z.string().max(60).nullable(),
    beaLast4: z.string().max(4).nullable(),
    hasPhoto: z.boolean(),
    reason: z.string().max(500).nullable(),
    submittedAt: IsoTimestampSchema.nullable(),
    decidedAt: IsoTimestampSchema.nullable(),
  })
  .strict();
export type MicroImportProfile = z.infer<typeof MicroImportProfileSchema>;

export const AdminMicroImportProfileSchema = MicroImportProfileSchema.extend({
  sellerId: UuidSchema,
  name: z.string().max(160),
  slug: z.string().max(200),
}).strict();
export type AdminMicroImportProfile = z.infer<typeof AdminMicroImportProfileSchema>;
export const AdminMicroImportProfileListSchema = z
  .object({ items: z.array(AdminMicroImportProfileSchema).max(200) })
  .strict();

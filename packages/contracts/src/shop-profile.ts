import { z } from 'zod';
import { SellerLogoUrlSchema } from './catalog.js';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Shops change their name, descriptions and logo; customers see the change only once staff
 * approve it (the shop page keeps the current version meanwhile).
 */
const Description = z
  .object({
    fr: z.string().trim().min(1).max(8000),
    ar: z.string().trim().min(1).max(8000),
    en: z.string().trim().min(1).max(8000).optional(),
  })
  .strict();
/** What the shop shows now: empty descriptions only while a new shop waits for approval. */
const CurrentDescription = z
  .object({
    fr: z.string().max(8000),
    ar: z.string().max(8000),
    en: z.string().max(8000).optional(),
  })
  .strict();
const Profile = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: CurrentDescription,
    logoUrl: SellerLogoUrlSchema.nullable(),
  })
  .strict();

export const SubmitShopProfileInputSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: Description,
    /** Ask staff to take the logo off (a new logo is uploaded separately). */
    removeLogo: z.boolean().optional(),
  })
  .strict();
export type SubmitShopProfileInput = z.infer<typeof SubmitShopProfileInputSchema>;

export const ShopProfileSchema = z
  .object({
    /** What customers see now. */
    current: Profile,
    /** Waiting for staff: the proposed version (null: nothing waiting). */
    pending: Profile.extend({
      id: UuidSchema,
      logoAction: z.enum(['KEEP', 'REPLACE', 'REMOVE']),
      submittedAt: IsoTimestampSchema,
    })
      .strict()
      .nullable(),
    /** The latest decision, shown until the next submission. */
    last: z
      .object({
        status: z.enum(['APPROVED', 'REFUSED', 'CANCELLED']),
        reason: z.string().nullable(),
        decidedAt: IsoTimestampSchema,
      })
      .strict()
      .nullable(),
  })
  .strict();
export type ShopProfile = z.infer<typeof ShopProfileSchema>;

export const AdminProfileChangeSchema = z
  .object({
    id: UuidSchema,
    sellerId: UuidSchema,
    sellerSlug: z.string(),
    submittedAt: IsoTimestampSchema,
    current: Profile,
    proposed: Profile,
    logoAction: z.enum(['KEEP', 'REPLACE', 'REMOVE']),
  })
  .strict();
export const AdminProfileChangeListSchema = z
  .object({ items: z.array(AdminProfileChangeSchema).max(200) })
  .strict();
export type AdminProfileChange = z.infer<typeof AdminProfileChangeSchema>;
export const RefuseProfileChangeInputSchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict();

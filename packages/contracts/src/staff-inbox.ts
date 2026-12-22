import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * The Atlas DZ team's work feed (approved 2026-12-10): every item waiting for the team, newest
 * first, limited to what the member's role can see. An item leaves once handled.
 */
export const StaffInboxTypeSchema = z.enum([
  'SELLER',
  'PROFILE',
  'PRODUCT',
  'OFFER',
  'PLAN',
  'REPORT',
  'CONTENT',
  'ESCALATION',
  'LATE_ORDER',
  'SHOP_TICKET',
]);
export type StaffInboxType = z.infer<typeof StaffInboxTypeSchema>;
export const StaffInboxGroupSchema = z.enum(['APPROVAL', 'SUPPORT']);
export const STAFF_INBOX_GROUPS = {
  APPROVAL: ['SELLER', 'PROFILE', 'PRODUCT', 'OFFER', 'PLAN'],
  SUPPORT: ['REPORT', 'CONTENT', 'ESCALATION', 'LATE_ORDER', 'SHOP_TICKET'],
} as const satisfies Record<z.infer<typeof StaffInboxGroupSchema>, readonly StaffInboxType[]>;

const Text = z.object({ fr: z.string(), ar: z.string(), en: z.string().optional() });

export const StaffInboxItemSchema = z.object({
  type: StaffInboxTypeSchema,
  id: UuidSchema,
  /** When it started waiting. */
  at: IsoTimestampSchema,
  /** The shop concerned, if any. */
  sellerName: z.string().nullable(),
  /** The product (product, offer, report), localized. */
  title: Text.nullable(),
  /** A code saying why: report reason, content kind, help category. */
  reason: z.string().nullable(),
  /** Several reports on one product. */
  count: z.number().int().positive().nullable(),
  amountMinor: z.number().int().nonnegative().nullable(),
});
export type StaffInboxItem = z.infer<typeof StaffInboxItemSchema>;
export const StaffInboxSchema = z.object({
  items: StaffInboxItemSchema.array().max(100),
  /** All waiting items the member can see (the bell's number). */
  total: z.number().int().nonnegative(),
});
export type StaffInbox = z.infer<typeof StaffInboxSchema>;

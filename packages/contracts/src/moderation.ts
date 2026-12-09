import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Report and block (App Store guideline 1.2). Customers report what other people wrote and
 * hide authors or shops for themselves; staff keep or remove reported content within 24 h.
 */
export const ContentKindSchema = z.enum(['REVIEW', 'QUESTION', 'ANSWER', 'SELLER']);
export type ContentKind = z.infer<typeof ContentKindSchema>;
export const ContentReasonSchema = z.enum(['OFFENSIVE', 'FAKE', 'PRIVATE_INFO', 'SCAM', 'OTHER']);
export type ContentReason = z.infer<typeof ContentReasonSchema>;

export const ReportContentInputSchema = z
  .object({
    kind: ContentKindSchema,
    targetId: UuidSchema,
    reason: ContentReasonSchema,
    details: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type ReportContentInput = z.infer<typeof ReportContentInputSchema>;

/** Block a shop, or hide everything the author of a review or question writes. */
export const BlockInputSchema = z
  .object({
    kind: z.enum(['SELLER', 'REVIEW_AUTHOR', 'QUESTION_AUTHOR']),
    targetId: UuidSchema,
  })
  .strict();
export type BlockInput = z.infer<typeof BlockInputSchema>;

/** What this customer does not see: blocked shops, hidden authors, and items it reported. */
export const HiddenContentSchema = z
  .object({
    sellers: z
      .array(
        z
          .object({
            blockId: UuidSchema,
            sellerId: UuidSchema,
            name: z.string(),
            createdAt: IsoTimestampSchema,
          })
          .strict(),
      )
      .max(500),
    authors: z
      .array(
        z
          .object({
            blockId: UuidSchema,
            /** Hidden from one of their reviews or questions; `label` is that product. */
            source: z.enum(['REVIEW', 'QUESTION']),
            label: z.string(),
            createdAt: IsoTimestampSchema,
          })
          .strict(),
      )
      .max(500),
    hidden: z
      .object({
        reviews: z.array(UuidSchema).max(5000),
        questions: z.array(UuidSchema).max(5000),
        answers: z.array(UuidSchema).max(5000),
      })
      .strict(),
    reports: z
      .array(
        z
          .object({
            kind: ContentKindSchema,
            label: z.string(),
            status: z.enum(['OPEN', 'KEPT', 'REMOVED']),
            createdAt: IsoTimestampSchema,
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export type HiddenContent = z.infer<typeof HiddenContentSchema>;

/** One reported item in the staff queue (reports on it grouped). */
export const AdminContentReportSchema = z
  .object({
    kind: ContentKindSchema,
    targetId: UuidSchema,
    /** Where it is: the product title, or the shop's name. */
    context: z.string(),
    /** The reported text (empty for a shop). */
    text: z.string(),
    reason: ContentReasonSchema,
    details: z.array(z.string()).max(5),
    reports: z.number().int().positive(),
    firstReportedAt: IsoTimestampSchema,
    status: z.enum(['OPEN', 'KEPT', 'REMOVED']),
    /** The author's earlier content staff removed (repeat offenders). */
    authorRemovals: z.number().int().min(0),
    productSlug: z.string().nullable(),
    sellerId: UuidSchema.nullable(),
  })
  .strict();
export const AdminContentReportListSchema = z
  .object({ items: z.array(AdminContentReportSchema).max(200) })
  .strict();
export type AdminContentReport = z.infer<typeof AdminContentReportSchema>;

export const DecideContentInputSchema = z
  .object({ kind: ContentKindSchema, targetId: UuidSchema, decision: z.enum(['KEEP', 'REMOVE']) })
  .strict();
export type DecideContentInput = z.infer<typeof DecideContentInputSchema>;

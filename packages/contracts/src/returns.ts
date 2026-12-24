import { z } from 'zod';
import { CatalogLocalizedTextSchema } from './catalog.js';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/** Why a parcel was not delivered (owner, 2026-12-24). */
export const FailureReasonSchema = z.enum([
  'REFUSED',
  'UNREACHABLE',
  'WRONG_ADDRESS',
  'CARRIER',
  'OTHER',
]);
export type FailureReason = z.infer<typeof FailureReasonSchema>;
export const FAILURE_REASONS = FailureReasonSchema.options;
/** The reason as kept in the order's history (« FAILED_REFUSED »), which the customer reads. */
export const failureHistoryReason = (reason: FailureReason) => `FAILED_${reason}`;
export function failureReasonOf(
  history: readonly { readonly status: string; readonly reason: string }[],
): FailureReason | null {
  const failed = [...history].reverse().find((entry) => entry.status === 'DELIVERY_FAILED');
  const parsed = FailureReasonSchema.safeParse(failed?.reason.replace(/^FAILED_/, ''));
  return parsed.success ? parsed.data : null;
}
export const FAILURE_LABELS: Record<
  FailureReason,
  { readonly fr: string; readonly ar: string; readonly en: string }
> = {
  REFUSED: { fr: 'Colis refusé', ar: 'رُفض الطرد', en: 'Parcel refused' },
  UNREACHABLE: {
    fr: 'Client injoignable ou absent',
    ar: 'تعذر الوصول إلى الزبون أو كان غائبًا',
    en: 'Customer unreachable or absent',
  },
  WRONG_ADDRESS: { fr: 'Adresse incorrecte', ar: 'عنوان غير صحيح', en: 'Wrong address' },
  CARRIER: {
    fr: 'Problème du transporteur',
    ar: 'مشكلة لدى شركة التوصيل',
    en: 'Carrier problem',
  },
  OTHER: { fr: 'Autre raison', ar: 'سبب آخر', en: 'Another reason' },
};

/** A parcel still not back after this many days needs a claim to the carrier. */
export const RETURN_LATE_DAYS = 10;
export const ReturnStageSchema = z.enum(['RETURNING', 'RECEIVED', 'LOST']);
export type ReturnStage = z.infer<typeof ReturnStageSchema>;
export const ParcelReturnSchema = z.object({
  sellerOrderId: UuidSchema,
  stage: ReturnStageSchema,
  reason: FailureReasonSchema,
  openedAt: IsoTimestampSchema,
  closedAt: IsoTimestampSchema.nullable(),
  late: z.boolean(),
  /** What the carrier charged the shop for the return; null: not said. */
  feeMinor: z.number().int().nonnegative().nullable(),
  /** What the shop last paid this carrier for a return, to save typing; null: never. */
  suggestedFeeMinor: z.number().int().nonnegative().nullable(),
  note: z.string().nullable(),
  /** Pieces sent, and those put back in stock once received. */
  items: z.array(
    z.object({
      offerId: UuidSchema,
      title: CatalogLocalizedTextSchema,
      variantLabel: z.string().nullable(),
      sent: z.number().int().positive(),
      restocked: z.number().int().nonnegative().nullable(),
    }),
  ),
  customer: z.string().nullable(),
  carrier: z.string().nullable(),
  trackingReference: z.string().nullable(),
  totalMinor: z.number().int().nonnegative(),
  /** The deposit the customer paid the shop on a pre-order; null without one. */
  depositMinor: z.number().int().nonnegative().nullable(),
  seller: z.object({ id: UuidSchema, name: z.string() }),
});
export type ParcelReturn = z.infer<typeof ParcelReturnSchema>;
export const ReturnTotalsSchema = z.object({
  returning: z.number().int().nonnegative(),
  late: z.number().int().nonnegative(),
  received: z.number().int().nonnegative(),
  lost: z.number().int().nonnegative(),
  /** Return fees noted over the last 30 days. */
  fees30dMinor: z.number().int().nonnegative(),
});
export const ParcelReturnListSchema = z.object({
  items: z.array(ParcelReturnSchema),
  totals: ReturnTotalsSchema,
});
export type ParcelReturnList = z.infer<typeof ParcelReturnListSchema>;
export const ReturnViewSchema = z.enum(['RETURNING', 'LATE', 'RECEIVED', 'LOST']);
export type ReturnView = z.infer<typeof ReturnViewSchema>;

const Note = z.string().trim().min(1).max(300).optional();
/**
 * « Colis récupéré »: the shop says what it paid for the return (0: nothing), then the pieces in
 * good condition go back in stock. Every piece sent is counted.
 */
export const ReceiveReturnInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({ offerId: UuidSchema, restocked: z.number().int().min(0).max(1_000_000) })
          .strict(),
      )
      .min(1)
      .max(100),
    feeMinor: z.number().int().min(0).max(100_000_000),
    note: Note,
  })
  .strict();
export type ReceiveReturnInput = z.infer<typeof ReceiveReturnInputSchema>;
/** « Colis perdu »: nothing goes back; it can still be received later if it is found. */
export const LostReturnInputSchema = z
  .object({ feeMinor: z.number().int().min(0).max(100_000_000).optional(), note: Note })
  .strict();
export type LostReturnInput = z.infer<typeof LostReturnInputSchema>;

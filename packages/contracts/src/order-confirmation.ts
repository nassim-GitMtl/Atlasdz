import { z } from 'zod';

import { IsoTimestampSchema } from './primitives.js';

/** `<order id>.<signature>`: the buyer's confirmation link reference. */
export const OrderConfirmationRefSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{22}$/);

export const OrderConfirmationAnswerSchema = z.enum(['CONFIRMED', 'DISOWNED']);
export type OrderConfirmationAnswer = z.infer<typeof OrderConfirmationAnswerSchema>;

/** What the link shows, without signing in: no address, phone or item details. */
export const OrderConfirmationViewSchema = z
  .object({
    placedAt: IsoTimestampSchema,
    totalMinor: z.number().int().min(0).max(10_100_000_000_000),
    sellerNames: z.array(z.string().min(1).max(160)).min(1).max(50),
    /** The first answer is final. */
    answer: OrderConfirmationAnswerSchema.nullable(),
    answeredAt: IsoTimestampSchema.nullable(),
  })
  .strict();
export type OrderConfirmationView = z.infer<typeof OrderConfirmationViewSchema>;

export const AnswerOrderConfirmationInputSchema = z
  .object({ answer: OrderConfirmationAnswerSchema })
  .strict();

/** The buyer's answer as the seller sees it (null: link not sent, e.g. older orders). */
export const BuyerConfirmationSchema = z
  .object({
    answer: OrderConfirmationAnswerSchema.nullable(),
    answeredAt: IsoTimestampSchema.nullable(),
    smsSent: z.boolean(),
  })
  .strict();
export type BuyerConfirmation = z.infer<typeof BuyerConfirmationSchema>;

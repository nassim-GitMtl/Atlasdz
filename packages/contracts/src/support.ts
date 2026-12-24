import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

export const SupportCategorySchema = z.enum(['RETURN_REQUEST', 'DELIVERY_ISSUE', 'OTHER']);
export const SupportStatusSchema = z.enum(['OPEN', 'WAITING_CUSTOMER', 'ESCALATED', 'RESOLVED']);
export const SupportCursorSchema = z
  .object({ createdAt: IsoTimestampSchema, id: UuidSchema })
  .strict();
export const SupportListQuerySchema = z
  .object({
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(512)
      .optional(),
  })
  .strict();
export const SupportPageQuerySchema = z
  .object({ beforeVersion: z.coerce.number().int().min(1).max(2_147_483_647).optional() })
  .strict();
export type SupportCursor = z.infer<typeof SupportCursorSchema>;
// Order messages (2026-12-10): one character is enough ("Merci", "OK").
export const SupportBodySchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) =>
      [...value].length >= 1 &&
      !/[\p{Cf}\p{Zl}\p{Zp}]/u.test(value) &&
      [...value].every(
        (character) => character === '\n' || character === '\t' || !/\p{Cc}/u.test(character),
      ),
    'Unsupported text or control characters',
  );
export const CreateSupportCaseInputSchema = z
  .object({ sellerOrderId: UuidSchema, category: SupportCategorySchema, body: SupportBodySchema })
  .strict();
export const SupportActionInputSchema = z
  .object({
    requestId: UuidSchema,
    expectedVersion: z.number().int().min(1).max(2_147_483_646),
    action: z.enum(['REPLY', 'ESCALATE', 'CONFIRM_RESOLUTION', 'STAFF_RESOLVE']),
    body: SupportBodySchema,
  })
  .strict();
export const SupportCaseSchema = z
  .object({
    id: UuidSchema,
    sellerOrderId: UuidSchema,
    orderId: UuidSchema,
    sellerName: z.string().max(160),
    category: SupportCategorySchema,
    status: SupportStatusSchema,
    version: z.number().int().positive(),
    createdAt: IsoTimestampSchema,
    updatedAt: IsoTimestampSchema,
  })
  .strict();
export const SupportMessageSchema = z
  .object({
    version: z.number().int().positive(),
    attribution: z.enum(['CUSTOMER', 'SELLER', 'STAFF']),
    action: z.enum(['OPEN', 'REPLY', 'ESCALATE', 'CONFIRM_RESOLUTION', 'STAFF_RESOLVE']),
    body: SupportBodySchema,
    createdAt: IsoTimestampSchema,
  })
  .strict();
export const SupportDetailSchema = z
  .object({
    case: SupportCaseSchema,
    messages: SupportMessageSchema.array().max(50),
    nextBeforeVersion: z.number().int().positive().nullable(),
  })
  .strict();
export const SupportListSchema = z
  .object({ items: SupportCaseSchema.array().max(50), nextCursor: z.string().max(512).nullable() })
  .strict();
export const SupportChangedV1PayloadSchema = z
  .object({
    caseId: UuidSchema,
    sellerOrderId: UuidSchema,
    status: SupportStatusSchema,
  })
  .strict();
/** Order messages (2026-12-10): write on an order's thread (created on the first message). */
export const SendOrderMessageInputSchema = z
  .object({ requestId: UuidSchema, body: SupportBodySchema })
  .strict();
export type SendOrderMessageInput = z.infer<typeof SendOrderMessageInputSchema>;
/** One thread of the inbox: the order's shop, the last message, unread for this reader. */
export const MessageThreadSchema = z
  .object({
    case: SupportCaseSchema,
    last: z
      .object({
        attribution: z.enum(['CUSTOMER', 'SELLER', 'STAFF']),
        body: z.string().max(2000),
        createdAt: IsoTimestampSchema,
      })
      .strict(),
    unread: z.boolean(),
  })
  .strict();
export const MessageInboxSchema = z
  .object({ items: MessageThreadSchema.array().max(100), unread: z.number().int().nonnegative() })
  .strict();
export type MessageThread = z.infer<typeof MessageThreadSchema>;
export type MessageInbox = z.infer<typeof MessageInboxSchema>;
export type SupportCase = z.infer<typeof SupportCaseSchema>;
export type SupportDetail = z.infer<typeof SupportDetailSchema>;
export type CreateSupportCaseInput = z.infer<typeof CreateSupportCaseInputSchema>;
export type SupportActionInput = z.infer<typeof SupportActionInputSchema>;

/** « À répondre » (owner, 2026-12-23): customer conversations the shop neither answered nor closed. */
export const SellerMessageKindSchema = z.enum(['ORDER', 'SHOP']);
export const SellerWaitingMessageSchema = z.object({
  kind: SellerMessageKindSchema,
  threadId: UuidSchema,
  sellerOrderId: UuidSchema.nullable(),
  name: z.string().nullable(),
  product: z.object({ fr: z.string(), ar: z.string() }).nullable(),
  body: z.string(),
  at: z.iso.datetime({ offset: true }),
});
export type SellerWaitingMessage = z.infer<typeof SellerWaitingMessageSchema>;
export const SellerWaitingMessagesSchema = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(SellerWaitingMessageSchema),
  /** Conversations the shop closed, with nothing new since; absent on an older API. */
  closed: z.array(UuidSchema).optional(),
});
export type SellerWaitingMessages = z.infer<typeof SellerWaitingMessagesSchema>;
export const CloseSellerMessageInputSchema = z.object({
  /** QUESTION: a public question on a product, closed without an answer. */
  kind: z.enum(['ORDER', 'SHOP', 'QUESTION']),
  threadId: UuidSchema,
  /** Time of the last message the shop saw; a later one keeps the conversation open. */
  at: z.iso.datetime({ offset: true }).optional(),
});

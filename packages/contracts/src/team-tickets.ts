import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Shop ↔ Atlas team channel (owner, 2026-12-22): requests on a topic with a chat. OPEN waits for
 * the team, ANSWERED for the shop; CLOSED is done (a new message reopens it).
 */
export const TeamTicketTopicSchema = z.enum([
  'ACCOUNT',
  'PRODUCTS',
  'ORDERS',
  'PAYMENTS',
  'PROBLEM',
  'OTHER',
]);
export type TeamTicketTopic = z.infer<typeof TeamTicketTopicSchema>;
export const TeamTicketStatusSchema = z.enum(['OPEN', 'ANSWERED', 'CLOSED']);
export type TeamTicketStatus = z.infer<typeof TeamTicketStatusSchema>;
export const TeamTicketAuthorSchema = z.enum(['SELLER', 'STAFF']);

const TeamMediaUrlSchema = z
  .string()
  .regex(/^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/);
const MessageText = z.string().trim().min(1).max(2000);

export const TeamTicketSchema = z
  .object({
    id: UuidSchema,
    shop: z.object({ id: UuidSchema, name: z.string(), slug: z.string() }).strict(),
    topic: TeamTicketTopicSchema,
    subject: z.string(),
    status: TeamTicketStatusSchema,
    startedBy: TeamTicketAuthorSchema,
    createdAt: IsoTimestampSchema,
    updatedAt: IsoTimestampSchema,
    /** The latest message (its first words; a photo alone has no body). */
    last: z
      .object({
        body: z.string().nullable(),
        author: TeamTicketAuthorSchema,
        photo: z.boolean(),
      })
      .strict()
      .nullable(),
    /** The other side wrote since the reader last opened it. */
    unread: z.boolean(),
  })
  .strict();
export type TeamTicket = z.infer<typeof TeamTicketSchema>;

export const TeamTicketMessageSchema = z
  .object({
    id: UuidSchema,
    author: TeamTicketAuthorSchema,
    mine: z.boolean(),
    body: z.string().nullable(),
    imageUrl: TeamMediaUrlSchema.nullable(),
    createdAt: IsoTimestampSchema,
  })
  .strict();
export type TeamTicketMessage = z.infer<typeof TeamTicketMessageSchema>;

export const TeamTicketDetailSchema = TeamTicketSchema.extend({
  messages: z.array(TeamTicketMessageSchema).max(500),
}).strict();
export type TeamTicketDetail = z.infer<typeof TeamTicketDetailSchema>;

export const TeamTicketListSchema = z
  .object({
    items: z.array(TeamTicketSchema).max(200),
    /** Requests with an unread message, for the menu badge. */
    unread: z.number().int().min(0),
  })
  .strict();
export type TeamTicketList = z.infer<typeof TeamTicketListSchema>;

export const CreateTeamTicketInputSchema = z
  .object({
    topic: TeamTicketTopicSchema,
    subject: z.string().trim().min(3).max(120),
    body: MessageText,
  })
  .strict();
export type CreateTeamTicketInput = z.infer<typeof CreateTeamTicketInputSchema>;
/** The team writes first to a shop. */
export const StaffCreateTeamTicketInputSchema = CreateTeamTicketInputSchema.extend({
  sellerId: UuidSchema,
}).strict();
export type StaffCreateTeamTicketInput = z.infer<typeof StaffCreateTeamTicketInputSchema>;
export const TeamTicketMessageInputSchema = z.object({ body: MessageText }).strict();
export type TeamTicketMessageInput = z.infer<typeof TeamTicketMessageInputSchema>;

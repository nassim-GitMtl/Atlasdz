import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';
import { SellerOrderStatusSchema } from './orders.js';

/** What a notification is about, from the order status it records. */
export const NotificationKindSchema = z.enum(['NEW', 'CANCELLED', 'DELIVERY', 'PROGRESS']);
export type NotificationKind = z.infer<typeof NotificationKindSchema>;
export const NOTIFICATION_KIND_STATUSES = {
  NEW: ['AWAITING_SELLER'],
  CANCELLED: ['REJECTED', 'CANCELLED', 'EXPIRED', 'DELIVERY_FAILED'],
  DELIVERY: ['SHIPPED', 'DELIVERY_REPORTED', 'DELIVERED'],
  PROGRESS: ['ACCEPTED', 'PREPARING'],
} as const satisfies Record<NotificationKind, readonly string[]>;

export const NotificationReadInputSchema = z
  .object({
    sellerOrderId: UuidSchema,
    version: z.number().int().min(1).max(2147483647),
  })
  .strict();
export const NotificationCursorSchema = NotificationReadInputSchema.extend({
  occurredAt: IsoTimestampSchema,
});
export const NotificationQuerySchema = z
  .object({
    cursor: z
      .string()
      .min(1)
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    /** '1': add each order's summary (Seller Center); older clients never get it. */
    detail: z.literal('1').optional(),
    /** '1': unread only. */
    unread: z.literal('1').optional(),
    kind: NotificationKindSchema.optional(),
  })
  .strict();

/** The order behind a notification, for a useful line (only with `detail=1`). */
export const NotificationDetailSchema = z
  .object({
    itemCount: z.number().int().min(0).max(5000),
    totalMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    firstItem: z.object({ fr: z.string(), ar: z.string(), en: z.string().optional() }).nullable(),
    commune: z.object({ fr: z.string(), ar: z.string(), en: z.string().optional() }).nullable(),
    /** The first item's photo (customers see what they ordered). */
    imageUrl: z.string().max(2048).nullable().optional(),
  })
  .strict();
export type NotificationDetail = z.infer<typeof NotificationDetailSchema>;
export const OrderNotificationSchema = NotificationCursorSchema.extend({
  orderId: UuidSchema,
  sellerName: z.string().min(1).max(200),
  status: SellerOrderStatusSchema,
  attribution: z.enum(['SELLER', 'CUSTOMER', 'SYSTEM']),
  readAt: IsoTimestampSchema.nullable(),
  detail: NotificationDetailSchema.optional(),
});
export const NotificationPageSchema = z
  .object({
    items: OrderNotificationSchema.array().max(30),
    unreadCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    nextCursor: z.string().min(1).max(512).nullable(),
  })
  .strict();
export const NotificationReadResultSchema = z.object({ readAt: IsoTimestampSchema }).strict();
export const NotificationReadAllResultSchema = z
  .object({ marked: z.number().int().nonnegative() })
  .strict();
export type NotificationReadInput = z.infer<typeof NotificationReadInputSchema>;
export type OrderNotification = z.infer<typeof OrderNotificationSchema>;
export type NotificationPage = z.infer<typeof NotificationPageSchema>;

/** An Expo push token, as `getExpoPushTokenAsync` returns it. */
export const PushTokenSchema = z
  .string()
  .max(260)
  .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/);
/** The phone app registers itself for order notifications after sign-in. */
export const PushDeviceInputSchema = z
  .object({
    token: PushTokenSchema,
    platform: z.enum(['ios', 'android']),
    locale: z.enum(['fr', 'ar', 'en']),
  })
  .strict();
export const PushDeviceRemoveInputSchema = z.object({ token: PushTokenSchema }).strict();
export type PushDeviceInput = z.infer<typeof PushDeviceInputSchema>;

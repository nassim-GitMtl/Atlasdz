import {
  type CourierChoice,
  type DeskChoice,
  CheckoutQuoteSchema,
  CustomerOrderSchema,
  SellerOrderSchema,
  DeliveryDestinationSchema,
  NotificationPageSchema,
  NotificationReadAllResultSchema,
  NotificationReadResultSchema,
  OrderFollowLinkSchema,
  type NotificationReadInput,
  type DeliveryContact,
  SupportDetailSchema,
  MessageInboxSchema,
  SupportListSchema,
  type CreateSupportCaseInput,
  type SupportActionInput,
} from '@atlas/contracts';
import { z } from 'zod';
import { customerApiOrigin } from './customer-security';

export type OrderFailure =
  | 'preorder'
  | 'coupon'
  | 'auth'
  | 'changed'
  | 'expired'
  | 'missing'
  | 'conflict'
  | 'disabled'
  | 'unavailable'
  | 'coverage'
  | 'invalid'
  | 'unverified'
  | 'phoneRequired'
  | 'codLimit'
  | 'codBlocked'
  | 'terms';
export class OrderApiError extends Error {
  constructor(readonly code: OrderFailure) {
    super(code);
  }
}
async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string,
  body?: unknown,
  key?: string,
): Promise<T> {
  try {
    const response = await fetch(new URL(path, customerApiOrigin(process.env)), {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(key ? { 'idempotency-key': key } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === 403) {
      const denied = z
        .object({ code: z.string() })
        .safeParse(await response.json().catch(() => null));
      throw new OrderApiError(
        !denied.success
          ? 'auth'
          : denied.data.code === 'EMAIL_NOT_VERIFIED'
            ? 'unverified'
            : denied.data.code === 'PHONE_NOT_VERIFIED'
              ? 'phoneRequired'
              : denied.data.code === 'COD_BLOCKED'
                ? 'codBlocked'
                : 'auth',
      );
    }
    if (response.status === 401) throw new OrderApiError('auth');
    if (!response.ok) {
      const error = z.object({ code: z.string() }).safeParse(await response.json());
      const codes: Record<string, OrderFailure> = {
        QUOTE_CHANGED: 'changed',
        QUOTE_EXPIRED: 'expired',
        ORDER_NOT_FOUND: 'missing',
        ORDER_STATE_CONFLICT: 'conflict',
        CHECKOUT_DISABLED: 'disabled',
        DELIVERY_UNAVAILABLE: 'coverage',
        VALIDATION_FAILED: 'invalid',
        SUPPORT_CONFLICT: 'conflict',
        RESOURCE_NOT_FOUND: 'missing',
        COD_LIMIT_REACHED: 'codLimit',
        PREORDER_ACCEPTANCE_REQUIRED: 'preorder',
        COUPON_INVALID: 'coupon',
      };
      throw new OrderApiError(
        error.success ? (codes[error.data.code] ?? 'unavailable') : 'unavailable',
      );
    }
    return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof OrderApiError) throw error;
    throw new OrderApiError('unavailable');
  }
}
export const listDestinations = (token: string) =>
  request(
    '/api/v1/delivery/destinations',
    z.object({ items: DeliveryDestinationSchema.array().max(2000) }).strict(),
    token,
  );
export const createQuote = (
  token: string,
  expectedCartVersion: number,
  destinationId: string,
  deliveryContact: DeliveryContact,
  acceptPreorder = false,
  couponCode = '',
  deliveryMode: 'HOME' | 'STOP_DESK' = 'HOME',
  courierChoices: readonly CourierChoice[] = [],
  onlyOfferIds: readonly string[] = [],
  deskChoices: readonly DeskChoice[] = [],
) =>
  request('/api/v1/checkout/quotes', CheckoutQuoteSchema, token, {
    expectedCartVersion,
    destinationId,
    deliveryContact,
    ...(acceptPreorder ? { acceptPreorder: true } : {}),
    ...(couponCode ? { couponCodes: [couponCode] } : {}),
    ...(deliveryMode === 'STOP_DESK' ? { deliveryMode } : {}),
    ...(courierChoices.length > 0 ? { courierChoices } : {}),
    ...(onlyOfferIds.length > 0 ? { onlyOfferIds } : {}),
    ...(deliveryMode === 'STOP_DESK' && deskChoices.length > 0 ? { deskChoices } : {}),
  });
export const getQuote = (token: string, id: string) =>
  request(`/api/v1/checkout/quotes/${encodeURIComponent(id)}`, CheckoutQuoteSchema, token);
export const placeOrder = (token: string, id: string) =>
  request(
    `/api/v1/checkout/quotes/${encodeURIComponent(id)}/place`,
    CustomerOrderSchema,
    token,
    {},
    id,
  );
/** The sponsored clicks the shop kept, sent with the buyer's new order (best effort). */
export const creditSponsoredClicks = (token: string, orderId: string, clickIds: string[]) =>
  request(
    `/api/v1/catalog/sponsored/orders/${encodeURIComponent(orderId)}`,
    z.object({ credited: z.number().int().min(0) }),
    token,
    { clickIds },
  );
/** Addresses on the account (owner, 2026-12-18), last used first. */
const AccountAddressSchema = z.object({
  id: z.string(),
  recipientName: z.string(),
  phone: z.string(),
  destinationId: z.string(),
  wilayaId: z.string().nullable(),
  deliveryMode: z.enum(['HOME', 'STOP_DESK']),
});
export type AccountAddress = z.infer<typeof AccountAddressSchema>;
export const listAddresses = (token: string) =>
  request('/api/v1/account/addresses', z.object({ items: z.array(AccountAddressSchema) }), token);

export const listOrders = (token: string, limit?: number) =>
  request(
    limit === undefined ? '/api/v1/orders' : `/api/v1/orders?limit=${limit}`,
    z.object({ items: CustomerOrderSchema.array().max(50) }).strict(),
    token,
  );
export const listNotifications = (
  token: string,
  options: { cursor?: string | undefined; unread?: boolean } = {},
) => {
  // With each order's summary (amount, product, photo) for a useful line.
  const query = new URLSearchParams({ detail: '1' });
  if (options.cursor) query.set('cursor', options.cursor);
  if (options.unread) query.set('unread', '1');
  return request(`/api/v1/notifications?${query.toString()}`, NotificationPageSchema, token);
};
const Words = z.object({ fr: z.string(), ar: z.string(), en: z.string().optional() });
/** The other notifications (owner, 2026-12-18): messages, reminders, price drops, announcements. */
export const InboxItemSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['MESSAGE', 'CART', 'BACK_IN_STOCK', 'NEW_FROM_SHOP', 'PRICE_DROP', 'ANNOUNCEMENT']),
  title: Words,
  body: Words,
  path: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
export type InboxItem = z.infer<typeof InboxItemSchema>;
export const listInbox = (token: string) =>
  request(
    '/api/v1/inbox',
    z.object({
      items: z.array(InboxItemSchema),
      unreadCount: z.number(),
      nextCursor: z.string().nullable(),
    }),
    token,
  );
export const readInboxItem = (token: string, id: string) =>
  request('/api/v1/inbox/read', z.object({ read: z.boolean() }), token, { id });
export const readAllInbox = (token: string) =>
  request('/api/v1/inbox/read-all', z.object({ marked: z.number() }), token, {});
export const readAllNotifications = (token: string) =>
  request('/api/v1/notifications/read-all', NotificationReadAllResultSchema, token, {});
export const readNotification = (token: string, input: NotificationReadInput) =>
  request('/api/v1/notifications/read', NotificationReadResultSchema, token, input);
export const getOrder = (token: string, id: string) =>
  request(`/api/v1/orders/${encodeURIComponent(id)}`, CustomerOrderSchema, token);
/** The buyer's private link to follow the order without signing in. */
export const getFollowLink = (token: string, id: string, locale: 'fr' | 'ar' | 'en') =>
  request(
    `/api/v1/orders/${encodeURIComponent(id)}/follow-link?lang=${locale}`,
    OrderFollowLinkSchema,
    token,
  );
export const listSupport = (token: string, cursor?: string) =>
  request(
    `/api/v1/support${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    SupportListSchema,
    token,
  );
export const getSupport = (token: string, id: string, before?: string) =>
  request(
    `/api/v1/support/${encodeURIComponent(id)}${before ? `?beforeVersion=${encodeURIComponent(before)}` : ''}`,
    SupportDetailSchema,
    token,
  );
export const getOrderSupport = (token: string, id: string) =>
  request(
    `/api/v1/support/order/${encodeURIComponent(id)}`,
    z.object({ detail: SupportDetailSchema.nullable() }).strict(),
    token,
  ).then((result) => result.detail);
/** Cart reminders: on unless the customer turns them off (2026-12-18). */
export const getCartReminders = (token: string) =>
  request('/api/v1/account/cart-reminders', z.object({ enabled: z.boolean() }), token);
export const setCartReminders = (token: string, enabled: boolean) =>
  request('/api/v1/account/cart-reminders', z.object({ enabled: z.boolean() }), token, {
    enabled,
  });
/** The client's own delivery history (owner, 2026-12-20): account and phones delivered to. */
export const getDeliveryHistory = (token: string) =>
  request(
    '/api/v1/account/phone/delivery-history',
    z.object({
      deliveredOrders: z.number().int(),
      recentFailedDeliveries: z.number().int(),
      cancelledOrders: z.number().int(),
      confirmByPhone: z.boolean(),
      codBlocked: z.boolean(),
    }),
    token,
  );
/** Deals list (owner, 2026-12-20): on unless the client turns it off. */
export const getDeals = (token: string) =>
  request('/api/v1/account/deals', z.object({ enabled: z.boolean() }), token);
export const setDeals = (token: string, enabled: boolean, source: 'ACCOUNT' | 'ORDER') =>
  request('/api/v1/account/deals', z.object({ enabled: z.boolean() }), token, {
    enabled,
    source,
  });
/** WhatsApp updates: the customer's choice (2026-12-10). */
export const getWhatsApp = (token: string) =>
  request('/api/v1/account/whatsapp', z.object({ optedIn: z.boolean() }), token);
export const setWhatsApp = (token: string, optedIn: boolean) =>
  request('/api/v1/account/whatsapp', z.object({ optedIn: z.boolean() }), token, { optedIn });
/** Order messages (2026-12-10): inbox, write on an order's thread, mark it read. */
export const getMessages = (token: string) =>
  request('/api/v1/messages', MessageInboxSchema, token);
export const sendOrderMessage = (
  token: string,
  sellerOrderId: string,
  input: { requestId: string; body: string },
) =>
  request(
    `/api/v1/messages/orders/${encodeURIComponent(sellerOrderId)}`,
    SupportDetailSchema,
    token,
    input,
  );
export const readThread = (token: string, caseId: string) =>
  request(`/api/v1/messages/${encodeURIComponent(caseId)}/read`, z.unknown(), token, {});
export const createSupport = (token: string, input: CreateSupportCaseInput) =>
  request('/api/v1/support', SupportDetailSchema, token, input);
export const actSupport = (token: string, id: string, input: SupportActionInput) =>
  request(`/api/v1/support/${encodeURIComponent(id)}`, SupportDetailSchema, token, input);
export const cancelOrder = (token: string, id: string, expectedVersion: number) =>
  request(
    `/api/v1/orders/seller-orders/${encodeURIComponent(id)}/cancel`,
    SellerOrderSchema,
    token,
    { expectedVersion },
  );
/** The client confirms their order, or says it is not theirs (2026-12-12). */
export const answerOrderConfirmation = (
  token: string,
  orderId: string,
  answer: 'CONFIRMED' | 'DISOWNED',
) =>
  request(
    `/api/v1/orders/${encodeURIComponent(orderId)}/confirmation`,
    CustomerOrderSchema,
    token,
    { answer },
  );
export const confirmDelivery = (token: string, id: string, expectedVersion: number) =>
  request(
    `/api/v1/orders/seller-orders/${encodeURIComponent(id)}/confirm-delivery`,
    SellerOrderSchema,
    token,
    { expectedVersion },
  );

/** The commune on the account (owner, 2026-12-18): picked last, else the last order's. */
const AccountLocationSchema = z.object({
  commune: z
    .object({
      id: z.string(),
      name: z.object({ fr: z.string(), ar: z.string() }),
      wilayaId: z.string(),
    })
    .nullable(),
});
export const getAccountLocation = (token: string) =>
  request('/api/v1/account/location', AccountLocationSchema, token);
export const saveAccountLocation = (token: string, communeId: string) =>
  request('/api/v1/account/location', z.object({ status: z.literal('SAVED') }), token, {
    communeId,
  });

/** Conversations with shops before an order (owner, 2026-12-18), one per shop. */
const ShopChatSummarySchema = z.object({
  id: z.string(),
  shop: z.object({ name: z.string(), slug: z.string() }),
  product: z
    .object({ slug: z.string(), title: z.object({ fr: z.string(), ar: z.string() }).nullable() })
    .nullable(),
  updatedAt: z.string(),
  last: z.object({ body: z.string(), author: z.enum(['CUSTOMER', 'SELLER']) }).nullable(),
  unread: z.boolean(),
});
export type ShopChatSummary = z.infer<typeof ShopChatSummarySchema>;
const ShopChatSchema = ShopChatSummarySchema.extend({
  messages: z.array(
    z.object({
      id: z.string(),
      author: z.enum(['CUSTOMER', 'SELLER']),
      mine: z.boolean(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
});
export type ShopChat = z.infer<typeof ShopChatSchema>;
export const listShopChats = (token: string) =>
  request(
    '/api/v1/shop-chat',
    z.object({ items: z.array(ShopChatSummarySchema), unread: z.number() }),
    token,
  );
export const getShopChat = (token: string, threadId: string) =>
  request(`/api/v1/shop-chat/${encodeURIComponent(threadId)}`, ShopChatSchema, token);
export const writeToShop = (token: string, shopSlug: string, body: string, productSlug?: string) =>
  request(`/api/v1/shop-chat/shops/${encodeURIComponent(shopSlug)}`, ShopChatSchema, token, {
    body,
    ...(productSlug ? { productSlug } : {}),
  });

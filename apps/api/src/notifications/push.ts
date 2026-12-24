import type { PushDeviceInput, SellerOrder } from '@atlas/contracts';
import type { Pool } from 'pg';
import type { Logger } from 'pino';

import { NOTIFIED_STATUSES, orderStatusText, type NotifiedStatus } from './mail-templates.js';
import type { FollowedShopNews, PriceDrop, Text3 } from './inbox.js';
import { formatDate, formatDzd } from './marketplace-notifier.js';

type Locale = 'fr' | 'ar' | 'en';

export interface PushMessage {
  readonly to: string;
  readonly title: string;
  readonly body: string;
  /** The app screen a tap opens. */
  readonly data: { readonly path: string };
}
/** One result per message, in order. `gone`: the app was removed or its notifications refused. */
export type PushResult = 'ok' | 'gone' | 'failed';
export interface PushTransport {
  send(messages: readonly PushMessage[]): Promise<readonly PushResult[]>;
}

/** Expo's push service (`https://exp.host/--/api/v2/push/send`), 100 messages per request. */
export class ExpoPushTransport implements PushTransport {
  public constructor(
    private readonly url: string,
    private readonly accessToken: string | null,
  ) {}

  public async send(messages: readonly PushMessage[]): Promise<readonly PushResult[]> {
    const results: PushResult[] = [];
    for (let start = 0; start < messages.length; start += 100) {
      const batch = messages.slice(start, start + 100);
      const response = await fetch(this.url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(batch.map((message) => ({ ...message, sound: 'default' }))),
      });
      if (!response.ok) throw new Error(`push service returned ${response.status}`);
      const tickets = ((await response.json()) as { data?: unknown }).data;
      batch.forEach((_, index) => {
        const ticket = (Array.isArray(tickets) ? tickets[index] : undefined) as
          { status?: string; details?: { error?: string } } | undefined;
        results.push(
          ticket?.status === 'ok'
            ? 'ok'
            : ticket?.details?.error === 'DeviceNotRegistered'
              ? 'gone'
              : 'failed',
        );
      });
    }
    return results;
  }
}

/** Stores the phone a signed-in user registers; the token moves to the latest sign-in. */
export async function registerPushDevice(
  pool: Pool,
  userId: string,
  sessionFamilyId: string,
  device: PushDeviceInput,
): Promise<void> {
  await pool.query(
    `INSERT INTO identity.push_devices (token, user_id, session_family_id, platform, locale)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id,
       session_family_id = EXCLUDED.session_family_id, platform = EXCLUDED.platform,
       locale = EXCLUDED.locale, registered_at = clock_timestamp()`,
    [device.token, userId, sessionFamilyId, device.platform, device.locale],
  );
}

export async function removePushDevice(pool: Pool, userId: string, token: string): Promise<void> {
  await pool.query('DELETE FROM identity.push_devices WHERE token = $1 AND user_id = $2', [
    token,
    userId,
  ]);
}

// A device counts while the sign-in that registered it is still open and the account active.
/** The request handlers' notifier (null without a push service). */
export const PUSH_NOTIFIER = Symbol('atlas.push-notifier');

const LIVE_DEVICE = `JOIN identity.session_families f ON f.id = d.session_family_id
    AND f.revoked_at IS NULL AND f.expires_at > clock_timestamp()
  JOIN identity.users u ON u.id = d.user_id AND u.status = 'ACTIVE'`;

interface StaffCounts {
  sellers: number;
  profiles: number;
  products: number;
  offers: number;
  reports: number;
  escalations: number;
}
const EMPTY_COUNTS: StaffCounts = {
  sellers: 0,
  profiles: 0,
  products: 0,
  offers: 0,
  reports: 0,
  escalations: 0,
};
/** What started waiting in ($1, $2], as the staff inbox lists it. */
const STAFF_NEW_ITEMS = `SELECT
  (SELECT count(*) FROM sellers.sellers WHERE status = 'PENDING_REVIEW' AND NOT is_synthetic
     AND created_at > $1 AND created_at <= $2)::int AS sellers,
  (SELECT count(*) FROM sellers.profile_changes WHERE status = 'PENDING'
     AND submitted_at > $1 AND submitted_at <= $2)::int AS profiles,
  (SELECT count(*) FROM catalog.product_submissions WHERE status = 'PENDING_REVIEW'
     AND created_at > $1 AND created_at <= $2)::int AS products,
  (SELECT count(*) FROM offers.offers WHERE status = 'PENDING_REVIEW'
     AND created_at > $1 AND created_at <= $2)::int AS offers,
  ((SELECT count(*) FROM catalog.product_reports WHERE status = 'OPEN'
     AND created_at > $1 AND created_at <= $2)
   + (SELECT count(*) FROM platform.content_reports WHERE status = 'OPEN'
     AND created_at > $1 AND created_at <= $2))::int AS reports,
  (SELECT count(*) FROM commerce.support_cases WHERE status = 'ESCALATED'
     AND updated_at > $1 AND updated_at <= $2)::int AS escalations`;

const STAFF_LINES: Record<Locale, Record<keyof StaffCounts, [string, string]>> = {
  fr: {
    sellers: ['boutique à valider', 'boutiques à valider'],
    profiles: ['modification de boutique', 'modifications de boutique'],
    products: ['produit à vérifier', 'produits à vérifier'],
    offers: ['offre à vérifier', 'offres à vérifier'],
    reports: ['signalement', 'signalements'],
    escalations: ['litige escaladé', 'litiges escaladés'],
  },
  ar: {
    sellers: ['متجر للموافقة', 'متاجر للموافقة'],
    profiles: ['تعديل متجر', 'تعديلات متاجر'],
    products: ['منتج للمراجعة', 'منتجات للمراجعة'],
    offers: ['عرض للمراجعة', 'عروض للمراجعة'],
    reports: ['بلاغ', 'بلاغات'],
    escalations: ['نزاع مُصعَّد', 'نزاعات مُصعَّدة'],
  },
  en: {
    sellers: ['shop to approve', 'shops to approve'],
    profiles: ['shop change', 'shop changes'],
    products: ['product to review', 'products to review'],
    offers: ['offer to review', 'offers to review'],
    reports: ['report', 'reports'],
    escalations: ['escalated case', 'escalated cases'],
  },
};
const staffBody = (locale: Locale, counts: StaffCounts): string =>
  (Object.keys(STAFF_LINES[locale]) as (keyof StaffCounts)[])
    .filter((key) => Number(counts[key]) > 0)
    .map((key) => {
      const count = Number(counts[key]);
      const [one, many] = STAFF_LINES[locale][key];
      return `${count} ${count === 1 ? one : many}`;
    })
    .join(' · ');

const copy = {
  fr: {
    newOrder: 'Nouvelle commande',
    orderWaits: 'Un client attend votre réponse',
    staffTitle: 'Atlas DZ · à traiter',
    newOrderBody: (total: string, date: string) =>
      `Commande de ${total} DA à accepter avant le ${date}.`,
    statusTitle: 'Votre commande',
    backInStock: 'De retour en stock',
    newFrom: (shop: string) => `Nouveauté chez ${shop}`,
    priceDrop: 'Baisse de prix',
    dzd: 'DA',
    cartTitle: 'Votre panier vous attend',
    cart: (n: number) =>
      n === 1
        ? '1 article est toujours dans votre panier.'
        : `${n} articles sont toujours dans votre panier.`,
    status: (seller: string, text: string) => `Le vendeur « ${seller} » ${text}.`,
    orderMessage: (ref: string) => `Nouveau message · commande #${ref}`,
    clientWrote: (name: string) => `${name} vous a écrit. Touchez pour répondre.`,
    chatMessage: 'Nouveau message d’un client',
    chatBody: 'Une question avant de commander. Touchez pour répondre.',
    shopReplied: (shop: string) => `${shop} vous a répondu`,
    aboutOrder: (ref: string) => `À propos de votre commande #${ref}.`,
    readReply: 'Touchez pour lire sa réponse.',
  },
  ar: {
    newOrder: 'طلب جديد',
    orderWaits: 'زبون ينتظر ردّك',
    staffTitle: 'Atlas DZ · للمعالجة',
    newOrderBody: (total: string, date: string) => `طلب بقيمة ${total} دج، اقبله قبل ${date}.`,
    statusTitle: 'طلبك',
    backInStock: 'عاد إلى المخزون',
    newFrom: (shop: string) => `جديد لدى ${shop}`,
    priceDrop: 'انخفاض السعر',
    dzd: 'دج',
    cartTitle: 'سلّتك في انتظارك',
    cart: (n: number) => (n === 1 ? 'منتج واحد ما زال في سلّتك.' : `${n} منتجات ما زالت في سلّتك.`),
    status: (seller: string, text: string) => `البائع «${seller}» ${text}.`,
    orderMessage: (ref: string) => `رسالة جديدة · الطلب #${ref}`,
    clientWrote: (name: string) => `${name} كتب إليك. اضغط للرد.`,
    chatMessage: 'رسالة جديدة من زبون',
    chatBody: 'سؤال قبل الطلب. اضغط للرد.',
    shopReplied: (shop: string) => `ردّ عليك ${shop}`,
    aboutOrder: (ref: string) => `بخصوص طلبك #${ref}.`,
    readReply: 'اضغط لقراءة الرد.',
  },
  en: {
    newOrder: 'New order',
    orderWaits: 'A customer is waiting for you',
    staffTitle: 'Atlas DZ · to handle',
    newOrderBody: (total: string, date: string) =>
      `Order of ${total} DZD to accept before ${date}.`,
    statusTitle: 'Your order',
    backInStock: 'Back in stock',
    newFrom: (shop: string) => `New at ${shop}`,
    priceDrop: 'Price drop',
    dzd: 'DZD',
    cartTitle: 'Your cart is waiting',
    cart: (n: number) =>
      n === 1 ? '1 item is still in your cart.' : `${n} items are still in your cart.`,
    status: (seller: string, text: string) => `The seller “${seller}” ${text}.`,
    orderMessage: (ref: string) => `New message · order #${ref}`,
    clientWrote: (name: string) => `${name} wrote to you. Tap to reply.`,
    chatMessage: 'New message from a client',
    chatBody: 'A question before ordering. Tap to reply.',
    shopReplied: (shop: string) => `${shop} replied to you`,
    aboutOrder: (ref: string) => `About your order #${ref}.`,
    readReply: 'Tap to read the reply.',
  },
} as const;
const asLocale = (value: string): Locale => (value === 'ar' || value === 'en' ? value : 'fr');
/** « Nadia K. » from the delivery name (the shop already sees it on the order). */
export function shortName(name: string | null, locale: Locale): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return locale === 'ar' ? 'الزبون' : locale === 'en' ? 'The client' : 'Le client';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}
const titleIn = (title: { fr: string; ar: string; en?: string | undefined }, locale: Locale) =>
  locale === 'ar' ? title.ar : locale === 'en' ? (title.en ?? title.fr) : title.fr;

/**
 * Phone notifications next to the order emails: a new order for the seller team, status changes
 * for the buyer. Best effort: nothing here throws, a failed send is logged and not retried (the
 * order, its emails and the in-app notifications stay the record). Tokens the push service
 * reports as gone are deleted.
 */
export class PushNotifier {
  public constructor(
    private readonly pool: Pool,
    private readonly transport: PushTransport,
    private readonly logger: Logger,
  ) {}

  public newSellerOrder(order: SellerOrder): Promise<void> {
    return this.orderToAccept(order, 'newOrder');
  }

  /** Still not answered: once a day until the deadline (owner, 2026-12-24). */
  public sellerOrderReminder(order: SellerOrder): Promise<void> {
    return this.orderToAccept(order, 'orderWaits');
  }

  private async orderToAccept(order: SellerOrder, title: 'newOrder' | 'orderWaits'): Promise<void> {
    await this.safely(async () => {
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE f.scope_type = 'SELLER' AND f.scope_id = $1
           AND EXISTS (SELECT 1 FROM identity.user_role_assignments a
             WHERE a.user_id = d.user_id AND a.scope_type = 'SELLER' AND a.scope_id = $1
               AND a.revoked_at IS NULL)`,
        [order.snapshot.sellerId],
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale][title],
          body: copy[locale].newOrderBody(
            formatDzd(order.snapshot.totalMinor),
            formatDate(order.acceptanceDeadline, locale),
          ),
          data: { path: `/seller/order/${order.id}` },
        };
      });
    });
  }

  /** A product a customer waited for can be bought again (next to the e-mail), opening it. */
  public async backInStock(
    customerId: string,
    product: { readonly slug: string; readonly title: { fr: string; ar: string; en?: string } },
  ): Promise<void> {
    await this.safely(async () => {
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE d.user_id = $1 AND f.actor_type = 'customer'`,
        [customerId],
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale].backInStock,
          body: titleIn(product.title, locale),
          data: { path: `/product/${product.slug}` },
        };
      });
    });
  }

  /**
   * A followed shop put a new product online (owner, 2026-12-18): one notification per phone of
   * the followers the inbox claimed (at most one a day per shop), opening it.
   */
  public async newFromFollowedShop(news: FollowedShopNews | null): Promise<void> {
    if (!news) return;
    await this.toCustomers(news.customerIds, (locale) => ({
      title: copy[locale].newFrom(news.shop),
      body: news.title[locale],
      path: `/product/${news.slug}`,
    }));
  }

  /** A product of the client's list costs less (owner, 2026-12-18), opening it. */
  public async priceDrops(drops: readonly PriceDrop[]): Promise<void> {
    for (const drop of drops)
      await this.toCustomers([drop.customerId], (locale) => ({
        title: copy[locale].priceDrop,
        body: `${drop.title[locale]} · ${formatDzd(drop.nowMinor)} ${copy[locale].dzd}`,
        path: `/product/${drop.slug}`,
      }));
  }

  /** An Atlas DZ announcement (owner, 2026-12-18): every client phone. */
  public async announcement(
    title: Text3,
    body: Text3,
    path: string | null,
    audience: 'ALL' | 'DEALS' = 'ALL',
  ): Promise<void> {
    await this.safely(async () => {
      // DEALS: every client who has not turned « Bons plans » off (owner, 2026-12-20).
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE f.actor_type = 'customer'
           AND ($1::text = 'ALL'
             OR NOT EXISTS (SELECT 1 FROM commerce.deals_optouts o WHERE o.user_id = d.user_id))`,
        [audience],
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: title[locale],
          body: body[locale],
          data: { path: path ?? '/' },
        };
      });
    });
  }

  private async toCustomers(
    customerIds: readonly string[],
    build: (locale: Locale) => { title: string; body: string; path: string },
  ): Promise<void> {
    if (customerIds.length === 0) return;
    await this.safely(async () => {
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE d.user_id = ANY($1::uuid[]) AND f.actor_type = 'customer'`,
        [customerIds],
      );
      return devices.rows.map((device) => {
        const message = build(asLocale(device.locale));
        return {
          to: device.token,
          title: message.title,
          body: message.body,
          data: { path: message.path },
        };
      });
    });
  }

  /** Phones of a shop's team (members whose role is still active). */
  private shopDevices(sellerId: string) {
    return this.pool.query<{ token: string; locale: string }>(
      `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
       WHERE f.scope_type = 'SELLER' AND f.scope_id = $1
         AND EXISTS (SELECT 1 FROM identity.user_role_assignments a
           WHERE a.user_id = d.user_id AND a.scope_type = 'SELLER' AND a.scope_id = $1
             AND a.revoked_at IS NULL)`,
      [sellerId],
    );
  }

  private customerDevices(customerId: string) {
    return this.pool.query<{ token: string; locale: string }>(
      `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
       WHERE d.user_id = $1 AND f.actor_type = 'customer'`,
      [customerId],
    );
  }

  /**
   * A message in an order conversation (owner, 2026-12-21): the client wrote, the shop's phones
   * hear of it; the shop answered, the client's. Only when the event's version is a message of
   * that side (not a status change). Never the message itself: the lock screen shows only who
   * wrote and the order.
   */
  public async orderMessage(caseId: string, version: number, actorType: string): Promise<void> {
    if (actorType !== 'customer' && actorType !== 'seller_user') return;
    await this.safely(async () => {
      const found = await this.pool.query<{
        seller_order_id: string;
        seller_id: string;
        customer_id: string;
        seller_name: string;
        recipient: string | null;
      }>(
        `SELECT so.id AS seller_order_id, so.seller_id, o.customer_id,
           so.snapshot->>'sellerName' AS seller_name,
           q.snapshot->'deliveryContact'->>'recipientName' AS recipient
         FROM commerce.support_messages m
         JOIN commerce.support_cases c ON c.id = m.case_id
         JOIN commerce.seller_orders so ON so.id = c.seller_order_id
         JOIN commerce.orders o ON o.id = so.order_id
         JOIN commerce.checkout_quotes q ON q.id = o.quote_id
         WHERE m.case_id = $1 AND m.version = $2 AND m.actor_type = $3
           AND o.payment_state = 'CASH_ON_DELIVERY'`,
        [caseId, version, actorType],
      );
      const row = found.rows[0];
      if (!row) return [];
      const ref = row.seller_order_id.slice(0, 8);
      const path = `/messages/${row.seller_order_id}`;
      if (actorType === 'customer') {
        const devices = await this.shopDevices(row.seller_id);
        return devices.rows.map((device) => {
          const locale = asLocale(device.locale);
          return {
            to: device.token,
            title: copy[locale].orderMessage(ref),
            body: copy[locale].clientWrote(shortName(row.recipient, locale)),
            data: { path },
          };
        });
      }
      const devices = await this.customerDevices(row.customer_id);
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale].shopReplied(row.seller_name),
          body: copy[locale].aboutOrder(ref),
          data: { path },
        };
      });
    });
  }

  /** A message before ordering (owner, 2026-12-21): to the other side's phones, never its text. */
  public async chatMessage(threadId: string, author: 'CUSTOMER' | 'SELLER'): Promise<void> {
    await this.safely(async () => {
      const found = await this.pool.query<{
        seller_id: string;
        customer_id: string;
        seller_name: string;
      }>(
        `SELECT t.seller_id, t.customer_id, s.name AS seller_name
         FROM commerce.shop_threads t JOIN sellers.sellers s ON s.id = t.seller_id
         WHERE t.id = $1`,
        [threadId],
      );
      const row = found.rows[0];
      if (!row) return [];
      const path = `/messages/chat?thread=${threadId}`;
      const devices =
        author === 'CUSTOMER'
          ? await this.shopDevices(row.seller_id)
          : await this.customerDevices(row.customer_id);
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title:
            author === 'CUSTOMER'
              ? copy[locale].chatMessage
              : copy[locale].shopReplied(row.seller_name),
          body: author === 'CUSTOMER' ? copy[locale].chatBody : copy[locale].readReply,
          data: { path },
        };
      });
    });
  }

  /** A cart that waited 24 hours (owner, 2026-12-18): one notification per phone, opening the cart. */
  public async cartReminder(customerId: string, items: number): Promise<void> {
    await this.safely(async () => {
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE d.user_id = $1 AND f.actor_type = 'customer'`,
        [customerId],
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale].cartTitle,
          body: copy[locale].cart(items),
          data: { path: '/cart' },
        };
      });
    });
  }

  /** `status` is the one the event recorded (as in the buyer's email). */
  public async customerOrderStatus(sellerOrderId: string, status: string): Promise<void> {
    if (!(NOTIFIED_STATUSES as readonly string[]).includes(status)) return;
    await this.safely(async () => {
      const devices = await this.pool.query<{
        token: string;
        locale: string;
        order_id: string;
        seller_name: string;
      }>(
        `SELECT d.token, d.locale, o.id AS order_id, so.snapshot->>'sellerName' AS seller_name
         FROM commerce.seller_orders so
         JOIN commerce.orders o ON o.id = so.order_id
         JOIN identity.push_devices d ON d.user_id = o.customer_id ${LIVE_DEVICE}
         WHERE so.id = $1 AND f.actor_type = 'customer'`,
        [sellerOrderId],
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale].statusTitle,
          body: copy[locale].status(
            device.seller_name,
            orderStatusText(locale, status as NotifiedStatus),
          ),
          data: { path: `/order/${device.order_id}` },
        };
      });
    });
  }

  /**
   * Items that started waiting for the team since the last check: one notification per staff
   * phone listing them, opening the admin space. The mark moves before sending, so a failed send
   * is never repeated (the admin space still lists everything). Returns the number of items.
   */
  public async staffInbox(): Promise<number> {
    const client = await this.pool.connect();
    let counts: StaffCounts;
    try {
      await client.query('BEGIN');
      const mark = await client.query<{ since: Date; until: Date }>(
        `SELECT notified_until AS since, clock_timestamp() AS until
         FROM platform.staff_push_mark WHERE id = 1 FOR UPDATE SKIP LOCKED`,
      );
      const window = mark.rows[0];
      if (!window) {
        await client.query('ROLLBACK');
        return 0;
      }
      const result = await client.query<StaffCounts>(STAFF_NEW_ITEMS, [window.since, window.until]);
      await client.query('UPDATE platform.staff_push_mark SET notified_until = $1 WHERE id = 1', [
        window.until,
      ]);
      await client.query('COMMIT');
      counts = result.rows[0] ?? EMPTY_COUNTS;
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      this.logger.warn({ code: 'STAFF_PUSH_FAILED' }, 'staff notifications not checked');
      return 0;
    } finally {
      client.release();
    }
    const total = Object.values(counts).reduce((sum, count) => sum + Number(count), 0);
    if (total === 0) return 0;
    await this.safely(async () => {
      const devices = await this.pool.query<{ token: string; locale: string }>(
        `SELECT d.token, d.locale FROM identity.push_devices d ${LIVE_DEVICE}
         WHERE f.actor_type = 'staff'`,
      );
      return devices.rows.map((device) => {
        const locale = asLocale(device.locale);
        return {
          to: device.token,
          title: copy[locale].staffTitle,
          body: staffBody(locale, counts),
          data: { path: '/admin-home' },
        };
      });
    });
    return total;
  }

  private async safely(build: () => Promise<PushMessage[]>): Promise<void> {
    try {
      const messages = await build();
      if (messages.length === 0) return;
      const results = await this.transport.send(messages);
      const gone = messages.filter((_, index) => results[index] === 'gone').map((m) => m.to);
      if (gone.length > 0)
        await this.pool.query('DELETE FROM identity.push_devices WHERE token = ANY($1)', [gone]);
      const failed = results.filter((result) => result === 'failed').length;
      if (failed > 0)
        this.logger.warn({ code: 'PUSH_REFUSED', failed }, 'push service refused notifications');
    } catch {
      this.logger.warn({ code: 'PUSH_FAILED' }, 'phone notifications not sent');
    }
  }
}

/**
 * Push is off unless PUSH_GATEWAY_URL is set (Expo: https://exp.host/--/api/v2/push/send);
 * PUSH_ACCESS_TOKEN is the optional Expo access token ("enhanced push security").
 */
export function pushNotifierFromEnv(
  pool: Pool,
  logger: Logger,
  env: NodeJS.ProcessEnv = process.env,
): PushNotifier | null {
  const url = env['PUSH_GATEWAY_URL'];
  return url
    ? new PushNotifier(pool, new ExpoPushTransport(url, env['PUSH_ACCESS_TOKEN'] ?? null), logger)
    : null;
}

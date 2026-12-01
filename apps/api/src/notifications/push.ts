import type { PushDeviceInput, SellerOrder } from '@atlas/contracts';
import type { Pool } from 'pg';
import type { Logger } from 'pino';

import { NOTIFIED_STATUSES, orderStatusText, type NotifiedStatus } from './mail-templates.js';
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
const LIVE_DEVICE = `JOIN identity.session_families f ON f.id = d.session_family_id
    AND f.revoked_at IS NULL AND f.expires_at > clock_timestamp()
  JOIN identity.users u ON u.id = d.user_id AND u.status = 'ACTIVE'`;

const copy = {
  fr: {
    newOrder: 'Nouvelle commande',
    newOrderBody: (total: string, date: string) =>
      `Commande de ${total} DA à accepter avant le ${date}.`,
    statusTitle: 'Votre commande',
    status: (seller: string, text: string) => `Le vendeur « ${seller} » ${text}.`,
  },
  ar: {
    newOrder: 'طلب جديد',
    newOrderBody: (total: string, date: string) => `طلب بقيمة ${total} دج، اقبله قبل ${date}.`,
    statusTitle: 'طلبك',
    status: (seller: string, text: string) => `البائع «${seller}» ${text}.`,
  },
  en: {
    newOrder: 'New order',
    newOrderBody: (total: string, date: string) =>
      `Order of ${total} DZD to accept before ${date}.`,
    statusTitle: 'Your order',
    status: (seller: string, text: string) => `The seller “${seller}” ${text}.`,
  },
} as const;
const asLocale = (value: string): Locale => (value === 'ar' || value === 'en' ? value : 'fr');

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

  public async newSellerOrder(order: SellerOrder): Promise<void> {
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
          title: copy[locale].newOrder,
          body: copy[locale].newOrderBody(
            formatDzd(order.snapshot.totalMinor),
            formatDate(order.acceptanceDeadline, locale),
          ),
          data: { path: `/seller/order/${order.id}` },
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

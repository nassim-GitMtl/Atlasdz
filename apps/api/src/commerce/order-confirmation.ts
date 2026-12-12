import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

import {
  OrderConfirmationRefSchema,
  OrderConfirmationViewSchema,
  type OrderConfirmationAnswer,
  type OrderConfirmationView,
} from '@atlas/contracts';
import type { Pool } from 'pg';
import type { Logger } from 'pino';

import { toE164, type SmsSender } from './cod-risk.js';

export const ORDER_CONFIRMATION = Symbol('atlas.order-confirmation');

/** How long after the order its confirmation link works. */
const LINK_DAYS = 30;

type Locale = 'fr' | 'ar' | 'en';

const smsText = (locale: Locale, totalDzd: string, link: string) =>
  locale === 'ar'
    ? `أطلس دي زد: أكّد طلبك (${totalDzd} دج) بنقرة: ${link}`
    : locale === 'en'
      ? `Atlas DZ: confirm your order (DZD ${totalDzd}) in one tap: ${link}`
      : `Atlas DZ : confirmez votre commande (${totalDzd} DA) en un clic : ${link}`;

/**
 * The buyer's confirmation of a live cash-on-delivery order: a link signed with a key derived
 * from the identity key (never stored), sent by email and, when a gateway exists, by SMS. The
 * buyer confirms or says they did not order; the first answer is final; shops accept only confirmed orders (2026-12-12), and the
 * seller (the order's state never changes here).
 */
export class OrderConfirmationService {
  private readonly key: Buffer;

  public constructor(
    private readonly pool: Pool,
    identityKey: Buffer,
    private readonly sms: SmsSender | null,
    private readonly shopOrigin: string | null,
    private readonly logger?: Logger,
  ) {
    this.key = Buffer.from(
      hkdfSync('sha256', identityKey, Buffer.alloc(0), 'atlas-order-confirmation', 32),
    );
  }

  private signature(orderId: string): string {
    return createHmac('sha256', this.key)
      .update(`order-confirmation:${orderId}`)
      .digest()
      .subarray(0, 16)
      .toString('base64url');
  }

  /** The order id of a well-formed, correctly signed reference; null otherwise. */
  public orderOf(ref: string): string | null {
    if (!OrderConfirmationRefSchema.safeParse(ref).success) return null;
    const [orderId = '', given = ''] = ref.split('.');
    const expected = Buffer.from(this.signature(orderId));
    const received = Buffer.from(given);
    return received.length === expected.length && timingSafeEqual(received, expected)
      ? orderId
      : null;
  }

  public link(orderId: string, locale: Locale): string | null {
    if (!this.shopOrigin) return null;
    return `${this.shopOrigin}/c/${orderId}.${this.signature(orderId)}?lang=${locale}`;
  }

  /** The buyer's private follow-up link, or null where its page would show nothing. */
  public async followLink(orderId: string, locale: Locale): Promise<string | null> {
    const link = this.link(orderId, locale);
    if (link === null) return null;
    return (await this.view(`${orderId}.${this.signature(orderId)}`)) === null ? null : link;
  }

  /**
   * Sends the link by SMS to the delivery phone, once per order (best effort: the order email
   * carries the same link). Returns the link for the email, or null without a shop address.
   */
  public async prepare(
    orderId: string,
    deliveryPhone: string | null,
    locale: Locale,
    totalDzd: string,
  ): Promise<string | null> {
    const link = this.link(orderId, locale);
    if (link === null) return null;
    const phone = deliveryPhone === null ? null : toE164(deliveryPhone);
    if (this.sms === null || phone === null) return link;
    const claimed = await this.pool.query(
      `INSERT INTO commerce.order_confirmations (order_id, sms_sent_at)
       VALUES ($1, clock_timestamp())
       ON CONFLICT (order_id) DO UPDATE SET sms_sent_at = clock_timestamp()
         WHERE order_confirmations.sms_sent_at IS NULL
       RETURNING order_id`,
      [orderId],
    );
    if (claimed.rowCount !== 1) return link;
    try {
      await this.sms.send(phone, smsText(locale, totalDzd, link));
    } catch {
      this.logger?.warn({ code: 'ORDER_CONFIRMATION_SMS_FAILED' }, 'confirmation SMS not sent');
    }
    return link;
  }

  /** What the link shows; null when unknown, not live, or older than the link lifetime. */
  public async view(ref: string): Promise<OrderConfirmationView | null> {
    const orderId = this.orderOf(ref);
    if (orderId === null) return null;
    const found = await this.pool.query<{ view: unknown }>(
      `SELECT jsonb_build_object(
         'placedAt', to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'totalMinor', (q.snapshot->>'totalMinor')::bigint,
         'sellerNames', (SELECT jsonb_agg(s->>'sellerName' ORDER BY s->>'sellerId')
                         FROM jsonb_array_elements(q.snapshot->'sellers') s),
         'answer', c.answer,
         'answeredAt', to_char(c.answered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'sellerOrders', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                             'sellerName', so.snapshot->>'sellerName', 'status', so.status)
                           ORDER BY so.snapshot->>'sellerName'), '[]'::jsonb)
                          FROM commerce.seller_orders so WHERE so.order_id = o.id)
       ) AS view
       FROM commerce.orders o
       JOIN commerce.checkout_quotes q ON q.id = o.quote_id
       LEFT JOIN commerce.order_confirmations c ON c.order_id = o.id
       WHERE o.id = $1 AND o.payment_state = 'CASH_ON_DELIVERY'
         AND o.created_at > clock_timestamp() - make_interval(days => $2)`,
      [orderId, LINK_DAYS],
    );
    const row = found.rows[0];
    return row ? OrderConfirmationViewSchema.parse(row.view) : null;
  }

  /** Records the buyer's answer (the first one stays) and returns the view. */
  public async answer(
    ref: string,
    answer: OrderConfirmationAnswer,
  ): Promise<OrderConfirmationView | null> {
    if ((await this.view(ref)) === null) return null;
    await this.pool.query(
      `INSERT INTO commerce.order_confirmations (order_id, answer, answered_at)
       VALUES ($1, $2, clock_timestamp())
       ON CONFLICT (order_id) DO UPDATE SET answer = EXCLUDED.answer,
         answered_at = EXCLUDED.answered_at
         WHERE order_confirmations.answer IS NULL`,
      [this.orderOf(ref), answer],
    );
    return this.view(ref);
  }
}

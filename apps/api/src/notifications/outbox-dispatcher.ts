import { RETURN_LATE_DAYS, type CustomerOrder, type SellerOrder } from '@atlas/contracts';
import { PostgresStockAlertRepository } from '@atlas/commerce';
import { PostgresOutboxQueue, type OutboxClaim } from '@atlas/database';
import type { WhatsAppNotifier } from './whatsapp.js';
import type { Pool } from 'pg';
import type { Logger } from 'pino';

import { CustomerInbox } from './inbox.js';
import type { MarketplaceNotifier } from './marketplace-notifier.js';
import type { PushNotifier } from './push.js';
import { deliverNotificationChannels, type NotificationChannels } from './delivery-channels.js';

/** What the dispatcher reads to build order emails (the order repository). */
export interface DispatcherOrders {
  getSellerOrder(sellerId: string, id: string): Promise<SellerOrder | null>;
  getCustomerOrder(customerId: string, id: string): Promise<CustomerOrder | null>;
}

/** Sellers are reminded of an order still waiting after this long, then once a day. */
export const REMINDER_AFTER_HOURS = 2;
export const REMINDER_EVERY_HOURS = 20;
/** Clients are reminded of a cart that waited this long (owner, 2026-12-18). */
export const CART_REMINDER_AFTER_HOURS = 24;
/** Then once a day while it waits, this many days at most (owner, 2026-12-24). */
export const CART_REMINDER_DAYS = 7;
/** Reminders come between 9:00 and 21:00 in Algiers (UTC+1), never at night. */
export const reminderHour = (now = new Date()): boolean => {
  const hour = (now.getUTCHours() + 1) % 24;
  return hour >= 9 && hour < 21;
};

/**
 * Drains the transactional outbox inside the API process (single-VPS deployment).
 * Live order events become emails: new order (seller, and the buyer's confirmation), status
 * changes (buyer), buyer cancellation (seller), expiry (buyer); staff offer decisions (seller). A failed send is retried with
 * backoff, then parked as FAILED (counted on the staff dashboard and by the VPS monitor).
 * Channels run independently. Durable progress prevents a successful channel being repeated
 * just because another provider failed. Push retains its best-effort provider handling.
 */
export class OutboxDispatcher {
  private readonly queue: PostgresOutboxQueue;
  private readonly stockAlerts: PostgresStockAlertRepository;
  private readonly inbox: CustomerInbox;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  public constructor(
    private readonly pool: Pool,
    private readonly notifier: MarketplaceNotifier | null,
    private readonly logger: Logger,
    private readonly orders: DispatcherOrders,
    private readonly push: PushNotifier | null = null,
    private readonly whatsapp: WhatsAppNotifier | null = null,
  ) {
    this.stockAlerts = new PostgresStockAlertRepository(pool);
    this.inbox = new CustomerInbox(pool, logger);
    this.queue = new PostgresOutboxQueue(pool, 'atlas-api-dispatcher', {
      maxAttempts: 8,
      leaseMs: 120_000,
      baseDelayMs: 5_000,
      maxDelayMs: 600_000,
    });
  }

  private async deliver(claim: OutboxClaim, channels: NotificationChannels): Promise<void> {
    const found = await this.pool.query<{ progress: Record<string, boolean> }>(
      `SELECT notification_progress AS progress FROM platform.outbox_events WHERE event_id = $1`,
      [claim.eventId],
    );
    await deliverNotificationChannels(channels, found.rows[0]?.progress ?? {}, async (channel) => {
      const saved = await this.pool.query(
        `UPDATE platform.outbox_events
         SET notification_progress = notification_progress || jsonb_build_object($3::text, true)
         WHERE event_id = $1 AND locked_by = $2 AND delivery_state = 'PENDING'
           AND locked_until > clock_timestamp()`,
        [claim.eventId, claim.leaseToken, channel],
      );
      if (saved.rowCount !== 1) throw new Error('NOTIFICATION_LEASE_LOST');
    });
  }

  /** Staff approved or refused an offer: the seller is told, with the reason when refused. */
  private async offerDecision(claim: OutboxClaim): Promise<void> {
    const { offerId, sellerId, reason } = claim.data;
    if (this.notifier === null || typeof offerId !== 'string' || typeof sellerId !== 'string')
      return;
    const title = await this.pool.query<{ fr: string; ar: string; en: string | null }>(
      `SELECT p.title_fr AS fr, p.title_ar AS ar, p.title_en AS en
       FROM offers.offers o JOIN catalog.products p ON p.id = o.product_id WHERE o.id = $1`,
      [offerId],
    );
    const row = title.rows[0];
    if (!row) return;
    const refusal =
      claim.eventType === 'offer.rejected' && typeof reason === 'string' ? reason : null;
    await this.notifier.offerDecision(sellerId, offerId, row, refusal);
  }

  /**
   * An offer went live or changed: customers waiting for its product are emailed once it can
   * be bought. Each alert is closed after its email, so a retry never repeats a sent one.
   */
  private async backInStock(claim: OutboxClaim): Promise<void> {
    const { offerId } = claim.data;
    if (typeof offerId !== 'string') return;
    for (const alert of await this.stockAlerts.dueForOffer(offerId)) {
      await this.notifier?.backInStock(alert.customerId, alert);
      // Closed before the in-app and phone notifications (which never fail), so a retry never
      // repeats them.
      if (await this.stockAlerts.markNotified(alert.id)) {
        await this.inbox.backInStock(alert.customerId, alert);
        await this.push?.backInStock(alert.customerId, alert);
      }
    }
  }

  /** A promotion started, was refused, paused (sold out), ends tomorrow or ended. */
  private async promotionNotice(claim: OutboxClaim): Promise<void> {
    const { promotionId, sellerId, reason, renewedAs } = claim.data;
    if (this.notifier === null || typeof promotionId !== 'string' || typeof sellerId !== 'string')
      return;
    const found = await this.pool.query<{
      kind: string;
      fr: string | null;
      ar: string | null;
      en: string | null;
      starts_on: string | null;
      views: number;
      clicks: number;
      orders: number;
    }>(
      `SELECT p.kind, pr.title_fr AS fr, pr.title_ar AS ar, pr.title_en AS en,
         p.starts_on::text AS starts_on, p.views, p.clicks,
         (SELECT count(*) FROM billing.promotion_orders po WHERE po.promotion_id = p.id)::int
           AS orders
       FROM billing.promotions p
       LEFT JOIN offers.offers o ON o.id = p.offer_id
       LEFT JOIN catalog.products pr ON pr.id = o.product_id
       WHERE p.id = $1`,
      [promotionId],
    );
    const row = found.rows[0];
    if (!row) return;
    await this.notifier.promotionNotice(sellerId, claim.eventType, {
      kind: row.kind,
      title: row.fr ? { fr: row.fr, ar: row.ar ?? row.fr, en: row.en } : null,
      startsOn: row.starts_on,
      reason: typeof reason === 'string' ? reason : null,
      renewed: typeof renewedAs === 'string',
      views: row.views,
      clicks: row.clicks,
      orders: row.orders,
    });
  }

  /** A bill is ready, due in 3 days, overdue (shop paused) or paid. */
  private async billNotice(claim: OutboxClaim): Promise<void> {
    const { statementId, sellerId, method, reopened } = claim.data;
    if (this.notifier === null || typeof statementId !== 'string' || typeof sellerId !== 'string')
      return;
    const found = await this.pool.query<{
      reference: string;
      month: string;
      total: string;
      commission: string;
      promotions: string;
      plan: string;
      credit: string;
      due_at: Date;
      status: string;
      details: string;
    }>(
      `SELECT st.reference, to_char(st.month, 'YYYY-MM') AS month, st.total_minor AS total,
         st.commission_minor AS commission, st.promotions_minor AS promotions,
         st.plan_minor AS plan, st.ad_credit_minor AS credit, st.due_at, st.status,
         (SELECT payment_details FROM billing.settings WHERE singleton) AS details
       FROM billing.statements st WHERE st.id = $1 AND st.seller_id = $2`,
      [statementId, sellerId],
    );
    const row = found.rows[0];
    if (!row) return;
    // A reminder or overdue notice for a bill paid meanwhile is not sent.
    if (
      (claim.eventType === 'statement.reminder' || claim.eventType === 'statement.overdue') &&
      row.status !== 'DUE'
    )
      return;
    await this.notifier.billNotice(sellerId, claim.eventType, {
      reference: row.reference,
      month: row.month,
      totalMinor: Number(row.total),
      commissionMinor: Number(row.commission),
      promotionsMinor: Number(row.promotions),
      planMinor: Number(row.plan),
      creditMinor: Number(row.credit),
      dueAt: row.due_at.toISOString(),
      paymentDetails: row.details,
      method: typeof method === 'string' ? method : null,
      reopened: reopened === true,
    });
  }

  private async handle(claim: OutboxClaim): Promise<void> {
    if (claim.eventType.startsWith('promotion.')) {
      await this.promotionNotice(claim);
      return;
    }
    if (claim.eventType.startsWith('statement.')) {
      await this.billNotice(claim);
      return;
    }
    if (claim.eventType === 'offer.activated' || claim.eventType === 'offer.updated')
      await this.backInStock(claim);
    // Followers hear of a followed shop's new product; lists of a lower price (owner, 2026-12-18).
    // (The inbox is written first: `push?.` would skip evaluating its argument.)
    const { offerId } = claim.data;
    if (claim.eventType === 'offer.activated' && typeof offerId === 'string') {
      const news = await this.inbox.newFromFollowedShop(offerId);
      await this.push?.newFromFollowedShop(news);
    }
    if (
      (claim.eventType === 'offer.activated' || claim.eventType === 'offer.updated') &&
      typeof offerId === 'string'
    ) {
      const drops = await this.inbox.priceDrops(offerId);
      await this.push?.priceDrops(drops);
    }
    if (claim.eventType === 'offer.activated' || claim.eventType === 'offer.rejected') {
      await this.offerDecision(claim);
      return;
    }
    if (claim.eventType === 'offer.updated') return;
    // Order conversations do not carry the order data class; recipients enforce consent.
    if (claim.eventType === 'support.case_changed') {
      await this.deliver(claim, {
        whatsapp: () => this.whatsappMessage(claim),
        push: async () => {
          const { caseId } = claim.data;
          if (typeof caseId === 'string' && claim.actorType)
            await this.push?.orderMessage(caseId, Number(claim.aggregateVersion), claim.actorType);
        },
      });
      return;
    }
    const { sellerOrderId, sellerId, orderId, status, dataClass } = claim.data;
    if (dataClass !== 'live' || typeof sellerOrderId !== 'string' || typeof sellerId !== 'string')
      return;
    if (claim.eventType === 'seller_order.routed') {
      const sellerOrder = await this.orders.getSellerOrder(sellerId, sellerOrderId);
      if (!sellerOrder) return;
      // Buyer confirmation remains useful after acceptance; sellers no longer need a new-order alert.
      const awaitingSeller = sellerOrder.status === 'AWAITING_SELLER';
      await this.deliver(claim, {
        sellerEmail: async () => {
          if (awaitingSeller) await this.notifier?.newSellerOrder(sellerOrder);
        },
        customerEmail: async () => {
          // The buyer's confirmation lists every seller, once with the order's first part.
          const first = await this.pool.query<{ customer_id: string; first: boolean }>(
            `SELECT o.customer_id,
               (SELECT min(s2.id::text) FROM commerce.seller_orders s2 WHERE s2.order_id = so.order_id)
                 = so.id::text AS first
             FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
             WHERE so.id = $1`,
            [sellerOrderId],
          );
          const row = first.rows[0];
          if (row?.first && typeof orderId === 'string') {
            const order = await this.orders.getCustomerOrder(row.customer_id, orderId);
            if (order) await this.notifier?.customerOrderPlaced(order, row.customer_id);
          }
        },
        sellerPush: async () => {
          if (awaitingSeller) await this.push?.newSellerOrder(sellerOrder);
        },
        sellerWhatsApp: async () => {
          await this.whatsapp?.newShopOrder(sellerOrderId);
        },
        customerWhatsApp: async () => {
          if (awaitingSeller) await this.whatsapp?.orderStep(sellerOrderId, 'AWAITING_SELLER');
        },
      });
      return;
    }
    if (claim.eventType === 'seller_order.import_stage') {
      const { stage } = claim.data;
      const preorder = await this.orders.getSellerOrder(sellerId, sellerOrderId);
      if (!preorder || typeof stage !== 'string') return;
      await this.deliver(claim, {
        customerEmail: async () => {
          await this.notifier?.customerOrderStatus(preorder, stage);
        },
        customerPush: async () => {
          await this.push?.customerOrderStatus(sellerOrderId, stage);
        },
      });
      return;
    }
    // The shop changed the order (owner, 2026-12-22): the client is told by email and push.
    if (claim.eventType === 'seller_order.edited') {
      const edited = await this.orders.getSellerOrder(sellerId, sellerOrderId);
      if (!edited) return;
      await this.deliver(claim, {
        customerEmail: async () => {
          await this.notifier?.customerOrderStatus(edited, 'EDITED');
        },
        customerPush: async () => {
          await this.push?.customerOrderStatus(sellerOrderId, 'EDITED');
        },
      });
      return;
    }
    // « Modifier le suivi » (owner, 2026-12-24): the client gets the new number.
    if (claim.eventType === 'seller_order.tracking_changed') {
      const shipped = await this.orders.getSellerOrder(sellerId, sellerOrderId);
      if (!shipped) return;
      await this.deliver(claim, {
        customerEmail: async () => {
          await this.notifier?.customerOrderStatus(shipped, 'TRACKING_CHANGED');
        },
        customerPush: async () => {
          await this.push?.customerOrderStatus(sellerOrderId, 'TRACKING_CHANGED');
        },
      });
      return;
    }
    if (claim.eventType !== 'seller_order.progressed' && claim.eventType !== 'seller_order.closed')
      return;
    if (typeof status !== 'string') return;
    const sellerOrder = await this.orders.getSellerOrder(sellerId, sellerOrderId);
    if (!sellerOrder) return;
    await this.deliver(claim, {
      email: async () => {
        if (status === 'EXPIRED') await this.notifier?.sellerOrderExpired(sellerOrderId);
        else if (status === 'CANCELLED') await this.notifier?.sellerOrderCancelled(sellerOrder);
        else await this.notifier?.customerOrderStatus(sellerOrder, status);
      },
      push: async () => {
        if (status !== 'CANCELLED') await this.push?.customerOrderStatus(sellerOrderId, status);
      },
      whatsapp: async () => {
        await this.whatsapp?.orderStep(sellerOrderId, status);
      },
    });
  }

  private async whatsappMessage(claim: OutboxClaim): Promise<void> {
    const { sellerOrderId, caseId } = claim.data;
    if (!this.whatsapp || typeof sellerOrderId !== 'string' || claim.actorType !== 'seller_user')
      return;
    // The event's message version, not the thread's latest message.
    const message = await this.pool.query<{ version: number; body: string }>(
      `SELECT version, body FROM commerce.support_messages
       WHERE case_id = $1 AND version = $2 AND actor_type = 'seller_user'`,
      [caseId, Number(claim.aggregateVersion)],
    );
    const row = message.rows[0];
    if (row) await this.whatsapp.shopMessage(sellerOrderId, row.version, row.body);
  }

  public async drain(): Promise<number> {
    let processed = 0;
    // Lease only work being processed: slow providers must not expire a batch's later leases.
    while (processed < 20) {
      const [claim] = await this.queue.claim(1);
      if (!claim) break;
      processed += 1;
      try {
        await this.handle(claim);
        await this.queue.acknowledge(claim);
      } catch {
        this.logger.warn(
          { code: 'OUTBOX_HANDLER_FAILED', eventType: claim.eventType },
          'outbox retry',
        );
        await this.queue.fail(claim, 'BROKER_UNAVAILABLE', true);
      }
    }
    return processed;
  }

  /**
   * A parcel the customer did not take, still not back after RETURN_LATE_DAYS (owner,
   * 2026-12-24): the shop is told once. The mark is released when the e-mail fails.
   */
  public async lateReturns(): Promise<number> {
    if (this.notifier === null) return 0;
    const due = await this.pool.query<{
      id: string;
      seller_id: string;
      carrier: string;
      days: number;
    }>(
      `UPDATE commerce.parcel_returns r SET reminded_at = clock_timestamp()
       FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
       WHERE so.id = r.seller_order_id AND o.payment_state = 'CASH_ON_DELIVERY'
         AND r.stage = 'RETURNING' AND r.reminded_at IS NULL
         AND r.opened_at < clock_timestamp() - make_interval(days => $1)
       RETURNING so.id, so.seller_id, so.shipment->>'carrier' AS carrier,
         extract(day FROM clock_timestamp() - r.opened_at)::int AS days`,
      [RETURN_LATE_DAYS],
    );
    let sent = 0;
    for (const row of due.rows)
      try {
        await this.notifier.lateReturn(row.seller_id, row);
        sent += 1;
      } catch {
        await this.pool.query(
          'UPDATE commerce.parcel_returns SET reminded_at = NULL WHERE seller_order_id = $1',
          [row.id],
        );
        this.logger.warn({ code: 'LATE_RETURN_FAILED' }, 'late return e-mail failed; will retry');
      }
    return sent;
  }

  /** New items waiting for the Atlas DZ team, pushed to its phones (when push is set up). */
  public async staffAlerts(): Promise<number> {
    return (await this.push?.staffInbox()) ?? 0;
  }

  /**
   * An order still awaiting the seller: e-mail and phone after REMINDER_AFTER_HOURS, then once a
   * day until its deadline (owner, 2026-12-24: 9 of the first 26 orders expired after a single
   * e-mail). From the second one, the team is told once so that somebody calls the shop. Each
   * reminder is claimed first, and released when the e-mail fails.
   */
  public async remind(
    afterHours = REMINDER_AFTER_HOURS,
    everyHours = REMINDER_EVERY_HOURS,
  ): Promise<number> {
    if (this.notifier === null) return 0;
    const due = await this.pool.query<{
      id: string;
      seller_id: string;
      /** As text: a JavaScript date would drop the microseconds and never match again. */
      previous: string | null;
      second: boolean;
    }>(
      `SELECT so.id, so.seller_id, r.sent_at::text AS previous,
         -- The one before was the first: sent on the day the order came (or the next morning).
         COALESCE(r.sent_at < so.created_at + interval '20 hours', false) AS second
       FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
       LEFT JOIN commerce.seller_order_reminders r ON r.seller_order_id = so.id
       WHERE so.status = 'AWAITING_SELLER' AND o.payment_state = 'CASH_ON_DELIVERY'
         AND so.created_at < clock_timestamp() - make_interval(hours => $1)
         AND so.acceptance_deadline > clock_timestamp()
         AND (r.sent_at IS NULL OR r.sent_at < clock_timestamp() - make_interval(hours => $2))
       ORDER BY so.created_at LIMIT 20`,
      [afterHours, everyHours],
    );
    let sent = 0;
    for (const row of due.rows) {
      const claimed = await this.pool.query(
        `INSERT INTO commerce.seller_order_reminders AS r (seller_order_id) VALUES ($1)
         ON CONFLICT (seller_order_id) DO UPDATE SET sent_at = clock_timestamp()
           WHERE r.sent_at = $2::timestamptz`,
        [row.id, row.previous],
      );
      if (claimed.rowCount !== 1) continue;
      try {
        const order = await this.orders.getSellerOrder(row.seller_id, row.id);
        if (order?.status === 'AWAITING_SELLER') {
          await this.notifier.sellerOrderReminder(order);
          await this.push?.sellerOrderReminder(order);
          if (row.second) await this.tellTeam(order);
        }
        sent += 1;
      } catch {
        await (row.previous === null
          ? this.pool.query(
              'DELETE FROM commerce.seller_order_reminders WHERE seller_order_id = $1',
              [row.id],
            )
          : this.pool.query(
              'UPDATE commerce.seller_order_reminders SET sent_at = $2::timestamptz WHERE seller_order_id = $1',
              [row.id, row.previous],
            ));
        this.logger.warn({ code: 'REMINDER_FAILED' }, 'seller reminder failed; will retry');
      }
    }
    return sent;
  }

  /** The team members who see orders get the shop's number, to call it before the order expires. */
  private async tellTeam(order: SellerOrder): Promise<void> {
    const [team, shop] = await Promise.all([
      this.pool.query<{ email: string }>(
        `SELECT DISTINCT c.email FROM identity.user_role_assignments a
         JOIN identity.role_permissions rp ON rp.role_id = a.role_id AND rp.revoked_at IS NULL
         JOIN identity.permissions p ON p.id = rp.permission_id AND p.code = 'admin.orders.view'
         JOIN identity.users u ON u.id = a.user_id AND u.status = 'ACTIVE'
         JOIN identity.password_credentials c ON c.user_id = a.user_id
         WHERE a.actor_type = 'staff' AND a.revoked_at IS NULL
           AND (a.valid_until IS NULL OR a.valid_until > clock_timestamp()) LIMIT 20`,
      ),
      this.pool.query<{ phone: string | null }>(
        `SELECT COALESCE(phone_1, whatsapp_phone, contact_phone) AS phone
         FROM sellers.sellers WHERE id = $1`,
        [order.snapshot.sellerId],
      ),
    ]);
    await this.notifier?.lateOrderForTeam(
      team.rows.map((row) => row.email),
      order,
      shop.rows[0]?.phone ?? null,
    );
  }

  /**
   * Cart reminders (owner, 2026-12-18; once a day since 2026-12-24): a cart that waited
   * CART_REMINDER_AFTER_HOURS, with an item still in stock and no order since, gets a phone
   * notification and an inbox line a day, for CART_REMINDER_DAYS days at most. The e-mail comes
   * with the first one only, and once a week at most. Products left for later after an order
   * count as a new cart. Never for a closed account or a client who turned the reminders off.
   * The cart is claimed first and released if the e-mail fails; a phone never fails it.
   */
  public async cartReminders(afterHours = CART_REMINDER_AFTER_HOURS): Promise<number> {
    const due = await this.pool.query<{
      customer_id: string;
      previous: Date | null;
      first: boolean;
      items: number;
    }>(
      `WITH due AS (
         SELECT c.customer_id, c.reminded_at,
             (c.reminded_at IS NULL OR (c.reminded_at < c.updated_at
               AND c.reminded_at < clock_timestamp() - interval '7 days')) AS first
         FROM commerce.carts c
         JOIN identity.users u ON u.id = c.customer_id AND u.status = 'ACTIVE'
         WHERE c.updated_at <= clock_timestamp() - make_interval(hours => $1)
           AND c.updated_at > clock_timestamp() - make_interval(hours => $1, days => $2)
           AND (c.reminded_at IS NULL
             OR c.reminded_at <= clock_timestamp() - interval '23 hours')
           AND NOT EXISTS (SELECT 1 FROM commerce.cart_reminder_optouts x
             WHERE x.user_id = c.customer_id)
           AND NOT EXISTS (SELECT 1 FROM commerce.orders o
             WHERE o.customer_id = c.customer_id AND o.created_at >= c.updated_at)
           AND EXISTS (SELECT 1 FROM commerce.cart_items i
             JOIN offers.offers f ON f.id = i.offer_id
             WHERE i.customer_id = c.customer_id AND f.status = 'APPROVED'
               AND f.available_quantity > 0)
         ORDER BY c.updated_at LIMIT 20
         FOR UPDATE OF c SKIP LOCKED)
       UPDATE commerce.carts c SET reminded_at = clock_timestamp()
       FROM due WHERE c.customer_id = due.customer_id
       RETURNING c.customer_id, due.reminded_at AS previous, due.first,
         (SELECT count(*)::int FROM commerce.cart_items i WHERE i.customer_id = c.customer_id)
           AS items`,
      [afterHours, CART_REMINDER_DAYS],
    );
    let sent = 0;
    for (const row of due.rows) {
      try {
        if (row.first) await this.notifier?.cartReminder(row.customer_id, row.items);
      } catch {
        await this.pool.query('UPDATE commerce.carts SET reminded_at = $2 WHERE customer_id = $1', [
          row.customer_id,
          row.previous,
        ]);
        this.logger.warn({ code: 'CART_REMINDER_FAILED' }, 'cart reminder failed; will retry');
        continue;
      }
      await this.inbox.cartReminder(row.customer_id, row.items);
      await this.push?.cartReminder(row.customer_id, row.items);
      sent += 1;
    }
    return sent;
  }

  /**
   * Low-stock alerts (owner, 2026-12-18): a live offer at or below its shop's threshold is
   * claimed and its shop e-mailed once (one e-mail per shop listing them); the claim is released
   * if the e-mail fails. Offers back above the threshold can be announced again later.
   */
  public async lowStock(): Promise<number> {
    if (this.notifier === null) return 0;
    await this.pool.query(
      `UPDATE offers.offers o SET low_stock_alerted_at = NULL FROM sellers.sellers s
       WHERE s.id = o.seller_id AND o.low_stock_alerted_at IS NOT NULL
         AND o.available_quantity > s.low_stock_threshold`,
    );
    const due = await this.pool.query<{
      id: string;
      seller_id: string;
      fr: string;
      ar: string;
      en: string | null;
      variant: string | null;
      left: number;
    }>(
      `WITH due AS (
         SELECT o.id FROM offers.offers o JOIN sellers.sellers s ON s.id = o.seller_id
         WHERE o.status = 'APPROVED' AND s.status = 'APPROVED' AND o.low_stock_alerted_at IS NULL
           AND s.low_stock_threshold > 0 AND o.available_quantity <= s.low_stock_threshold
         ORDER BY o.seller_id, o.available_quantity LIMIT 100
         FOR UPDATE OF o SKIP LOCKED)
       UPDATE offers.offers o SET low_stock_alerted_at = clock_timestamp()
       FROM due, catalog.products p, catalog.product_variants v
       WHERE o.id = due.id AND p.id = o.product_id AND v.id = o.variant_id
       RETURNING o.id, o.seller_id, p.title_fr AS fr, p.title_ar AS ar, p.title_en AS en,
         CASE WHEN v.label = '' THEN NULL ELSE v.label END AS variant,
         o.available_quantity AS left`,
    );
    const bySeller = new Map<string, (typeof due.rows)[number][]>();
    for (const row of due.rows)
      bySeller.set(row.seller_id, [...(bySeller.get(row.seller_id) ?? []), row]);
    let sent = 0;
    for (const [sellerId, rows] of bySeller) {
      try {
        await this.notifier.lowStock(
          sellerId,
          rows.map((row) => ({
            title: { fr: row.fr, ar: row.ar, en: row.en },
            variant: row.variant,
            left: row.left,
          })),
        );
        sent += 1;
      } catch {
        await this.pool.query(
          'UPDATE offers.offers SET low_stock_alerted_at = NULL WHERE id = ANY($1::uuid[])',
          [rows.map((row) => row.id)],
        );
        this.logger.warn({ code: 'LOW_STOCK_FAILED' }, 'low-stock e-mail failed; will retry');
      }
    }
    return sent;
  }

  /**
   * Everything that reminds a person of something, never at night (reminderHour). The one entry
   * for both ways of running: this process's timer and the scheduler's tick (vercel.ts).
   */
  public async reminders(now = new Date()): Promise<number> {
    if (!reminderHour(now)) return 0;
    return (await this.remind()) + (await this.cartReminders()) + (await this.lateReturns());
  }

  public start(intervalMs = 5_000): void {
    let ticks = 0;
    this.timer = setInterval(() => {
      if (this.running) return;
      ticks += 1;
      // Reminders are checked every minute; the outbox every tick.
      const work = async () => {
        await this.drain();
        if (ticks % Math.max(1, Math.round(60_000 / intervalMs)) === 0) {
          await this.reminders();
          await this.staffAlerts();
          await this.lowStock();
        }
      };
      this.running = work()
        .catch(() => this.logger.warn({ code: 'OUTBOX_DRAIN_FAILED' }, 'outbox drain failed'))
        .finally(() => {
          this.running = undefined;
        });
    }, intervalMs);
    this.timer.unref();
  }

  public async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }
}

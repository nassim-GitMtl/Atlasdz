import { CloseSellerMessageInputSchema, SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { shortName } from '../notifications/push.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

interface WaitingRow {
  kind: 'ORDER' | 'SHOP';
  thread_id: string;
  seller_order_id: string | null;
  name: string | null;
  product: { fr: string; ar: string } | null;
  body: string;
  at: string;
  total: string;
}

/** Each conversation's last message, when the customer wrote it (staff-resolved cases aside). */
const LAST = `
  SELECT 'ORDER' AS kind, c.id AS thread_id, so.id AS seller_order_id,
    COALESCE(so.delivery_contact, (SELECT cq.snapshot->'deliveryContact'
      FROM commerce.orders o JOIN commerce.checkout_quotes cq ON cq.id = o.quote_id
      WHERE o.id = so.order_id))->>'recipientName' AS name,
    NULL::jsonb AS product, m.body, m.created_at
  FROM commerce.support_cases c
  JOIN commerce.seller_orders so ON so.id = c.seller_order_id
  JOIN commerce.support_messages m ON m.case_id = c.id AND m.version = c.row_version
  WHERE so.seller_id = $1 AND c.status <> 'RESOLVED' AND m.actor_type = 'customer'
  UNION ALL
  SELECT 'SHOP', t.id, NULL, NULL,
    CASE WHEN p.id IS NULL THEN NULL
      ELSE jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar) END,
    m.body, m.created_at
  FROM commerce.shop_threads t
  JOIN LATERAL (SELECT body, author, created_at FROM commerce.shop_thread_messages
    WHERE thread_id = t.id ORDER BY created_at DESC, id DESC LIMIT 1) m ON m.author = 'CUSTOMER'
  LEFT JOIN catalog.products p ON p.id = t.product_id
  WHERE t.seller_id = $1`;

/**
 * « À répondre » (owner, 2026-12-23): the customer conversations a shop has neither answered nor
 * closed, order ones and those before an order, for the message list, its counter and the bell.
 * Opening a conversation does not remove it from here.
 */
@Controller('api/v1/seller/messages')
@RequirePermission('support.manage')
export class SellerMessagesController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private shop(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    return { sellerId: p.scope.id, userId: p.userId };
  }

  @Get('waiting')
  @RateLimited('authenticated', 'commerce.seller_messages.waiting')
  public async waiting(@Req() req: AuthenticatedRequest) {
    const { sellerId } = this.shop(req);
    const rows = await this.database.pool.query<WaitingRow>(
      `SELECT w.kind, w.thread_id, w.seller_order_id, w.name, w.product, w.body,
         to_char(w.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at,
         count(*) OVER ()::text AS total
       FROM (${LAST}) w
       LEFT JOIN commerce.seller_message_closures x
         ON x.seller_id = $1 AND x.kind = w.kind AND x.thread_id = w.thread_id
       -- The pages show and send back milliseconds.
       WHERE x.closed_until IS NULL
         OR date_trunc('milliseconds', w.created_at) > x.closed_until
       ORDER BY w.created_at DESC, w.thread_id LIMIT 100`,
      [sellerId],
    );
    // Closed, with nothing written since, by the customer or the shop (owner, 2026-12-24).
    const closed = await this.database.pool.query<{ thread_id: string }>(
      `SELECT x.thread_id FROM commerce.seller_message_closures x
       WHERE x.seller_id = $1 AND CASE x.kind
         WHEN 'ORDER' THEN NOT EXISTS (SELECT 1 FROM commerce.support_messages m
           WHERE m.case_id = x.thread_id
             AND date_trunc('milliseconds', m.created_at) > x.closed_until)
         WHEN 'SHOP' THEN NOT EXISTS (SELECT 1 FROM commerce.shop_thread_messages m
           WHERE m.thread_id = x.thread_id
             AND date_trunc('milliseconds', m.created_at) > x.closed_until)
         ELSE false END
       ORDER BY x.closed_at DESC LIMIT 500`,
      [sellerId],
    );
    return {
      closed: closed.rows.map((row) => row.thread_id),
      count: Number(rows.rows[0]?.total ?? 0),
      items: rows.rows.map((row) => ({
        kind: row.kind,
        threadId: row.thread_id,
        sellerOrderId: row.seller_order_id,
        // Before an order the shop never learns who writes: the thread's short label.
        name:
          row.kind === 'SHOP'
            ? `Client ${row.thread_id.slice(0, 4).toUpperCase()}`
            : row.name === null
              ? null
              : shortName(row.name, 'fr'),
        product: row.product,
        body: row.body.slice(0, 200),
        at: row.at,
      })),
    };
  }

  /** « Fermer — c'est réglé »; a new message from the customer opens it again. */
  @Post('close')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.seller_messages.close')
  public async close(@Req() req: AuthenticatedRequest, @Body() raw: unknown) {
    const { sellerId, userId } = this.shop(req);
    const input = CloseSellerMessageInputSchema.safeParse(raw);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const { kind, threadId, at } = input.data;
    const saved = await this.database.pool.query(
      `INSERT INTO commerce.seller_message_closures AS x
         (seller_id, kind, thread_id, closed_until, closed_by)
       SELECT $1, $2, $3, LEAST(COALESCE($4::timestamptz, clock_timestamp()), clock_timestamp()), $5
       WHERE CASE $2::text
         WHEN 'ORDER' THEN EXISTS (SELECT 1 FROM commerce.support_cases c
           JOIN commerce.seller_orders so ON so.id = c.seller_order_id
           WHERE c.id = $3 AND so.seller_id = $1)
         WHEN 'SHOP' THEN EXISTS (SELECT 1 FROM commerce.shop_threads t
           WHERE t.id = $3 AND t.seller_id = $1)
         ELSE EXISTS (SELECT 1 FROM catalog.product_questions q
           JOIN offers.offers o ON o.product_id = q.product_id
           WHERE q.id = $3 AND o.seller_id = $1)
       END
       ON CONFLICT (seller_id, kind, thread_id) DO UPDATE
         SET closed_until = GREATEST(x.closed_until, EXCLUDED.closed_until),
           closed_by = EXCLUDED.closed_by, closed_at = clock_timestamp()`,
      [sellerId, kind, threadId, at ?? null, userId],
    );
    if (saved.rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { closed: true };
  }
}

import {
  LostReturnInputSchema,
  ParcelReturnListSchema,
  ParcelReturnSchema,
  ReceiveReturnInputSchema,
  RETURN_LATE_DAYS,
  ReturnViewSchema,
  SafeApplicationError,
  UuidSchema,
  type LostReturnInput,
  type ParcelReturn,
  type ParcelReturnList,
  type ReceiveReturnInput,
  type ReturnView,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const time = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const LATE = `(r.stage = 'RETURNING'
  AND r.opened_at < clock_timestamp() - interval '${RETURN_LATE_DAYS} days')`;

/** One return as the shop and the team read it; pieces come from the stock taken at shipping. */
const ROW = `jsonb_build_object('sellerOrderId', r.seller_order_id, 'stage', r.stage,
  'reason', r.reason, 'openedAt', ${time('r.opened_at')}, 'closedAt', ${time('r.closed_at')},
  'late', ${LATE}, 'feeMinor', r.fee_minor, 'note', r.note,
  'suggestedFeeMinor', (SELECT p.fee_minor FROM commerce.parcel_returns p
    JOIN commerce.seller_orders po ON po.id = p.seller_order_id
    WHERE p.seller_id = r.seller_id AND p.fee_minor IS NOT NULL
      AND lower(po.shipment->>'carrier') = lower(so.shipment->>'carrier')
    ORDER BY p.closed_at DESC LIMIT 1),
  'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('offerId', sent.offer_id,
      'title', line.item->'title', 'variantLabel', line.item->'variantLabel', 'sent', sent.pieces,
      'restocked', (SELECT (back->>'restocked')::int FROM jsonb_array_elements(r.items) back
        WHERE back->>'offerId' = sent.offer_id::text LIMIT 1)) ORDER BY line.position)
    FROM (SELECT offer_id, sum(quantity)::int AS pieces FROM commerce.stock_reservations
      WHERE seller_order_id = r.seller_order_id AND consumed_at IS NOT NULL
      GROUP BY offer_id) sent
    JOIN LATERAL (SELECT item, position
      FROM jsonb_array_elements(so.snapshot->'items') WITH ORDINALITY AS i(item, position)
      WHERE item->>'offerId' = sent.offer_id::text ORDER BY position LIMIT 1) line ON true),
    '[]'::jsonb),
  'customer', COALESCE(so.delivery_contact, (SELECT cq.snapshot->'deliveryContact'
    FROM commerce.orders o JOIN commerce.checkout_quotes cq ON cq.id = o.quote_id
    WHERE o.id = so.order_id))->>'recipientName',
  'carrier', so.shipment->>'carrier', 'trackingReference', so.shipment->>'trackingReference',
  'totalMinor', (so.snapshot->>'totalMinor')::bigint,
  'depositMinor', (SELECT p.deposit_minor FROM commerce.preorder_imports p
    WHERE p.seller_order_id = so.id),
  'seller', jsonb_build_object('id', so.seller_id, 'name', so.snapshot->>'sellerName'))`;
const FROM = `FROM commerce.parcel_returns r JOIN commerce.seller_orders so ON so.id = r.seller_order_id`;
const VIEWS: Record<ReturnView, string> = {
  RETURNING: `r.stage = 'RETURNING'`,
  LATE,
  RECEIVED: `r.stage = 'RECEIVED'`,
  LOST: `r.stage = 'LOST'`,
};

/** Parcels the customer did not take (owner, 2026-12-24): followed until back in stock or lost. */
export class ParcelReturns {
  public constructor(private readonly pool: Pool) {}

  /** `sellerId` null: every shop (the team). Oldest first while returning, else newest first. */
  public async list(sellerId: string | null, view: ReturnView): Promise<ParcelReturnList> {
    const open = view === 'RETURNING' || view === 'LATE';
    const [items, totals] = await Promise.all([
      this.pool.query<{ value: unknown }>(
        `SELECT ${ROW} AS value ${FROM}
         WHERE ($1::uuid IS NULL OR r.seller_id = $1) AND ${VIEWS[view]}
         ORDER BY ${open ? 'r.opened_at' : 'r.closed_at DESC'}, r.seller_order_id LIMIT 200`,
        [sellerId],
      ),
      this.pool.query<{ value: unknown }>(
        `SELECT jsonb_build_object(
           'returning', count(*) FILTER (WHERE r.stage = 'RETURNING'),
           'late', count(*) FILTER (WHERE ${LATE}),
           'received', count(*) FILTER (WHERE r.stage = 'RECEIVED'),
           'lost', count(*) FILTER (WHERE r.stage = 'LOST'),
           'fees30dMinor', COALESCE(sum(r.fee_minor) FILTER (
             WHERE r.closed_at > clock_timestamp() - interval '30 days'), 0)) AS value
         FROM commerce.parcel_returns r WHERE $1::uuid IS NULL OR r.seller_id = $1`,
        [sellerId],
      ),
    ]);
    return ParcelReturnListSchema.parse({
      items: items.rows.map((row) => row.value),
      totals: totals.rows[0]?.value,
    });
  }

  public async get(sellerId: string | null, sellerOrderId: string): Promise<ParcelReturn | null> {
    const row = await this.pool.query<{ value: unknown }>(
      `SELECT ${ROW} AS value ${FROM}
       WHERE r.seller_order_id = $2 AND ($1::uuid IS NULL OR r.seller_id = $1)`,
      [sellerId, sellerOrderId],
    );
    return row.rows[0] ? ParcelReturnSchema.parse(row.rows[0].value) : null;
  }

  /** « Colis reçu » (pieces back in stock) or « Colis perdu ». A received parcel is final. */
  public async close(input: {
    sellerId: string;
    userId: string;
    sellerOrderId: string;
    correlationId: string;
    received: ReceiveReturnInput | null;
    lost: LostReturnInput | null;
  }): Promise<ParcelReturn> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<{ stage: string }>(
        `SELECT stage FROM commerce.parcel_returns
         WHERE seller_order_id = $1 AND seller_id = $2 FOR UPDATE`,
        [input.sellerOrderId, input.sellerId],
      );
      const stage = locked.rows[0]?.stage;
      if (stage === undefined) throw new SafeApplicationError('ORDER_NOT_FOUND');
      // Received once; a lost parcel may still turn up.
      if (stage === 'RECEIVED' || (stage === 'LOST' && input.lost))
        throw new SafeApplicationError('ORDER_STATE_CONFLICT');
      if (input.received) {
        const sent = await client.query<{ offer_id: string; pieces: number }>(
          `SELECT offer_id, sum(quantity)::int AS pieces FROM commerce.stock_reservations
           WHERE seller_order_id = $1 AND consumed_at IS NOT NULL GROUP BY offer_id
           ORDER BY offer_id`,
          [input.sellerOrderId],
        );
        const back = new Map(input.received.items.map((item) => [item.offerId, item.restocked]));
        if (
          back.size !== input.received.items.length ||
          back.size !== sent.rows.length ||
          sent.rows.some((row) => (back.get(row.offer_id) ?? Infinity) > row.pieces)
        )
          throw new SafeApplicationError('VALIDATION_FAILED');
        for (const row of sent.rows) {
          const pieces = back.get(row.offer_id) ?? 0;
          if (pieces > 0)
            await client.query(
              `UPDATE offers.offers SET row_version = row_version + 1,
                 available_quantity = LEAST(1000000, available_quantity + $2) WHERE id = $1`,
              [row.offer_id, pieces],
            );
        }
      }
      const details = input.received ?? input.lost ?? {};
      await client.query(
        `UPDATE commerce.parcel_returns SET stage = $2, closed_at = clock_timestamp(),
           closed_by = $3, fee_minor = COALESCE($4, fee_minor), note = COALESCE($5, note),
           items = $6::jsonb WHERE seller_order_id = $1`,
        [
          input.sellerOrderId,
          input.received ? 'RECEIVED' : 'LOST',
          input.userId,
          details.feeMinor ?? null,
          details.note ?? null,
          JSON.stringify(input.received?.items ?? []),
        ],
      );
      await client.query(
        `INSERT INTO platform.audit_events (actor_type, actor_id, scope_snapshot, action, outcome,
           entity_type, entity_id, correlation_id, after_data)
         VALUES ('seller_user', $1, $2, $3, 'SUCCEEDED', 'seller_order', $4, $5, $6)`,
        [
          input.userId,
          JSON.stringify({ type: 'SELLER', id: input.sellerId }),
          input.received ? 'parcel_return.received' : 'parcel_return.lost',
          input.sellerOrderId,
          input.correlationId,
          JSON.stringify(details),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const saved = await this.get(input.sellerId, input.sellerOrderId);
    if (!saved) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return saved;
  }
}

const viewOf = (value: string | undefined): ReturnView => {
  const view = ReturnViewSchema.safeParse(value ?? 'RETURNING');
  if (!view.success) throw new SafeApplicationError('VALIDATION_FAILED');
  return view.data;
};
const orderId = (value: string) => {
  if (!UuidSchema.safeParse(value).success) throw new SafeApplicationError('ORDER_NOT_FOUND');
  return value;
};
function seller(req: AuthenticatedRequest) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}

@Controller('api/v1/seller/returns')
@RequirePermission('order.read', { minimumAssurance: 'MFA' })
export class SellerReturnsController {
  private readonly returns: ParcelReturns;
  public constructor(@Inject(SharedDatabasePool) database: SharedDatabasePool) {
    this.returns = new ParcelReturns(database.pool);
  }

  @Get()
  @RateLimited('authenticated', 'commerce.seller_returns.read')
  public async list(@Req() req: Request, @Query('view') view?: string) {
    return this.returns.list(seller(req).sellerId, viewOf(view));
  }

  @Get(':sellerOrderId')
  @RateLimited('authenticated', 'commerce.seller_returns.read')
  public async get(@Req() req: Request, @Param('sellerOrderId') id: string) {
    const found = await this.returns.get(seller(req).sellerId, orderId(id));
    if (!found) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return found;
  }

  @Post(':sellerOrderId/receive')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_returns.write')
  public async receive(
    @Req() req: Request,
    @Param('sellerOrderId') id: string,
    @Body() raw: unknown,
  ) {
    const input = ReceiveReturnInputSchema.safeParse(raw);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return this.returns.close({
      ...seller(req),
      sellerOrderId: orderId(id),
      correlationId: req.correlationId,
      received: input.data,
      lost: null,
    });
  }

  @Post(':sellerOrderId/lost')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_returns.write')
  public async lost(@Req() req: Request, @Param('sellerOrderId') id: string, @Body() raw: unknown) {
    const input = LostReturnInputSchema.safeParse(raw);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return this.returns.close({
      ...seller(req),
      sellerOrderId: orderId(id),
      correlationId: req.correlationId,
      received: null,
      lost: input.data,
    });
  }
}

/** The team sees every shop's returns, read-only. */
@Controller('api/v1/admin/returns')
@RequirePermission('admin.orders.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
export class AdminReturnsController {
  private readonly returns: ParcelReturns;
  public constructor(@Inject(SharedDatabasePool) database: SharedDatabasePool) {
    this.returns = new ParcelReturns(database.pool);
  }

  @Get()
  @RateLimited('authenticated', 'admin.returns.read')
  public async list(@Req() req: Request, @Query('view') view?: string) {
    if (getRequestPrincipal(req).actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    return this.returns.list(null, viewOf(view));
  }

  @Get(':sellerOrderId')
  @RateLimited('authenticated', 'admin.returns.read')
  public async get(@Req() req: Request, @Param('sellerOrderId') id: string) {
    if (getRequestPrincipal(req).actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    const found = await this.returns.get(null, orderId(id));
    if (!found) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return found;
  }
}

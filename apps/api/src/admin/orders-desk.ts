import { SafeApplicationError, UuidSchema } from '@atlas/contracts';
import { Controller, Get, Inject, Param, Query, Req } from '@nestjs/common';
import type { Pool } from 'pg';

import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from '../commerce/order-infrastructure.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** Orders still waiting for the seller after this long are "late" (as the seller reminder). */
export const LATE_AFTER_HOURS = 6;
const OPEN = ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_REPORTED'];
const CLOSED = ['REJECTED', 'CANCELLED', 'EXPIRED'];
const STATUSES = [...OPEN, 'DELIVERED', 'DELIVERY_FAILED', ...CLOSED];
const PAGE = 50;
const SHOP_PHONE = 'COALESCE(s.phone_1, s.whatsapp_phone, s.contact_phone)';

export interface AdminOrderRow {
  readonly sellerOrderId: string;
  readonly orderId: string;
  readonly status: string;
  readonly createdAt: string;
  readonly acceptanceDeadline: string;
  readonly late: boolean;
  readonly totalMinor: number;
  /** `phone`: the shop's own number, to call it; null when it saved none. */
  readonly seller: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly phone: string | null;
  };
  readonly buyer: {
    readonly email: string | null;
    readonly name: string | null;
    readonly phone: string | null;
  };
  /** Test orders (no cash on delivery) are kept apart from real ones. */
  readonly live: boolean;
}

/** `(createdAt, id)` of the last row shown: the next page starts strictly before it. */
const encodeCursor = (createdAt: string, id: string) =>
  Buffer.from(`${createdAt}|${id}`).toString('base64url');
function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  const [createdAt, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (!createdAt || !id || Number.isNaN(Date.parse(createdAt)) || !UuidSchema.safeParse(id).success)
    return null;
  return { createdAt, id };
}

/**
 * The orders desk: every order across shops, for staff handling support. Read-only: orders stay
 * the seller's and the buyer's to change. Search by reference (the short code shown everywhere,
 * at least 6 characters), buyer email, or phone (its last 9 digits).
 */
export class AdminOrdersDesk {
  public constructor(private readonly pool: Pool) {}

  public async list(input: {
    query?: string | undefined;
    view?: string | undefined;
    cursor?: string | undefined;
  }): Promise<{ items: AdminOrderRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    const view = input.view ?? 'all';
    if (view === 'open') where.push(`so.status = ANY(${add(OPEN)}::text[])`);
    else if (view === 'closed') where.push(`so.status = ANY(${add(CLOSED)}::text[])`);
    else if (view === 'failed') where.push(`so.status = 'DELIVERY_FAILED'`);
    else if (view === 'late')
      where.push(
        `so.status = 'AWAITING_SELLER' AND so.created_at < clock_timestamp() - make_interval(hours => ${add(LATE_AFTER_HOURS)})`,
      );
    else if (STATUSES.includes(view)) where.push(`so.status = ${add(view)}`);
    else if (view !== 'all') throw new SafeApplicationError('VALIDATION_FAILED');

    const query = (input.query ?? '').trim().toLowerCase();
    if (query !== '') {
      const digits = query.replace(/\D/g, '');
      if (/^[0-9a-f-]{6,36}$/.test(query) && !/^[0-9]{9,}$/.test(query))
        where.push(
          `(so.id::text LIKE ${add(`${query}%`)} OR so.order_id::text LIKE ${add(`${query}%`)})`,
        );
      else if (query.includes('@')) where.push(`lower(c.email) = ${add(query)}`);
      else if (digits.length >= 9)
        where.push(
          `right(regexp_replace(cq.snapshot->'deliveryContact'->>'phone', '[^0-9]', '', 'g'), 9) = ${add(digits.slice(-9))}`,
        );
      else throw new SafeApplicationError('VALIDATION_FAILED');
    }
    if (input.cursor !== undefined) {
      const cursor = decodeCursor(input.cursor);
      if (cursor === null) throw new SafeApplicationError('VALIDATION_FAILED');
      where.push(
        `(so.created_at, so.id) < (${add(cursor.createdAt)}::timestamptz, ${add(cursor.id)}::uuid)`,
      );
    }
    const rows = await this.pool.query<{
      id: string;
      order_id: string;
      status: string;
      created_at: Date;
      acceptance_deadline: Date;
      late: boolean;
      total_minor: string | null;
      seller_id: string;
      seller_name: string;
      seller_slug: string;
      seller_phone: string | null;
      email: string | null;
      name: string | null;
      phone: string | null;
      live: boolean;
    }>(
      `SELECT so.id, so.order_id, so.status, so.created_at, so.acceptance_deadline,
         (so.status = 'AWAITING_SELLER'
           AND so.created_at < clock_timestamp() - make_interval(hours => ${add(LATE_AFTER_HOURS)})) AS late,
         so.snapshot->>'totalMinor' AS total_minor,
         s.id AS seller_id, s.name AS seller_name, s.slug AS seller_slug,
         ${SHOP_PHONE} AS seller_phone, c.email, cq.snapshot->'deliveryContact'->>'recipientName' AS name,
         cq.snapshot->'deliveryContact'->>'phone' AS phone,
         o.payment_state = 'CASH_ON_DELIVERY' AS live
       FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       JOIN commerce.checkout_quotes cq ON cq.id = o.quote_id
       JOIN sellers.sellers s ON s.id = so.seller_id
       LEFT JOIN identity.password_credentials c ON c.user_id = o.customer_id
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY so.created_at DESC, so.id DESC
       LIMIT ${PAGE + 1}`,
      params,
    );
    const items = rows.rows.slice(0, PAGE).map((row) => ({
      sellerOrderId: row.id,
      orderId: row.order_id,
      status: row.status,
      createdAt: row.created_at.toISOString(),
      acceptanceDeadline: row.acceptance_deadline.toISOString(),
      late: row.late,
      totalMinor: Number(row.total_minor ?? 0),
      seller: {
        id: row.seller_id,
        name: row.seller_name,
        slug: row.seller_slug,
        phone: row.seller_phone,
      },
      buyer: { email: row.email, name: row.name, phone: row.phone },
      live: row.live,
    }));
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.rows.length > PAGE && last ? encodeCursor(last.createdAt, last.sellerOrderId) : null,
    };
  }

  /** The shop, the buyer's account and whether the order still waits too long. */
  public async context(sellerOrderId: string) {
    const result = await this.pool.query<{
      seller_id: string;
      seller_name: string;
      seller_slug: string;
      seller_phone: string | null;
      seller_email: string | null;
      email: string | null;
      late: boolean;
    }>(
      `SELECT s.id AS seller_id, s.name AS seller_name, s.slug AS seller_slug, c.email,
         ${SHOP_PHONE} AS seller_phone,
         (SELECT k.email FROM identity.user_role_assignments a
            JOIN identity.password_credentials k ON k.user_id = a.user_id
          WHERE a.scope_type = 'SELLER' AND a.scope_id = s.id AND a.revoked_at IS NULL
          ORDER BY a.valid_from LIMIT 1) AS seller_email,
         (so.status = 'AWAITING_SELLER'
           AND so.created_at < clock_timestamp() - make_interval(hours => $2)) AS late
       FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       JOIN sellers.sellers s ON s.id = so.seller_id
       LEFT JOIN identity.password_credentials c ON c.user_id = o.customer_id
       WHERE so.id = $1`,
      [sellerOrderId, LATE_AFTER_HOURS],
    );
    return result.rows[0] ?? null;
  }

  /** Staff opening an order (buyer contact details) is recorded. */
  public async recordView(sellerOrderId: string, staffId: string, correlationId: string) {
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, action, outcome, entity_type, entity_id, correlation_id)
       VALUES ('staff', $1, 'admin.order_viewed', 'SUCCEEDED', 'seller_order', $2, $3)`,
      [staffId, sellerOrderId, correlationId],
    );
  }
}

const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

@Controller('api/v1/admin/orders')
export class AdminOrdersController {
  private readonly desk: AdminOrdersDesk;

  public constructor(
    @Inject(SharedDatabasePool) database: SharedDatabasePool,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
  ) {
    this.desk = new AdminOrdersDesk(database.pool);
  }

  private staff(request: AuthenticatedRequest): string {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    return principal.userId;
  }

  @Get()
  @RequirePermission('admin.orders.view', GLOBAL)
  @RateLimited('authenticated', 'admin.orders.list')
  public async list(
    @Req() request: AuthenticatedRequest,
    @Query('q') query?: string,
    @Query('view') view?: string,
    @Query('cursor') cursor?: string,
  ) {
    this.staff(request);
    if ((query?.length ?? 0) > 254 || (cursor?.length ?? 0) > 200)
      throw new SafeApplicationError('VALIDATION_FAILED');
    return this.desk.list({ query, view, cursor });
  }

  @Get(':sellerOrderId')
  @RequirePermission('admin.orders.view', GLOBAL)
  @RateLimited('authenticated', 'admin.orders.read')
  public async read(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerOrderId') sellerOrderId: string,
  ) {
    const staffId = this.staff(request);
    if (!UuidSchema.safeParse(sellerOrderId).success)
      throw new SafeApplicationError('ORDER_NOT_FOUND');
    const context = await this.desk.context(sellerOrderId);
    if (context === null) throw new SafeApplicationError('ORDER_NOT_FOUND');
    const order = await this.orders.getSellerOrder(context.seller_id, sellerOrderId);
    if (order === null) throw new SafeApplicationError('ORDER_NOT_FOUND');
    await this.desk.recordView(sellerOrderId, staffId, request.correlationId);
    return {
      order,
      seller: {
        id: context.seller_id,
        name: context.seller_name,
        slug: context.seller_slug,
        phone: context.seller_phone,
        email: context.seller_email,
      },
      buyerEmail: context.email,
      late: context.late,
    };
  }
}

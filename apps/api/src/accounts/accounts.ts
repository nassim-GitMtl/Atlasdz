import {
  AccountsSchema,
  AddExpenseInputSchema,
  MonthSchema,
  OfferCostListSchema,
  SafeApplicationError,
  SaveCostsInputSchema,
  UuidSchema,
  type Accounts,
  type AddExpenseInput,
  type SaveCostsInput,
} from '@atlas/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Pool } from 'pg';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { BillingService } from '../billing/billing.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

const LOCAL_MONTH = (column: string) =>
  `to_char(${column} AT TIME ZONE 'Africa/Algiers', 'YYYY-MM')`;
/**
 * The purchase price of a piece when an order was placed: the last one known then, or the first
 * one given afterwards (a shop that starts today also sees its earlier sales).
 */
const COST_AT = (offer: string, at: string) => `(SELECT c.cost_minor FROM sellers.offer_costs c
  WHERE c.offer_id = ${offer}
  ORDER BY (c.valid_from <= ${at}) DESC,
    CASE WHEN c.valid_from <= ${at} THEN c.valid_from END DESC, c.valid_from LIMIT 1)`;

/** Pieces of each delivered order, with their share of its discounts and their purchase price. */
const SOLD = `
  SELECT ${LOCAL_MONTH('so.closed_at')} AS month, so.id AS order_id, line.offer_id, line.title,
    line.variant, line.pieces,
    line.gross * ((so.snapshot->>'totalMinor')::numeric - (so.snapshot->>'shippingFeeMinor')::numeric)
      / NULLIF((so.snapshot->>'itemsSubtotalMinor')::numeric, 0) AS sales,
    ${COST_AT('line.offer_id', 'so.created_at')} * line.pieces AS cost
  FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
  CROSS JOIN LATERAL (SELECT (i->>'offerId')::uuid AS offer_id, i->'title' AS title,
      i->>'variantLabel' AS variant,
      (i->>'quantity')::int * COALESCE((i->>'packSize')::int, 1) AS pieces,
      (i->>'unitPriceMinor')::numeric * (i->>'quantity')::int AS gross
    FROM jsonb_array_elements(so.snapshot->'items') i) line
  WHERE so.seller_id = $1 AND so.status = 'DELIVERED' AND o.payment_state = 'CASH_ON_DELIVERY'
    AND ${LOCAL_MONTH('so.closed_at')} = ANY($2::text[])`;

/** Returned parcels closed in a month: what they cost, and the pieces that did not come back. */
const RETURNED = `
  SELECT ${LOCAL_MONTH('r.closed_at')} AS month, r.seller_order_id, r.fee_minor AS fee,
    (SELECT COALESCE(sum((sent.pieces - COALESCE((SELECT (back->>'restocked')::int
          FROM jsonb_array_elements(r.items) back
          WHERE back->>'offerId' = sent.offer_id::text LIMIT 1), 0))
        * COALESCE(${COST_AT('sent.offer_id', 'so.created_at')}, 0)), 0)
      FROM (SELECT offer_id, sum(quantity)::int AS pieces FROM commerce.stock_reservations
        WHERE seller_order_id = r.seller_order_id AND consumed_at IS NOT NULL
        GROUP BY offer_id) sent) AS lost
  FROM commerce.parcel_returns r JOIN commerce.seller_orders so ON so.id = r.seller_order_id
  WHERE r.seller_id = $1 AND r.closed_at IS NOT NULL
    AND ${LOCAL_MONTH('r.closed_at')} = ANY($2::text[])`;

/** `month` and the five before it, oldest first. */
export function lastSix(month: string): string[] {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(year, number - 6 + index, 1)).toISOString().slice(0, 7),
  );
}

export class SellerAccounts {
  private readonly billing: BillingService;
  public constructor(private readonly pool: Pool) {
    this.billing = new BillingService(pool);
  }

  public async month(sellerId: string, asked?: string): Promise<Accounts> {
    const today = await this.pool.query<{ month: string }>(
      `SELECT ${LOCAL_MONTH('clock_timestamp()')} AS month`,
    );
    const now = today.rows[0]?.month ?? '';
    const month = asked ?? now;
    if (month > now) throw new SafeApplicationError('VALIDATION_FAILED');
    const months = lastSix(month);
    const values = [sellerId, months];
    const [sold, returned, expenses, orders, open, stock, products, bills] = await Promise.all([
      this.pool.query<{
        month: string;
        pieces: number;
        sales: string;
        cost: string;
        missing: number;
      }>(
        `SELECT month, sum(pieces)::int AS pieces, round(sum(sales)) AS sales,
           COALESCE(sum(cost), 0) AS cost,
           COALESCE(sum(pieces) FILTER (WHERE cost IS NULL), 0)::int AS missing
         FROM (${SOLD}) s GROUP BY month`,
        values,
      ),
      this.pool.query<{ month: string; fees: string; lost: string }>(
        `SELECT month, COALESCE(sum(fee), 0) AS fees, sum(lost) AS lost
         FROM (${RETURNED}) r GROUP BY month`,
        values,
      ),
      // A monthly expense counts in each month from its first until it is stopped.
      this.pool.query<{ month: string; items: Accounts['expenses']; total: string }>(
        `SELECT m.month, sum(e.amount_minor) AS total,
           jsonb_agg(jsonb_build_object('id', e.id, 'category', e.category,
             'amountMinor', e.amount_minor, 'spentOn', e.spent_on::text, 'monthly', e.monthly,
             'note', e.note) ORDER BY e.spent_on DESC, e.created_at DESC) AS items
         FROM unnest($2::text[]) AS m(month) JOIN sellers.expenses e ON e.seller_id = $1
           AND CASE WHEN e.monthly THEN to_char(e.spent_on, 'YYYY-MM') <= m.month
               AND (e.ends_before IS NULL OR m.month < to_char(e.ends_before, 'YYYY-MM'))
             ELSE to_char(e.spent_on, 'YYYY-MM') = m.month END
         GROUP BY m.month`,
        values,
      ),
      this.pool.query<{ delivered: number; failed: number; free: number; shipping: string }>(
        `SELECT count(*) FILTER (WHERE so.status = 'DELIVERED')::int AS delivered,
           count(*) FILTER (WHERE so.status = 'DELIVERY_FAILED')::int AS failed,
           count(*) FILTER (WHERE so.status = 'DELIVERED'
             AND (so.snapshot->>'shippingFeeMinor')::bigint = 0)::int AS free,
           COALESCE(sum((so.snapshot->>'shippingFeeMinor')::bigint)
             FILTER (WHERE so.status = 'DELIVERED'), 0) AS shipping
         FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
         WHERE so.seller_id = $1 AND o.payment_state = 'CASH_ON_DELIVERY'
           AND ${LOCAL_MONTH('so.closed_at')} = $2`,
        [sellerId, month],
      ),
      this.pool.query<{ orders: number; amount: string }>(
        `SELECT count(*)::int AS orders, COALESCE(sum((so.snapshot->>'totalMinor')::bigint
             - COALESCE(p.deposit_minor, 0)), 0) AS amount
         FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
         LEFT JOIN commerce.preorder_imports p ON p.seller_order_id = so.id
         WHERE so.seller_id = $1 AND o.payment_state = 'CASH_ON_DELIVERY'
           AND so.status IN ('ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_REPORTED')`,
        [sellerId],
      ),
      this.pool.query<{ pieces: string; cost: string; sales: string; missing: number }>(
        `SELECT COALESCE(sum(q.n), 0) AS pieces, COALESCE(sum(q.n * q.cost), 0) AS cost,
           COALESCE(sum(q.n::bigint * q.price), 0) AS sales,
           count(*) FILTER (WHERE q.cost IS NULL)::int AS missing
         FROM (SELECT o.available_quantity AS n, o.price_minor AS price,
             ${COST_AT('o.id', 'clock_timestamp()')} AS cost
           FROM offers.offers o WHERE o.seller_id = $1 AND o.available_quantity > 0
             AND o.status = 'APPROVED') q`,
        [sellerId],
      ),
      this.pool.query<{ value: Accounts['products'][number] }>(
        `SELECT jsonb_build_object('offerId', offer_id, 'title', (array_agg(title))[1],
           'variantLabel', (array_agg(variant))[1], 'pieces', sum(pieces),
           'salesMinor', round(sum(sales)),
           'costMinor', CASE WHEN count(*) = count(cost) THEN sum(cost) END,
           'profitMinor', CASE WHEN count(*) = count(cost) THEN round(sum(sales)) - sum(cost) END)
           AS value
         FROM (${SOLD}) s GROUP BY offer_id
         ORDER BY round(sum(sales)) - COALESCE(sum(cost), 0) DESC, offer_id LIMIT 200`,
        [sellerId, [month]],
      ),
      this.billing.sellerOverview(sellerId),
    ]);
    const of = <T extends { month: string }>(rows: readonly T[], which: string) =>
      rows.find((row) => row.month === which);
    const atlas = (which: string) =>
      which === bills.current.month
        ? bills.current.totalMinor
        : (bills.statements.find((bill) => bill.month === which)?.totalMinor ?? 0);
    const figures = (which: string) => {
      const sales = of(sold.rows, which);
      const back = of(returned.rows, which);
      const spent = Number(of(expenses.rows, which)?.total ?? 0);
      const salesMinor = Number(sales?.sales ?? 0);
      const costMinor = Number(sales?.cost ?? 0);
      const returnFeesMinor = Number(back?.fees ?? 0);
      const lossesMinor = Number(back?.lost ?? 0);
      const atlasMinor = atlas(which);
      return {
        salesMinor,
        costMinor,
        returnFeesMinor,
        lossesMinor,
        expensesMinor: spent,
        atlasMinor,
        profitMinor: salesMinor - costMinor - returnFeesMinor - lossesMinor - spent - atlasMinor,
      };
    };
    const row = orders.rows[0];
    return AccountsSchema.parse({
      month,
      current: month === now,
      orders: row?.delivered ?? 0,
      pieces: of(sold.rows, month)?.pieces ?? 0,
      missingCostPieces: of(sold.rows, month)?.missing ?? 0,
      ...figures(month),
      expenses: of(expenses.rows, month)?.items ?? [],
      failedOrders: row?.failed ?? 0,
      freeDeliveryOrders: row?.free ?? 0,
      shippingCollectedMinor: Number(row?.shipping ?? 0),
      pending: {
        orders: open.rows[0]?.orders ?? 0,
        amountMinor: Number(open.rows[0]?.amount ?? 0),
      },
      stock: {
        pieces: Number(stock.rows[0]?.pieces ?? 0),
        costMinor: Number(stock.rows[0]?.cost ?? 0),
        salesMinor: Number(stock.rows[0]?.sales ?? 0),
        missingCostOffers: stock.rows[0]?.missing ?? 0,
      },
      products: products.rows.map((item) => item.value),
      trend: months.map((which) => {
        const { salesMinor, profitMinor } = figures(which);
        return { month: which, salesMinor, profitMinor };
      }),
    });
  }

  /** Every offer with its selling price and the shop's purchase price; those without one first. */
  public async costs(sellerId: string) {
    const rows = await this.pool.query<{ value: unknown }>(
      `SELECT jsonb_build_object('offerId', q.id, 'title', q.title, 'variantLabel', q.label,
         'priceMinor', q.price, 'costMinor', q.cost, 'stock', q.stock) AS value
       FROM (SELECT o.id, jsonb_strip_nulls(jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar,
             'en', p.title_en)) AS title, NULLIF(v.label, '') AS label,
           CASE WHEN o.promo_price_minor IS NOT NULL
             AND clock_timestamp() BETWEEN o.promo_starts_at AND o.promo_ends_at
             THEN o.promo_price_minor ELSE o.price_minor END AS price,
           ${COST_AT('o.id', 'clock_timestamp()')} AS cost, o.available_quantity AS stock,
           p.title_fr
         FROM offers.offers o JOIN catalog.products p ON p.id = o.product_id
         LEFT JOIN catalog.product_variants v ON v.id = o.variant_id
         WHERE o.seller_id = $1 AND o.status <> 'REJECTED') q
       ORDER BY (q.cost IS NULL) DESC, q.title_fr, q.label NULLS FIRST, q.id LIMIT 1000`,
      [sellerId],
    );
    return OfferCostListSchema.parse({ items: rows.rows.map((row) => row.value) });
  }

  public async saveCosts(sellerId: string, input: SaveCostsInput): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const ids = input.items.map((item) => item.offerId);
      const own = await client.query(
        'SELECT id FROM offers.offers WHERE id = ANY($1::uuid[]) AND seller_id = $2 ORDER BY id FOR UPDATE',
        [ids, sellerId],
      );
      if (new Set(ids).size !== ids.length || own.rowCount !== ids.length)
        throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      for (const { offerId, costMinor } of input.items) {
        if (costMinor === null) {
          await client.query('DELETE FROM sellers.offer_costs WHERE offer_id = $1', [offerId]);
          continue;
        }
        // Corrected the same day: the typing mistake never counts.
        const fixed = await client.query(
          `UPDATE sellers.offer_costs SET cost_minor = $2 WHERE offer_id = $1
             AND valid_from = (SELECT max(valid_from) FROM sellers.offer_costs WHERE offer_id = $1)
             AND (cost_minor = $2 OR valid_from > clock_timestamp() - interval '24 hours')`,
          [offerId, costMinor],
        );
        if (!fixed.rowCount)
          await client.query(
            'INSERT INTO sellers.offer_costs (offer_id, seller_id, cost_minor) VALUES ($1, $2, $3)',
            [offerId, sellerId, costMinor],
          );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  public async addExpense(
    sellerId: string,
    userId: string,
    input: AddExpenseInput,
  ): Promise<string> {
    const saved = await this.pool.query<{ id: string }>(
      `INSERT INTO sellers.expenses (seller_id, category, amount_minor, spent_on, monthly, note, created_by)
       SELECT $1, $2, $3, $4::date, $5, $6, $7
       -- Not in the future, nor a date that does not exist.
       WHERE $4::date <= (clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date
         AND (SELECT count(*) FROM sellers.expenses WHERE seller_id = $1) < 20000
       RETURNING id`,
      [
        sellerId,
        input.category,
        input.amountMinor,
        input.spentOn,
        input.monthly ?? false,
        input.note ?? null,
        userId,
      ],
    );
    const id = saved.rows[0]?.id;
    if (!id) throw new SafeApplicationError('VALIDATION_FAILED');
    return id;
  }

  /** Removes it; a monthly one that already counted in past months only stops from this month. */
  public async removeExpense(sellerId: string, id: string): Promise<void> {
    const start = `date_trunc('month', clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date`;
    const stopped = await this.pool.query(
      `UPDATE sellers.expenses SET ends_before = ${start}
       WHERE id = $1 AND seller_id = $2 AND monthly AND ends_before IS NULL AND spent_on < ${start}`,
      [id, sellerId],
    );
    if (stopped.rowCount) return;
    const removed = await this.pool.query(
      'DELETE FROM sellers.expenses WHERE id = $1 AND seller_id = $2 AND ends_before IS NULL',
      [id, sellerId],
    );
    if (!removed.rowCount) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  }
}

function seller(req: AuthenticatedRequest) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}
const isDay = (day: string) =>
  !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
  new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);

/** The shop's money, for those who may see its bills (owner, or a role with « Facturation »). */
@Controller('api/v1/seller/accounts')
@RequirePermission('shop.billing.view', { minimumAssurance: 'MFA' })
export class SellerAccountsController {
  private readonly accounts: SellerAccounts;
  public constructor(@Inject(SharedDatabasePool) database: SharedDatabasePool) {
    this.accounts = new SellerAccounts(database.pool);
  }

  @Get()
  @RateLimited('authenticated', 'seller.accounts.read')
  public async month(@Req() req: AuthenticatedRequest, @Query('month') asked?: string) {
    if (asked !== undefined && !MonthSchema.safeParse(asked).success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    return this.accounts.month(seller(req).sellerId, asked);
  }

  @Get('costs')
  @RateLimited('authenticated', 'seller.accounts.read')
  public async costs(@Req() req: AuthenticatedRequest) {
    return this.accounts.costs(seller(req).sellerId);
  }

  @Post('costs')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.accounts.write')
  public async saveCosts(@Req() req: AuthenticatedRequest, @Body() raw: unknown) {
    const input = SaveCostsInputSchema.safeParse(raw);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.accounts.saveCosts(seller(req).sellerId, input.data);
    return { saved: input.data.items.length };
  }

  @Post('expenses')
  @HttpCode(201)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.accounts.write')
  public async addExpense(@Req() req: AuthenticatedRequest, @Body() raw: unknown) {
    const input = AddExpenseInputSchema.safeParse(raw);
    if (!input.success || !isDay(input.data.spentOn))
      throw new SafeApplicationError('VALIDATION_FAILED');
    const { sellerId, userId } = seller(req);
    return { id: await this.accounts.addExpense(sellerId, userId, input.data) };
  }

  @Delete('expenses/:id')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.accounts.write')
  public async removeExpense(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    await this.accounts.removeExpense(seller(req).sellerId, id);
    return { removed: true };
  }
}

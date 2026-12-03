import {
  BillingSettingsSchema,
  PromotionSchema,
  type BillingSettings,
  type Promotion,
  type PromotionKind,
  type SellerPlan,
  type Statement,
} from '@atlas/contracts';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export const BILLING = Symbol('atlas.billing');

/** Months are counted in Algiers time. */
const ALGIERS = `'Africa/Algiers'`;
/** Orders credited to a promotion that were not refused, cancelled, expired or failed. */
const CREDITED = `billing.promotion_orders po JOIN commerce.seller_orders cso
  ON cso.id = po.seller_order_id AND cso.status NOT IN ('REJECTED', 'CANCELLED', 'EXPIRED',
  'DELIVERY_FAILED')`;
/** True when shoppers cannot buy what promotion p shows: its days pause (owner's choice). */
const STOCK_GONE = `(CASE WHEN p.kind = 'SHOP' THEN NOT EXISTS (SELECT 1 FROM offers.offers go
    JOIN catalog.products gp ON gp.id = go.product_id WHERE go.seller_id = p.seller_id
      AND go.status = 'APPROVED' AND go.available_quantity > 0 AND gp.status = 'ACTIVE'
      AND gp.moderation_status = 'APPROVED')
  ELSE NOT EXISTS (SELECT 1 FROM offers.offers go JOIN catalog.products gp ON gp.id = go.product_id
    WHERE go.id = p.offer_id AND go.status = 'APPROVED' AND go.available_quantity > 0
      AND gp.status = 'ACTIVE' AND gp.moderation_status = 'APPROVED') END)`;
const TODAY = `(clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date`;
type Placement = PromotionKind;
export type PromotionEvent =
  | 'promotion.started'
  | 'promotion.scheduled'
  | 'promotion.refused'
  | 'promotion.paused'
  | 'promotion.ending'
  | 'promotion.ended';

/** A shop's offers that shoppers can buy now (approved, in stock, on a live product). */
const IN_STOCK = `SELECT 1 FROM offers.offers io JOIN catalog.products ip ON ip.id = io.product_id
  WHERE io.seller_id = $SELLER AND io.status = 'APPROVED' AND io.available_quantity > 0
    AND ip.status = 'ACTIVE' AND ip.moderation_status = 'APPROVED'`;
const MONTH_START = `date_trunc('month', clock_timestamp() AT TIME ZONE ${ALGIERS}) AT TIME ZONE ${ALGIERS}`;

export class BillingError extends Error {
  public constructor(public readonly code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'OUT_OF_STOCK') {
    super(code);
  }
}

interface Figures {
  readonly sellerId: string;
  readonly sellerName: string;
  readonly deliveredOrders: number;
  readonly salesMinor: number;
  readonly commissionMinor: number;
  readonly promotionsMinor: number;
  readonly planMinor: number;
}

const iso = (value: Date | null) => value?.toISOString() ?? null;
const monthLabel = (value: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Algiers',
    year: 'numeric',
    month: '2-digit',
  })
    .format(value)
    .slice(0, 7);

/**
 * Revenue (migration 000061): commission on delivered cash-on-delivery sales, the Pro plan and
 * paid promotions, billed to sellers once a month. Payments are made offline and recorded by
 * staff; a statement unpaid after the grace period pauses the shop until it is paid.
 */
export class BillingService {
  public constructor(private readonly pool: Pool) {}

  public async settings(): Promise<BillingSettings> {
    const row = await this.pool.query(
      `SELECT commission_bps AS "commissionBps", pro_commission_bps AS "proCommissionBps",
         pro_price_minor::int AS "proPriceMinor", free_offer_limit AS "freeOfferLimit",
         search_day_minor::int AS "searchDayMinor", category_day_minor::int AS "categoryDayMinor",
         home_day_minor::int AS "homeDayMinor", featured_week_minor::int AS "featuredWeekMinor",
         grace_days AS "graceDays", payment_details AS "paymentDetails",
         auto_start AS "autoStart", pack_discount_bps AS "packDiscountBps"
       FROM billing.settings WHERE singleton`,
    );
    return BillingSettingsSchema.parse(row.rows[0]);
  }

  public async updateSettings(input: BillingSettings, actorId: string, correlationId: string) {
    const s = BillingSettingsSchema.parse(input);
    await this.transaction(async (db) => {
      await db.query(
        `UPDATE billing.settings SET commission_bps=$1, pro_commission_bps=$2, pro_price_minor=$3,
           free_offer_limit=$4, search_day_minor=$5, category_day_minor=$6, home_day_minor=$7,
           featured_week_minor=$8, grace_days=$9, payment_details=$10, updated_by=$11,
           auto_start=$12, pack_discount_bps=$13, updated_at=clock_timestamp() WHERE singleton`,
        [
          s.commissionBps,
          s.proCommissionBps,
          s.proPriceMinor,
          s.freeOfferLimit,
          s.searchDayMinor,
          s.categoryDayMinor,
          s.homeDayMinor,
          s.featuredWeekMinor,
          s.graceDays,
          s.paymentDetails,
          actorId,
          s.autoStart,
          s.packDiscountBps,
        ],
      );
      await this.audit(
        db,
        'staff',
        actorId,
        'billing.settings_changed',
        'billing',
        null,
        correlationId,
        {
          ...s,
        },
      );
    });
  }

  /**
   * Each seller's figures for [from, to): delivered cash-on-delivery orders and commission per
   * item (the seller's own rate, else the category's, else the plan's), less any discount;
   * promotions started in the period; the Pro plan.
   */
  private async figures(
    db: Pool | PoolClient,
    from: string,
    to: string,
    sellerId: string | null,
  ): Promise<Figures[]> {
    const result = await db.query<{
      seller_id: string;
      name: string;
      delivered: string;
      sales: string;
      commission: string;
      promotions: string;
      plan_minor: string;
    }>(
      `WITH sales AS (
         SELECT so.seller_id, count(DISTINCT so.id) AS delivered,
           sum((i->>'unitPriceMinor')::bigint * (i->>'quantity')::int) AS sales,
           sum(floor((i->>'unitPriceMinor')::bigint * (i->>'quantity')::int
             * (1 - COALESCE((so.snapshot->'discount'->>'percentOff')::numeric, 0) / 100)
             * COALESCE(s.commission_bps, cc.commission_bps,
                 CASE WHEN s.plan = 'PRO' THEN b.pro_commission_bps ELSE b.commission_bps END)
             / 10000)) AS commission
         FROM commerce.seller_orders so
         JOIN commerce.orders o ON o.id = so.order_id
         JOIN sellers.sellers s ON s.id = so.seller_id
         CROSS JOIN billing.settings b
         CROSS JOIN LATERAL jsonb_array_elements(so.snapshot->'items') i
         LEFT JOIN catalog.products p ON p.id = (i->>'productId')::uuid
         LEFT JOIN billing.category_commissions cc ON cc.category_id = p.category_id
         WHERE so.status = 'DELIVERED' AND o.payment_state = 'CASH_ON_DELIVERY'
           AND so.closed_at >= $1 AND so.closed_at < $2
           AND ($3::uuid IS NULL OR so.seller_id = $3)
         GROUP BY so.seller_id
       ), promos AS (
         SELECT seller_id, sum(price_minor) AS promotions FROM billing.promotions
         WHERE status IN ('ACTIVE', 'ENDED') AND decided_at >= $1 AND decided_at < $2
           AND ($3::uuid IS NULL OR seller_id = $3)
         GROUP BY seller_id
       )
       SELECT s.id AS seller_id, s.name, COALESCE(sa.delivered, 0) AS delivered,
         COALESCE(sa.sales, 0) AS sales, COALESCE(sa.commission, 0) AS commission,
         COALESCE(pr.promotions, 0) AS promotions,
         CASE WHEN s.plan = 'PRO' THEN b.pro_price_minor ELSE 0 END AS plan_minor
       FROM sellers.sellers s CROSS JOIN billing.settings b
       LEFT JOIN sales sa ON sa.seller_id = s.id
       LEFT JOIN promos pr ON pr.seller_id = s.id
       WHERE ($3::uuid IS NULL OR s.id = $3) AND s.closed_at IS NULL AND NOT s.is_synthetic
         AND ($3::uuid IS NOT NULL OR sa.seller_id IS NOT NULL OR pr.seller_id IS NOT NULL
              OR s.plan = 'PRO')
       ORDER BY s.name`,
      [from, to, sellerId],
    );
    return result.rows.map((r) => ({
      sellerId: r.seller_id,
      sellerName: r.name,
      deliveredOrders: Number(r.delivered),
      salesMinor: Number(r.sales),
      commissionMinor: Number(r.commission),
      promotionsMinor: Number(r.promotions),
      planMinor: Number(r.plan_minor),
    }));
  }

  private async bounds(db: Pool | PoolClient, month?: string) {
    const row = await db.query<{ from: Date; to: Date; current: Date }>(
      month
        ? `SELECT ($1 || '-01')::timestamp AT TIME ZONE ${ALGIERS} AS from,
             (($1 || '-01')::date + interval '1 month')::timestamp AT TIME ZONE ${ALGIERS} AS to,
             ${MONTH_START} AS current`
        : `SELECT ${MONTH_START} AS from, ${MONTH_START} + interval '1 month' AS to,
             ${MONTH_START} AS current`,
      month ? [month] : [],
    );
    const r = row.rows[0];
    if (!r) throw new BillingError('INVALID');
    return { from: r.from, to: r.to, current: r.from.getTime() >= r.current.getTime() };
  }

  private estimate(f: Figures, from: Date): Statement {
    const total = f.commissionMinor + f.promotionsMinor + f.planMinor;
    return {
      statementId: null,
      sellerId: f.sellerId,
      sellerName: f.sellerName,
      month: monthLabel(from),
      reference: null,
      deliveredOrders: f.deliveredOrders,
      salesMinor: f.salesMinor,
      commissionMinor: f.commissionMinor,
      promotionsMinor: f.promotionsMinor,
      planMinor: f.planMinor,
      totalMinor: total,
      status: 'IN_PROGRESS',
      dueAt: null,
      paidAt: null,
      paidMethod: null,
    };
  }

  private async stored(
    db: Pool | PoolClient,
    where: string,
    values: unknown[],
  ): Promise<Statement[]> {
    const result = await db.query<{
      id: string;
      seller_id: string;
      name: string;
      month: Date;
      reference: string;
      delivered_orders: number;
      sales_minor: string;
      commission_minor: string;
      promotions_minor: string;
      plan_minor: string;
      total_minor: string;
      status: 'DUE' | 'PAID' | 'NOTHING_DUE';
      overdue: boolean;
      due_at: Date;
      paid_at: Date | null;
      paid_method: Statement['paidMethod'];
    }>(
      `SELECT st.*, s.name, st.status = 'DUE' AND st.due_at < clock_timestamp() AS overdue
       FROM billing.statements st JOIN sellers.sellers s ON s.id = st.seller_id
       WHERE ${where} ORDER BY st.month DESC, s.name LIMIT 5000`,
      values,
    );
    return result.rows.map((r) => ({
      statementId: r.id,
      sellerId: r.seller_id,
      sellerName: r.name,
      month: `${r.month.getUTCFullYear()}-${String(r.month.getUTCMonth() + 1).padStart(2, '0')}`,
      reference: r.reference,
      deliveredOrders: r.delivered_orders,
      salesMinor: Number(r.sales_minor),
      commissionMinor: Number(r.commission_minor),
      promotionsMinor: Number(r.promotions_minor),
      planMinor: Number(r.plan_minor),
      totalMinor: Number(r.total_minor),
      status: r.overdue ? 'OVERDUE' : r.status,
      dueAt: iso(r.due_at),
      paidAt: iso(r.paid_at),
      paidMethod: r.paid_method,
    }));
  }

  private async promotions(
    db: Pool | PoolClient,
    where: string,
    values: unknown[],
  ): Promise<Promotion[]> {
    const result = await db.query(
      `SELECT p.id AS "promotionId", p.seller_id AS "sellerId", s.name AS "sellerName",
         s.slug AS "sellerSlug", s.plan AS "sellerPlan", p.kind,
         p.offer_id AS "offerId", pr.title_fr AS "productTitle", pr.slug AS "productSlug",
         CASE
           WHEN s.status <> 'APPROVED' THEN 'SHOP_NOT_APPROVED'
           WHEN s.billing_paused THEN 'SHOP_PAUSED'
           WHEN s.holiday_until IS NOT NULL AND s.holiday_until > now() THEN 'SHOP_HOLIDAY'
           WHEN p.kind = 'SHOP' AND NOT EXISTS (${IN_STOCK.replace('$SELLER', 's.id')}) THEN 'NO_STOCK'
           WHEN p.kind <> 'SHOP' AND NOT (o.status = 'APPROVED' AND o.available_quantity > 0
             AND pr.status = 'ACTIVE' AND pr.moderation_status = 'APPROVED') THEN 'PRODUCT_UNAVAILABLE'
         END AS "notShownReason",
         p.days, p.price_minor::int AS "priceMinor",
         p.status, p.starts_at AS "startsAt", p.ends_at AS "endsAt", p.views, p.clicks, p.reason,
         p.created_at AS "createdAt", p.starts_on::text AS "startsOn", p.auto_renew AS "autoRenew",
         p.pack_id AS "packId", p.paused_at AS "pausedAt",
         (SELECT count(*) FROM ${CREDITED} WHERE po.promotion_id = p.id)::int AS orders,
         (SELECT COALESCE(sum(po.amount_minor), 0) FROM ${CREDITED}
           WHERE po.promotion_id = p.id)::bigint AS "salesMinor"
       FROM billing.promotions p JOIN sellers.sellers s ON s.id = p.seller_id
       LEFT JOIN offers.offers o ON o.id = p.offer_id
       LEFT JOIN catalog.products pr ON pr.id = o.product_id
       WHERE ${where} ORDER BY p.created_at DESC LIMIT 100`,
      values,
    );
    return result.rows.map((r: Record<string, unknown>) =>
      PromotionSchema.parse({
        ...r,
        startsAt: iso(r['startsAt'] as Date | null),
        endsAt: iso(r['endsAt'] as Date | null),
        createdAt: (r['createdAt'] as Date).toISOString(),
        pausedAt: iso(r['pausedAt'] as Date | null),
        salesMinor: Number(r['salesMinor']),
      }),
    );
  }

  /** A seller's plan, limits, current month, past statements and promotions. */
  public async sellerOverview(sellerId: string) {
    const seller = await this.pool.query<{
      plan: SellerPlan;
      commission_bps: number | null;
      billing_paused: boolean;
      offers: string;
      free_used: boolean;
    }>(
      `SELECT s.plan, s.commission_bps, s.billing_paused,
         (SELECT count(*) FROM offers.offers o WHERE o.seller_id = s.id
            AND o.status IN ('APPROVED', 'PENDING_REVIEW')) AS offers,
         EXISTS (SELECT 1 FROM billing.promotions p WHERE p.seller_id = s.id AND p.price_minor = 0
            AND p.status NOT IN ('REJECTED', 'CANCELLED') AND p.created_at >= ${MONTH_START}) AS free_used
       FROM sellers.sellers s WHERE s.id = $1`,
      [sellerId],
    );
    const row = seller.rows[0];
    if (!row) throw new BillingError('NOT_FOUND');
    const settings = await this.settings();
    const { from, to } = await this.bounds(this.pool);
    const [current] = await this.figures(this.pool, from.toISOString(), to.toISOString(), sellerId);
    return {
      plan: row.plan,
      offerCount: Number(row.offers),
      offerLimit: settings.freeOfferLimit,
      commissionBps:
        row.commission_bps ??
        (row.plan === 'PRO' ? settings.proCommissionBps : settings.commissionBps),
      paused: row.billing_paused,
      settings,
      current: this.estimate(
        current ?? {
          sellerId,
          sellerName: '',
          deliveredOrders: 0,
          salesMinor: 0,
          commissionMinor: 0,
          promotionsMinor: 0,
          planMinor: 0,
        },
        from,
      ),
      statements: (await this.stored(this.pool, 'st.seller_id = $1', [sellerId])).slice(0, 36),
      promotions: await this.promotions(this.pool, 'p.seller_id = $1', [sellerId]),
      freePromotionAvailable: row.plan === 'PRO' && !row.free_used,
      sellerCommissionBps: row.commission_bps,
    };
  }

  public async setPlan(
    sellerId: string,
    plan: SellerPlan,
    actor: { type: 'seller_user' | 'staff'; id: string },
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query('UPDATE sellers.sellers SET plan = $2 WHERE id = $1', [
        sellerId,
        plan,
      ]);
      if (done.rowCount !== 1) throw new BillingError('NOT_FOUND');
      await this.audit(
        db,
        actor.type,
        actor.id,
        'billing.plan_changed',
        'seller',
        sellerId,
        correlationId,
        {
          plan,
        },
      );
    });
  }

  /** Staff: a seller's own commission rate (null: the category's or the plan's). */
  public async setSellerCommission(
    sellerId: string,
    commissionBps: number | null,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query('UPDATE sellers.sellers SET commission_bps = $2 WHERE id = $1', [
        sellerId,
        commissionBps,
      ]);
      if (done.rowCount !== 1) throw new BillingError('NOT_FOUND');
      await this.audit(
        db,
        'staff',
        actorId,
        'billing.seller_commission_changed',
        'seller',
        sellerId,
        correlationId,
        {
          commissionBps,
        },
      );
    });
  }

  public async setCategoryCommission(
    categoryId: string,
    commissionBps: number | null,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      if (commissionBps === null)
        await db.query('DELETE FROM billing.category_commissions WHERE category_id = $1', [
          categoryId,
        ]);
      else {
        const exists = await db.query('SELECT 1 FROM catalog.categories WHERE id = $1', [
          categoryId,
        ]);
        if (exists.rowCount !== 1) throw new BillingError('NOT_FOUND');
        await db.query(
          `INSERT INTO billing.category_commissions (category_id, commission_bps) VALUES ($1, $2)
           ON CONFLICT (category_id) DO UPDATE SET commission_bps = EXCLUDED.commission_bps`,
          [categoryId, commissionBps],
        );
      }
      await this.audit(
        db,
        'staff',
        actorId,
        'billing.category_commission_changed',
        'category',
        categoryId,
        correlationId,
        {
          commissionBps,
        },
      );
    });
  }

  /**
   * A seller asks to promote an offer (search, category, home) or the shop (featured, by the
   * week). Priced now from the settings; Pro: the month's first promotion of up to 7 days is free.
   * Staff start it; it is billed on the month it starts.
   */
  public async requestPromotion(
    sellerId: string,
    input: {
      kind: Placement | 'PACK';
      offerId?: string | undefined;
      days: number;
      startsOn?: string | undefined;
      autoRenew?: boolean | undefined;
    },
    actorId: string,
    correlationId: string,
  ) {
    return this.transaction(async (db) => {
      const rows = await this.createPromotion(db, sellerId, input, null);
      for (const row of rows)
        await this.audit(
          db,
          'seller_user',
          actorId,
          'billing.promotion_requested',
          'promotion',
          row.id,
          correlationId,
          { kind: row.kind, days: input.days, priceMinor: row.price, status: row.status },
        );
      return (await this.promotions(db, 'p.id = $1', [rows[0]?.id ?? '']))[0];
    });
  }

  /**
   * One promotion, or the three of a pack. With automatic start on (Admin), it starts now or
   * on its day when the shop is approved and not paused; otherwise staff review it first.
   * `renewedFrom`: a renewal at the end of another one (same rules, today's prices).
   */
  private async createPromotion(
    db: PoolClient,
    sellerId: string,
    input: {
      kind: Placement | 'PACK';
      offerId?: string | undefined;
      days: number;
      startsOn?: string | undefined;
      autoRenew?: boolean | undefined;
    },
    renewedFrom: string | null,
  ): Promise<{ id: string; kind: Placement; status: string; price: number }[]> {
    const settings = await this.settings();
    const seller = await db.query<{
      plan: SellerPlan;
      free_used: boolean;
      open: boolean;
      today: string;
    }>(
      `SELECT s.plan, EXISTS (SELECT 1 FROM billing.promotions p WHERE p.seller_id = s.id
         AND p.price_minor = 0 AND p.status NOT IN ('REJECTED', 'CANCELLED')
         AND p.created_at >= ${MONTH_START}) AS free_used,
         (NOT s.billing_paused AND (s.holiday_until IS NULL OR s.holiday_until <= now())) AS open,
         ${TODAY}::text AS today
       FROM sellers.sellers s WHERE s.id = $1 AND s.status = 'APPROVED' FOR UPDATE`,
      [sellerId],
    );
    const shop = seller.rows[0];
    if (!shop) throw new BillingError('NOT_FOUND');
    if (input.offerId !== undefined) {
      const offer = await db.query<{ status: string; available_quantity: number }>(
        'SELECT status, available_quantity FROM offers.offers WHERE id = $1 AND seller_id = $2',
        [input.offerId, sellerId],
      );
      const found = offer.rows[0];
      if (!found || found.status !== 'APPROVED') throw new BillingError('NOT_FOUND');
      if (found.available_quantity <= 0) throw new BillingError('OUT_OF_STOCK');
    }
    // A start day from today up to two months ahead.
    const startsOn = input.startsOn && input.startsOn > shop.today ? input.startsOn : null;
    if (startsOn && Date.parse(startsOn) - Date.parse(shop.today) > 62 * 86_400_000)
      throw new BillingError('INVALID');
    const kinds: Placement[] =
      input.kind === 'PACK' ? ['SEARCH', 'CATEGORY', 'HOME'] : [input.kind];
    for (const kind of kinds) {
      const waiting = await db.query(
        `SELECT 1 FROM billing.promotions WHERE seller_id = $1 AND kind = $2
           AND offer_id IS NOT DISTINCT FROM $3 AND status IN ('REQUESTED', 'SCHEDULED', 'ACTIVE')`,
        [sellerId, kind, input.offerId ?? null],
      );
      if (waiting.rowCount) throw new BillingError('CONFLICT');
    }
    const perDay = (kind: Placement) =>
      kind === 'SEARCH'
        ? settings.searchDayMinor
        : kind === 'CATEGORY'
          ? settings.categoryDayMinor
          : kind === 'HOME'
            ? settings.homeDayMinor
            : settings.featuredWeekMinor / 7;
    const free =
      input.kind !== 'PACK' &&
      shop.plan === 'PRO' &&
      !shop.free_used &&
      input.kind !== 'SHOP' &&
      input.days <= 7;
    const automatic = settings.autoStart && shop.open;
    const status = !automatic ? 'REQUESTED' : startsOn ? 'SCHEDULED' : 'ACTIVE';
    const packId = input.kind === 'PACK' ? randomUUID() : null;
    const created: { id: string; kind: Placement; status: string; price: number }[] = [];
    for (const kind of kinds) {
      const full = perDay(kind) * input.days;
      const price = free
        ? 0
        : Math.round(packId ? (full * (10_000 - settings.packDiscountBps)) / 10_000 : full);
      const row = await db.query<{ id: string }>(
        `INSERT INTO billing.promotions (seller_id, kind, offer_id, days, price_minor, status,
           starts_on, auto_renew, pack_id, renewed_from, starts_at, ends_at, decided_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10,
           CASE WHEN $6 = 'ACTIVE' THEN clock_timestamp() END,
           CASE WHEN $6 = 'ACTIVE' THEN clock_timestamp() + make_interval(days => $4) END,
           CASE WHEN $6 = 'ACTIVE' THEN clock_timestamp() END)
         RETURNING id`,
        [
          sellerId,
          kind,
          input.offerId ?? null,
          input.days,
          price,
          status,
          startsOn,
          input.autoRenew ?? false,
          packId,
          renewedFrom,
        ],
      );
      created.push({ id: row.rows[0]?.id ?? '', kind, status, price });
    }
    return created;
  }

  /** The seller cancels a promotion that has not started (with the rest of its pack). */
  public async cancelPromotion(
    sellerId: string,
    id: string,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query(
        `UPDATE billing.promotions SET status = 'CANCELLED'
         WHERE seller_id = $2 AND status IN ('REQUESTED', 'SCHEDULED')
           AND (id = $1 OR pack_id = (SELECT pack_id FROM billing.promotions WHERE id = $1))`,
        [id, sellerId],
      );
      if (!done.rowCount) throw new BillingError('NOT_FOUND');
      await this.audit(
        db,
        'seller_user',
        actorId,
        'billing.promotion_cancelled',
        'promotion',
        id,
        correlationId,
        {},
      );
    });
  }

  /** The seller turns renewal at the end on or off (a running or planned promotion). */
  public async setAutoRenew(sellerId: string, id: string, on: boolean) {
    const done = await this.pool.query(
      `UPDATE billing.promotions SET auto_renew = $3
       WHERE seller_id = $2 AND status IN ('REQUESTED', 'SCHEDULED', 'ACTIVE')
         AND (id = $1 OR pack_id = (SELECT pack_id FROM billing.promotions WHERE id = $1))`,
      [id, sellerId, on],
    );
    if (!done.rowCount) throw new BillingError('NOT_FOUND');
  }

  /** "Renouveler": the same promotion (or pack) again, at today's prices. */
  public async renewPromotion(
    sellerId: string,
    id: string,
    actorId: string,
    correlationId: string,
  ) {
    const old = await this.pool.query<{
      kind: Placement;
      offer_id: string | null;
      days: number;
      auto_renew: boolean;
      pack_id: string | null;
    }>(
      `SELECT kind, offer_id, days, auto_renew, pack_id FROM billing.promotions
       WHERE id = $1 AND seller_id = $2 AND status IN ('ENDED', 'REJECTED', 'CANCELLED')`,
      [id, sellerId],
    );
    const row = old.rows[0];
    if (!row) throw new BillingError('NOT_FOUND');
    return this.requestPromotion(
      sellerId,
      {
        kind: row.pack_id ? 'PACK' : row.kind,
        ...(row.offer_id ? { offerId: row.offer_id } : {}),
        days: row.days,
        autoRenew: row.auto_renew,
      },
      actorId,
      correlationId,
    );
  }

  /** Staff start a requested promotion (or pack) now or on its day, or refuse it. */
  public async decidePromotion(
    id: string,
    approve: boolean,
    reason: string | undefined,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query<{ id: string; seller_id: string; status: string }>(
        approve
          ? `UPDATE billing.promotions SET
               status = CASE WHEN starts_on > ${TODAY} THEN 'SCHEDULED' ELSE 'ACTIVE' END,
               starts_at = CASE WHEN starts_on > ${TODAY} THEN NULL ELSE clock_timestamp() END,
               ends_at = CASE WHEN starts_on > ${TODAY} THEN NULL
                 ELSE clock_timestamp() + make_interval(days => days) END,
               decided_by = $2, decided_at = clock_timestamp()
             WHERE status = 'REQUESTED'
               AND (id = $1 OR pack_id = (SELECT pack_id FROM billing.promotions WHERE id = $1))
             RETURNING id, seller_id, status`
          : `UPDATE billing.promotions SET status = 'REJECTED', decided_by = $2,
               decided_at = clock_timestamp(), reason = $3
             WHERE status = 'REQUESTED'
               AND (id = $1 OR pack_id = (SELECT pack_id FROM billing.promotions WHERE id = $1))
             RETURNING id, seller_id, status`,
        approve ? [id, actorId] : [id, actorId, reason ?? null],
      );
      if (!done.rowCount) throw new BillingError('NOT_FOUND');
      for (const row of done.rows) {
        await this.audit(
          db,
          'staff',
          actorId,
          approve ? 'billing.promotion_started' : 'billing.promotion_refused',
          'promotion',
          row.id,
          correlationId,
          { reason: reason ?? null, status: row.status },
        );
        await this.notify(
          db,
          row.status === 'ACTIVE'
            ? 'promotion.started'
            : row.status === 'SCHEDULED'
              ? 'promotion.scheduled'
              : 'promotion.refused',
          row.id,
          row.seller_id,
          { reason: reason ?? null },
          { type: 'staff', id: actorId },
          correlationId,
        );
      }
    });
  }

  /** A seller email (started, refused, paused, ending, ended), sent by the outbox dispatcher. */
  private async notify(
    db: Pool | PoolClient,
    type: PromotionEvent,
    promotionId: string,
    sellerId: string,
    data: Record<string, unknown>,
    actor: { type: 'staff' | 'seller_user' | 'service'; id: string | null },
    correlationId: string,
  ) {
    await db.query(
      `INSERT INTO platform.outbox_events (event_id, event_type, event_version, producer,
         aggregate_type, aggregate_id, aggregate_version, payload, actor_type, actor_id,
         correlation_id)
       VALUES (gen_random_uuid(), $1, 1, 'atlas-api', 'promotion', $2,
         (extract(epoch FROM clock_timestamp()) * 1000000)::bigint, $3, $4, $5, $6)`,
      [
        type,
        promotionId,
        JSON.stringify({ ...data, promotionId, sellerId }),
        actor.type,
        actor.id,
        correlationId,
      ],
    );
  }

  /**
   * Staff stop a running promotion now. While its month is still open, only the days already
   * run stay billed (at least one); a promotion billed in a closed month keeps its price.
   */
  public async stopPromotion(
    id: string,
    reason: string | undefined,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query<{ price: string }>(
        `UPDATE billing.promotions SET status = 'ENDED', ends_at = clock_timestamp(),
           paused_at = NULL, reason = COALESCE($2, reason),
           price_minor = CASE
             WHEN date_trunc('month', decided_at AT TIME ZONE ${ALGIERS})
                = date_trunc('month', clock_timestamp() AT TIME ZONE ${ALGIERS})
             THEN round(price_minor * LEAST(days, GREATEST(1,
               ceil(extract(epoch FROM clock_timestamp() - starts_at) / 86400)))::numeric / days)
             ELSE price_minor END
         WHERE id = $1 AND status = 'ACTIVE' RETURNING price_minor AS price`,
        [id, reason ?? null],
      );
      if (done.rowCount !== 1) throw new BillingError('NOT_FOUND');
      await this.audit(
        db,
        'staff',
        actorId,
        'billing.promotion_stopped',
        'promotion',
        id,
        correlationId,
        { reason: reason ?? null, priceMinor: Number(done.rows[0]?.price ?? 0) },
      );
    });
  }

  /** Staff: one month's statements (closed: stored; this month: an estimate) and what waits. */
  public async adminOverview(month?: string) {
    const { from, to, current } = await this.bounds(this.pool, month);
    const statements = current
      ? (await this.figures(this.pool, from.toISOString(), to.toISOString(), null)).map((f) =>
          this.estimate(f, from),
        )
      : await this.stored(
          this.pool,
          'st.month = ($1::timestamptz AT TIME ZONE ' + ALGIERS + ')::date',
          [from.toISOString()],
        );
    const sum = (pick: (s: Statement) => number) => statements.reduce((t, s) => t + pick(s), 0);
    return {
      month: monthLabel(from),
      settings: await this.settings(),
      totals: {
        dueMinor: sum((s) => (s.status === 'PAID' ? 0 : s.totalMinor)),
        paidMinor: sum((s) => (s.status === 'PAID' ? s.totalMinor : 0)),
        overdueSellers: statements.filter((s) => s.status === 'OVERDUE').length,
        salesMinor: sum((s) => s.salesMinor),
      },
      statements,
      requests: await this.promotions(this.pool, `p.status = 'REQUESTED'`, []),
      active: await this.promotions(this.pool, `p.status IN ('ACTIVE', 'SCHEDULED')`, []),
      ended: await this.promotions(
        this.pool,
        `p.status = 'ENDED' AND p.ends_at >= $1 AND p.ends_at < $2`,
        [from.toISOString(), to.toISOString()],
      ),
      categoryRates: (
        await this.pool.query<{ categoryId: string; commissionBps: number }>(
          `SELECT category_id AS "categoryId", commission_bps AS "commissionBps"
           FROM billing.category_commissions ORDER BY category_id`,
        )
      ).rows,
    };
  }

  /** Staff record a payment; the shop comes back at once when nothing else is overdue. */
  public async markPaid(
    statementId: string,
    method: NonNullable<Statement['paidMethod']>,
    actorId: string,
    correlationId: string,
  ) {
    await this.transaction(async (db) => {
      const done = await db.query<{ seller_id: string }>(
        `UPDATE billing.statements SET status = 'PAID', paid_at = clock_timestamp(),
           paid_method = $2, recorded_by = $3 WHERE id = $1 AND status = 'DUE' RETURNING seller_id`,
        [statementId, method, actorId],
      );
      const sellerId = done.rows[0]?.seller_id;
      if (!sellerId) throw new BillingError('NOT_FOUND');
      await this.refreshPause(db, sellerId);
      await this.audit(
        db,
        'staff',
        actorId,
        'billing.statement_paid',
        'statement',
        statementId,
        correlationId,
        {
          method,
        },
      );
    });
  }

  private async refreshPause(db: Pool | PoolClient, sellerId: string | null) {
    const result = await db.query(
      `UPDATE sellers.sellers s SET billing_paused = x.overdue
       FROM (SELECT s2.id, EXISTS (SELECT 1 FROM billing.statements st WHERE st.seller_id = s2.id
               AND st.status = 'DUE' AND st.due_at < clock_timestamp()) AS overdue
             FROM sellers.sellers s2 WHERE $1::uuid IS NULL OR s2.id = $1) x
       WHERE s.id = x.id AND s.billing_paused IS DISTINCT FROM x.overdue`,
      [sellerId],
    );
    return result.rowCount ?? 0;
  }

  /**
   * Background work (every few minutes): ends promotions past their date, writes last month's
   * statements once the month is over, and pauses or reopens shops by their unpaid statements.
   */
  public async tick(): Promise<{ promotionsEnded: number; statements: number; paused: number }> {
    const promotionsEnded = await this.advancePromotions();
    const statements = await this.transaction(async (db) => {
      const { from } = await this.bounds(db);
      const previous = await db.query<{ from: Date }>(
        `SELECT ($1::timestamptz AT TIME ZONE ${ALGIERS} - interval '1 month') AT TIME ZONE ${ALGIERS} AS from`,
        [from.toISOString()],
      );
      const start = previous.rows[0]?.from;
      if (!start) return 0;
      // Written once, in one transaction, as soon as the month is over.
      const done = await db.query(
        `SELECT 1 FROM billing.statements
         WHERE month = ($1::timestamptz AT TIME ZONE ${ALGIERS})::date LIMIT 1`,
        [start.toISOString()],
      );
      if (done.rowCount) return 0;
      const before = await db.query<{ before: boolean }>(
        `SELECT ($1::timestamptz AT TIME ZONE ${ALGIERS})::date
           < date_trunc('month', billing_starts_on)::date AS before
         FROM billing.settings WHERE singleton`,
        [start.toISOString()],
      );
      if (before.rows[0]?.before) return 0;
      const settings = await this.settings();
      let written = 0;
      for (const f of await this.figures(db, start.toISOString(), from.toISOString(), null)) {
        const total = f.commissionMinor + f.promotionsMinor + f.planMinor;
        const inserted = await db.query(
          `INSERT INTO billing.statements (seller_id, month, reference, delivered_orders, sales_minor,
             commission_minor, promotions_minor, plan_minor, total_minor, status, due_at)
           VALUES ($1, ($2::timestamptz AT TIME ZONE ${ALGIERS})::date,
             'ATL-' || to_char($2::timestamptz AT TIME ZONE ${ALGIERS}, 'YYYY-MM') || '-'
               || upper(substr(md5($1::uuid::text || $2::timestamptz::text), 1, 6)),
             $3, $4, $5, $6, $7, $8, $9, $10::timestamptz + make_interval(days => $11))
           ON CONFLICT (seller_id, month) DO NOTHING`,
          [
            f.sellerId,
            start.toISOString(),
            f.deliveredOrders,
            f.salesMinor,
            f.commissionMinor,
            f.promotionsMinor,
            f.planMinor,
            total,
            total === 0 ? 'NOTHING_DUE' : 'DUE',
            from.toISOString(),
            settings.graceDays,
          ],
        );
        written += inserted.rowCount ?? 0;
      }
      return written;
    });
    return {
      promotionsEnded,
      statements,
      paused: await this.refreshPause(this.pool, null),
    };
  }

  /**
   * Every minute: planned promotions start on their day; sold-out ones pause (their days stop)
   * and resume with the stock; the seller is told the day before the end; finished ones end and
   * renew when asked. Returns how many ended.
   */
  private async advancePromotions(): Promise<number> {
    const correlationId = randomUUID();
    const service = { type: 'service' as const, id: null };
    const tell = async (type: PromotionEvent, rows: { id: string; seller_id: string }[]) => {
      for (const row of rows)
        await this.notify(this.pool, type, row.id, row.seller_id, {}, service, correlationId);
    };
    const started = await this.pool.query<{ id: string; seller_id: string }>(
      `UPDATE billing.promotions SET status = 'ACTIVE', starts_at = clock_timestamp(),
         ends_at = clock_timestamp() + make_interval(days => days), decided_at = clock_timestamp()
       WHERE status = 'SCHEDULED' AND starts_on <= ${TODAY} RETURNING id, seller_id`,
    );
    await tell('promotion.started', started.rows);
    const paused = await this.pool.query<{ id: string; seller_id: string }>(
      `UPDATE billing.promotions p SET paused_at = clock_timestamp()
       WHERE p.status = 'ACTIVE' AND p.paused_at IS NULL AND ${STOCK_GONE}
       RETURNING p.id, p.seller_id`,
    );
    await tell('promotion.paused', paused.rows);
    await this.pool.query(
      `UPDATE billing.promotions p SET ends_at = p.ends_at + (clock_timestamp() - p.paused_at),
         paused_at = NULL
       WHERE p.status = 'ACTIVE' AND p.paused_at IS NOT NULL AND NOT ${STOCK_GONE}`,
    );
    const ending = await this.pool.query<{ id: string; seller_id: string }>(
      `UPDATE billing.promotions SET ending_notified = true
       WHERE status = 'ACTIVE' AND paused_at IS NULL AND NOT ending_notified AND days > 1
         AND ends_at > clock_timestamp() AND ends_at <= clock_timestamp() + interval '24 hours'
       RETURNING id, seller_id`,
    );
    await tell('promotion.ending', ending.rows);
    const ended = await this.pool.query<{
      id: string;
      seller_id: string;
      kind: Placement;
      offer_id: string | null;
      days: number;
      auto_renew: boolean;
      pack_id: string | null;
    }>(
      `UPDATE billing.promotions SET status = 'ENDED'
       WHERE status = 'ACTIVE' AND paused_at IS NULL AND ends_at <= clock_timestamp()
       RETURNING id, seller_id, kind, offer_id, days, auto_renew, pack_id`,
    );
    const renewedPacks = new Set<string>();
    for (const row of ended.rows) {
      let renewal: string | null = null;
      if (row.auto_renew && !(row.pack_id && renewedPacks.has(row.pack_id))) {
        if (row.pack_id) renewedPacks.add(row.pack_id);
        // Not renewed when it cannot be (sold out, shop closed, already running): the seller
        // is told it ended and can renew by hand.
        renewal = await this.transaction(async (db) =>
          this.createPromotion(
            db,
            row.seller_id,
            {
              kind: row.pack_id ? 'PACK' : row.kind,
              ...(row.offer_id ? { offerId: row.offer_id } : {}),
              days: row.days,
              autoRenew: true,
            },
            row.id,
          ),
        )
          .then((rows) => rows[0]?.id ?? null)
          .catch(() => null);
      }
      await this.notify(
        this.pool,
        'promotion.ended',
        row.id,
        row.seller_id,
        { renewedAs: renewal },
        service,
        correlationId,
      );
    }
    return ended.rowCount ?? 0;
  }

  /** Shop: active promotions to show first, counted as seen. Never more than `limit`. */
  public async sponsored(
    kind: 'SEARCH' | 'CATEGORY' | 'HOME',
    filter: { query?: string; categorySlug?: string },
    limit: number,
  ) {
    const result = await this.pool.query<{ id: string; slug: string }>(
      `WITH picked AS (
         SELECT p.id, pr.slug FROM billing.promotions p
         JOIN offers.offers o ON o.id = p.offer_id
         JOIN catalog.products pr ON pr.id = o.product_id
         JOIN catalog.categories c ON c.id = pr.category_id
         JOIN sellers.sellers s ON s.id = p.seller_id
         WHERE p.kind = $1 AND p.status = 'ACTIVE' AND p.ends_at > clock_timestamp()
           AND o.status = 'APPROVED' AND o.available_quantity > 0
           AND pr.status = 'ACTIVE' AND pr.moderation_status = 'APPROVED'
           AND s.status = 'APPROVED' AND NOT s.billing_paused
           AND (s.holiday_until IS NULL OR s.holiday_until <= now())
           AND ($2::text IS NULL OR pr.title_fr ILIKE '%' || $2 || '%' OR pr.title_ar ILIKE '%' || $2 || '%'
                OR pr.title_en ILIKE '%' || $2 || '%')
           AND ($3::text IS NULL OR c.slug = $3)
         ORDER BY random() LIMIT $4
       )
       UPDATE billing.promotions p SET views = p.views + 1 FROM picked
       WHERE p.id = picked.id RETURNING p.id, picked.slug`,
      [
        kind,
        filter.query ? filter.query.replace(/[\\%_]/g, (c) => `\\${c}`) : null,
        filter.categorySlug ?? null,
        limit,
      ],
    );
    return { items: result.rows.map((r) => ({ promotionId: r.id, productSlug: r.slug })) };
  }

  public async featuredShops() {
    // A shop with nothing to buy is not shown (staff see why on Revenus); same rules as the
    // catalogue: approved, not paused for billing, not on holiday.
    const result = await this.pool.query<{
      id: string;
      slug: string;
      name: string;
      logo_url: string | null;
      products: string;
      plan: string;
      previews: {
        slug: string;
        title: { fr: string; ar: string; en?: string };
        imageUrl: string;
      }[];
    }>(
      `SELECT p.id, s.slug, s.name, s.logo_url, s.plan,
         (SELECT count(DISTINCT io.product_id) FROM (${IN_STOCK.replace('SELECT 1', 'SELECT io.product_id').replace('$SELLER', 's.id')}) io) AS products,
         COALESCE((SELECT json_agg(json_strip_nulls(json_build_object('slug', x.slug,
             'title', json_build_object('fr', x.title_fr, 'ar', x.title_ar, 'en', x.title_en),
             'imageUrl', x.image_url)) ORDER BY x.updated)
           FROM (SELECT ip.slug, ip.title_fr, ip.title_ar, ip.title_en, ip.image_url,
                   max(io.created_at) AS updated
                 FROM offers.offers io JOIN catalog.products ip ON ip.id = io.product_id
                 WHERE io.seller_id = s.id AND io.status = 'APPROVED' AND io.available_quantity > 0
                   AND ip.status = 'ACTIVE' AND ip.moderation_status = 'APPROVED'
                   AND ip.image_url IS NOT NULL
                 GROUP BY ip.id ORDER BY updated DESC LIMIT 3) x), '[]') AS previews
       FROM billing.promotions p JOIN sellers.sellers s ON s.id = p.seller_id
       WHERE p.kind = 'SHOP' AND p.status = 'ACTIVE' AND p.ends_at > clock_timestamp()
         AND s.status = 'APPROVED' AND NOT s.billing_paused
         AND (s.holiday_until IS NULL OR s.holiday_until <= now())
         AND EXISTS (${IN_STOCK.replace('$SELLER', 's.id')})
       ORDER BY p.starts_at LIMIT 6`,
    );
    if (result.rows.length)
      await this.pool.query(
        'UPDATE billing.promotions SET views = views + 1 WHERE id = ANY($1::uuid[])',
        [result.rows.map((r) => r.id)],
      );
    return {
      items: result.rows.map((r) => ({
        promotionId: r.id,
        slug: r.slug,
        name: r.name,
        logoUrl: r.logo_url,
        productCount: Number(r.products),
        pro: r.plan === 'PRO',
        previews: r.previews,
      })),
    };
  }

  /** A click on a sponsored link: counted, and kept (by id only) so an order can be credited. */
  public async click(id: string): Promise<string | null> {
    const counted = await this.pool.query<{ id: string }>(
      `WITH p AS (UPDATE billing.promotions SET clicks = clicks + 1
         WHERE id = $1 AND status = 'ACTIVE' RETURNING id)
       INSERT INTO billing.promotion_clicks (promotion_id) SELECT id FROM p RETURNING id`,
      [id],
    );
    return counted.rows[0]?.id ?? null;
  }

  /**
   * The buyer's new order, and the sponsored clicks the shop kept for them: each click made in
   * the 7 days before the order credits the promotion with the seller order that holds the
   * promoted product (or any product of a featured shop). Only the buyer's own order placed in
   * the last hour; each click counts once.
   */
  public async creditOrder(customerId: string, orderId: string, clickIds: readonly string[]) {
    if (clickIds.length === 0) return 0;
    const credited = await this.pool.query(
      `WITH o AS (
         SELECT id, created_at FROM commerce.orders
         WHERE id = $1 AND customer_id = $2 AND created_at > clock_timestamp() - interval '1 hour'
       ), c AS (
         SELECT pc.id, pc.promotion_id, p.kind, p.offer_id, p.seller_id
         FROM billing.promotion_clicks pc JOIN billing.promotions p ON p.id = pc.promotion_id, o
         WHERE pc.id = ANY($3::uuid[]) AND NOT pc.attributed
           AND pc.clicked_at <= o.created_at AND pc.clicked_at > o.created_at - interval '7 days'
       ), m AS (
         SELECT c.id AS click_id, c.promotion_id, so.id AS seller_order_id,
           CASE WHEN c.kind = 'SHOP' THEN (so.snapshot->>'itemsSubtotalMinor')::bigint
             ELSE (SELECT COALESCE(sum((i->>'unitPriceMinor')::bigint * (i->>'quantity')::bigint), 0)
               FROM jsonb_array_elements(so.snapshot->'items') i
               WHERE i->>'offerId' = c.offer_id::text) END AS amount
         FROM c JOIN commerce.seller_orders so ON so.order_id = $1 AND so.seller_id = c.seller_id
         WHERE c.kind = 'SHOP' OR EXISTS (SELECT 1 FROM jsonb_array_elements(so.snapshot->'items') i
           WHERE i->>'offerId' = c.offer_id::text)
       ), saved AS (
         INSERT INTO billing.promotion_orders (promotion_id, seller_order_id, amount_minor)
         SELECT DISTINCT ON (promotion_id, seller_order_id) promotion_id, seller_order_id, amount
         FROM m ON CONFLICT DO NOTHING RETURNING promotion_id
       )
       UPDATE billing.promotion_clicks SET attributed = true
       WHERE id IN (SELECT click_id FROM m) RETURNING id`,
      [orderId, customerId, clickIds],
    );
    return credited.rowCount ?? 0;
  }

  private async audit(
    db: Pool | PoolClient,
    actorType: 'staff' | 'seller_user',
    actorId: string,
    action: string,
    entityType: string,
    entityId: string | null,
    correlationId: string,
    after: Record<string, unknown>,
  ) {
    await db.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ($1, $2, '{"type":"GLOBAL"}', $3, 'SUCCEEDED', $4, $5, $6, $7)`,
      [actorType, actorId, action, entityType, entityId, correlationId, JSON.stringify(after)],
    );
  }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

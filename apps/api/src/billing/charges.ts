import type { Pool, PoolClient } from 'pg';

/** One billed item of a month: its dates (end exclusive), days and amount. */
export interface ChargeLine {
  readonly sellerId: string;
  readonly kind: 'PLAN' | 'PROMOTION';
  readonly refId: string;
  /** The promotion's place (null for the plan). */
  readonly place: string | null;
  /** The promoted product (French title), if any. */
  readonly title: string | null;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly days: number;
  /** Per day (promotion) or per month (plan). */
  readonly unitMinor: number;
  readonly amountMinor: number;
}

const A = `'Africa/Algiers'`;

/**
 * The plan and promotion lines of [from, until) in Algiers days (billing restructure,
 * 2026-12-10): a Pro subscription costs its monthly price × days active / days in the month;
 * a promotion its price ÷ its days × days running in the window (a partly run last day counts:
 * a promotion stopped the day it started is billed one day). Promotions approved before
 * `days_billing_from` keep the old rule: their whole price in the month they were approved.
 * `until` is the month's end for a bill, or tomorrow for « so far this month ».
 */
export async function chargeLines(
  db: Pool | PoolClient,
  from: string,
  until: string,
  sellerId: string | null,
): Promise<ChargeLine[]> {
  const window = `WITH m AS (
      SELECT ($1::timestamptz AT TIME ZONE ${A})::date AS f,
        ($2::timestamptz AT TIME ZONE ${A})::date AS t,
        ((date_trunc('month', $1::timestamptz AT TIME ZONE ${A}) + interval '1 month')::date
          - date_trunc('month', $1::timestamptz AT TIME ZONE ${A})::date) AS month_days,
        (SELECT days_billing_from FROM billing.settings WHERE singleton) AS cutover)`;
  const plans = await db.query<{
    id: string;
    seller_id: string;
    price: string;
    f: string;
    t: string;
    days: number;
    month_days: number;
  }>(
    `${window}
     SELECT x.id, x.seller_id, x.monthly_price_minor AS price, x.f::text, x.t::text,
       (x.t - x.f) AS days, x.month_days
     FROM (
       SELECT s.id, s.seller_id, s.monthly_price_minor, m.month_days,
         GREATEST((s.starts_at AT TIME ZONE ${A})::date, m.f) AS f,
         LEAST(COALESCE((s.ends_at AT TIME ZONE ${A})::date, m.t), m.t) AS t
       FROM billing.subscriptions s CROSS JOIN m
       WHERE s.status IN ('ACTIVE', 'ENDED') AND ($3::uuid IS NULL OR s.seller_id = $3)
     ) x
     WHERE x.t > x.f
     ORDER BY x.f`,
    [from, until, sellerId],
  );
  const promotions = await db.query<{
    id: string;
    seller_id: string;
    kind: string;
    title: string | null;
    price: string;
    total_days: number;
    f: string;
    t: string;
    days: number;
    whole: boolean;
  }>(
    `${window}
     SELECT x.* FROM (
       -- Days rule: the days running inside the window.
       SELECT p.id, p.seller_id, p.kind, pr.title_fr AS title, p.price_minor AS price,
         p.days AS total_days, false AS whole,
         GREATEST((p.starts_at AT TIME ZONE ${A})::date, m.f)::text AS f,
         LEAST(((p.ends_at AT TIME ZONE ${A})::date + CASE WHEN (p.ends_at AT TIME ZONE ${A})::time > (p.starts_at AT TIME ZONE ${A})::time THEN 1 ELSE 0 END), m.t)::text AS t,
         -- Never more than the promotion's own days (sold-out pauses move its end later).
         LEAST((LEAST(((p.ends_at AT TIME ZONE ${A})::date + CASE WHEN (p.ends_at AT TIME ZONE ${A})::time > (p.starts_at AT TIME ZONE ${A})::time THEN 1 ELSE 0 END), m.t)
           - GREATEST((p.starts_at AT TIME ZONE ${A})::date, m.f)),
           GREATEST(0, p.days - GREATEST(0, m.f - (p.starts_at AT TIME ZONE ${A})::date))) AS days
       FROM billing.promotions p CROSS JOIN m
       LEFT JOIN offers.offers o ON o.id = p.offer_id
       LEFT JOIN catalog.products pr ON pr.id = o.product_id
       WHERE p.status IN ('ACTIVE', 'ENDED') AND p.starts_at IS NOT NULL
         AND p.ends_at IS NOT NULL AND p.decided_at >= m.cutover
         AND ($3::uuid IS NULL OR p.seller_id = $3)
       UNION ALL
       -- Old rule: the whole price in the month it was approved.
       SELECT p.id, p.seller_id, p.kind, pr.title_fr, p.price_minor, p.days, true,
         (p.starts_at AT TIME ZONE ${A})::date::text,
         ((p.starts_at AT TIME ZONE ${A})::date + p.days)::text,
         p.days
       FROM billing.promotions p CROSS JOIN m
       LEFT JOIN offers.offers o ON o.id = p.offer_id
       LEFT JOIN catalog.products pr ON pr.id = o.product_id
       WHERE p.status IN ('ACTIVE', 'ENDED') AND p.decided_at < m.cutover
         AND p.decided_at >= $1 AND p.decided_at < $2 AND p.starts_at IS NOT NULL
         AND ($3::uuid IS NULL OR p.seller_id = $3)
     ) x
     WHERE x.days > 0
     ORDER BY x.f, x.kind`,
    [from, until, sellerId],
  );
  return [
    ...plans.rows.map((row) => {
      const price = Number(row.price);
      return {
        sellerId: row.seller_id,
        kind: 'PLAN' as const,
        refId: row.id,
        place: null,
        title: null,
        startsOn: row.f,
        endsOn: row.t,
        days: row.days,
        unitMinor: price,
        amountMinor: Math.round((price * row.days) / row.month_days),
      };
    }),
    ...promotions.rows.map((row) => {
      const price = Number(row.price);
      const days = Number(row.days);
      return {
        sellerId: row.seller_id,
        kind: 'PROMOTION' as const,
        refId: row.id,
        place: row.kind,
        title: row.title,
        startsOn: row.f,
        endsOn: row.t,
        days,
        unitMinor: Math.round(price / Math.max(1, row.total_days)),
        amountMinor: row.whole ? price : Math.round((price * days) / Math.max(1, row.total_days)),
      };
    }),
  ];
}

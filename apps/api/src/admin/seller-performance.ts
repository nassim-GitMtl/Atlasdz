import type { Pool } from 'pg';

/**
 * Seller performance over the last 90 days of real (cash-on-delivery) orders. A flag is raised
 * only on enough data, so one bad day does not mark a new shop:
 * - acceptance below 80 % of decided orders (5+ decided: accepted, refused or expired);
 * - median time to accept above 12 hours (5+ accepted);
 * - failed deliveries above 15 % (5+ delivered or failed);
 * - average rating below 3.5 (3+ published reviews).
 */
export const PERFORMANCE_DAYS = 90;
export const LIMITS = {
  acceptanceRate: 0.8,
  medianAcceptHours: 12,
  failureRate: 0.15,
  rating: 3.5,
} as const;
const MIN_DECIDED = 5;
const MIN_ACCEPTED = 5;
const MIN_OUTCOMES = 5;
const MIN_REVIEWS = 3;

export type PerformanceFlag =
  'LOW_ACCEPTANCE' | 'SLOW_ACCEPTANCE' | 'FAILED_DELIVERIES' | 'LOW_RATING';

export interface SellerPerformance {
  readonly sellerId: string;
  readonly name: string;
  readonly slug: string;
  readonly status: string;
  readonly received: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly expired: number;
  readonly delivered: number;
  readonly failed: number;
  /** Null until there is enough data (see the limits above). */
  readonly acceptanceRate: number | null;
  readonly medianAcceptHours: number | null;
  readonly failureRate: number | null;
  readonly rating: number | null;
  readonly reviews: number;
  readonly flags: readonly PerformanceFlag[];
}

/** Rates and flags from raw counts; null where the sample is too small to judge. */
export function judgePerformance(input: {
  accepted: number;
  rejected: number;
  expired: number;
  delivered: number;
  failed: number;
  medianAcceptHours: number | null;
  rating: number | null;
  reviews: number;
}) {
  const decided = input.accepted + input.rejected + input.expired;
  const outcomes = input.delivered + input.failed;
  const acceptanceRate = decided >= MIN_DECIDED ? input.accepted / decided : null;
  const medianAcceptHours =
    input.accepted >= MIN_ACCEPTED && input.medianAcceptHours !== null
      ? Math.round(input.medianAcceptHours * 10) / 10
      : null;
  const failureRate = outcomes >= MIN_OUTCOMES ? input.failed / outcomes : null;
  const rating =
    input.reviews >= MIN_REVIEWS && input.rating !== null
      ? Math.round(input.rating * 10) / 10
      : null;
  const flags: PerformanceFlag[] = [];
  if (acceptanceRate !== null && acceptanceRate < LIMITS.acceptanceRate)
    flags.push('LOW_ACCEPTANCE');
  if (medianAcceptHours !== null && medianAcceptHours > LIMITS.medianAcceptHours)
    flags.push('SLOW_ACCEPTANCE');
  if (failureRate !== null && failureRate > LIMITS.failureRate) flags.push('FAILED_DELIVERIES');
  if (rating !== null && rating < LIMITS.rating) flags.push('LOW_RATING');
  return { acceptanceRate, medianAcceptHours, failureRate, rating, flags };
}

export async function sellerPerformance(
  pool: Pool,
  sellerId?: string,
): Promise<SellerPerformance[]> {
  const result = await pool.query<{
    seller_id: string;
    name: string;
    slug: string;
    status: string;
    received: string;
    accepted: string;
    rejected: string;
    expired: string;
    delivered: string;
    failed: string;
    median_accept_hours: string | null;
    rating: string | null;
    reviews: string;
  }>(
    `WITH live AS (
       SELECT so.id, so.seller_id, so.created_at, so.status FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id AND o.payment_state = 'CASH_ON_DELIVERY'
       WHERE so.created_at > clock_timestamp() - make_interval(days => $1)
         -- « Client à risque » refusals are not held against the shop (2026-12-20).
         AND so.rejection_reason IS DISTINCT FROM 'RISKY_CUSTOMER'
     ),
     reached AS (
       SELECT l.seller_id, l.id, l.created_at,
         min(h.occurred_at) FILTER (WHERE h.status = 'ACCEPTED') AS accepted_at,
         bool_or(h.status = 'REJECTED') AS rejected,
         bool_or(h.status = 'EXPIRED') AS expired,
         bool_or(h.status = 'DELIVERED') AS delivered,
         bool_or(h.status = 'DELIVERY_FAILED') AS failed
       FROM live l JOIN commerce.seller_order_history h ON h.seller_order_id = l.id
       GROUP BY l.seller_id, l.id, l.created_at
     ),
     per_seller AS (
       SELECT seller_id, count(*) AS received,
         count(accepted_at) AS accepted,
         count(*) FILTER (WHERE rejected) AS rejected,
         count(*) FILTER (WHERE expired) AS expired,
         count(*) FILTER (WHERE delivered) AS delivered,
         count(*) FILTER (WHERE failed) AS failed,
         percentile_cont(0.5) WITHIN GROUP (
           ORDER BY extract(epoch FROM accepted_at - created_at) / 3600)
           FILTER (WHERE accepted_at IS NOT NULL) AS median_accept_hours
       FROM reached GROUP BY seller_id
     ),
     ratings AS (
       SELECT seller_id, avg(rating) AS rating, count(*) AS reviews
       FROM commerce.product_reviews WHERE status = 'PUBLISHED'
         AND created_at > clock_timestamp() - make_interval(days => $1)
       GROUP BY seller_id
     )
     SELECT s.id AS seller_id, s.name, s.slug, s.status,
       COALESCE(p.received, 0) AS received, COALESCE(p.accepted, 0) AS accepted,
       COALESCE(p.rejected, 0) AS rejected, COALESCE(p.expired, 0) AS expired,
       COALESCE(p.delivered, 0) AS delivered, COALESCE(p.failed, 0) AS failed,
       p.median_accept_hours, r.rating, COALESCE(r.reviews, 0) AS reviews
     FROM sellers.sellers s
     LEFT JOIN per_seller p ON p.seller_id = s.id
     LEFT JOIN ratings r ON r.seller_id = s.id
     WHERE s.status IN ('APPROVED', 'SUSPENDED') AND s.closed_at IS NULL
       AND ($2::uuid IS NULL OR s.id = $2::uuid)
     ORDER BY COALESCE(p.received, 0) DESC, s.name
     LIMIT 500`,
    [PERFORMANCE_DAYS, sellerId ?? null],
  );
  return result.rows
    .map((row) => {
      const n = (value: string) => Number(value);
      const accepted = n(row.accepted);
      const judged = judgePerformance({
        accepted,
        rejected: n(row.rejected),
        expired: n(row.expired),
        delivered: n(row.delivered),
        failed: n(row.failed),
        medianAcceptHours:
          row.median_accept_hours === null ? null : Number(row.median_accept_hours),
        rating: row.rating === null ? null : Number(row.rating),
        reviews: n(row.reviews),
      });
      const reviews = n(row.reviews);
      return {
        sellerId: row.seller_id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        received: n(row.received),
        accepted,
        rejected: n(row.rejected),
        expired: n(row.expired),
        delivered: n(row.delivered),
        failed: n(row.failed),
        ...judged,
        reviews,
      };
    })
    .sort((a, b) => b.flags.length - a.flags.length);
}

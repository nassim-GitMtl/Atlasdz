import { CLIENT_CONFIRMED_AT_SQL } from '@atlas/commerce';
import type { StaffInbox, StaffInboxItem, StaffInboxType } from '@atlas/contracts';
import type { Pool } from 'pg';

const time = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** Each kind of waiting item: the permission that shows it and how to read it (newest 40). */
const SOURCES: Record<StaffInboxType, { permission: string; sql: string }> = {
  SELLER: {
    permission: 'admin.sellers.view',
    sql: `SELECT s.id, ${time('s.created_at')} AS at, s.name AS seller_name, NULL::jsonb AS title,
            NULL AS reason, NULL::int AS count, NULL::float8 AS amount
          FROM sellers.sellers s WHERE s.status = 'PENDING_REVIEW' AND NOT s.is_synthetic`,
  },
  PROFILE: {
    permission: 'admin.sellers.view',
    sql: `SELECT p.id, ${time('p.submitted_at')}, s.name, NULL::jsonb, NULL, NULL::int, NULL::float8
          FROM sellers.profile_changes p JOIN sellers.sellers s ON s.id = p.seller_id
          WHERE p.status = 'PENDING'`,
  },
  PRODUCT: {
    permission: 'admin.products.view',
    sql: `SELECT p.id, ${time('p.created_at')}, s.name,
            jsonb_strip_nulls(jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar, 'en', p.title_en)),
            -- What the team has to write (owner, 2026-12-11).
            CASE WHEN p.help_requested THEN 'DESCRIPTION_HELP'
                 WHEN p.missing_language IS NOT NULL THEN 'TRANSLATION' END,
            NULL::int, NULL::float8
          FROM catalog.product_submissions p JOIN sellers.sellers s ON s.id = p.seller_id
          WHERE p.status = 'PENDING_REVIEW'`,
  },
  OFFER: {
    permission: 'admin.offers.view',
    sql: `SELECT o.id, ${time('o.created_at')}, s.name,
            jsonb_strip_nulls(jsonb_build_object('fr', c.title_fr, 'ar', c.title_ar, 'en', c.title_en)),
            NULL, NULL::int, o.price_minor::float8
          FROM offers.offers o JOIN sellers.sellers s ON s.id = o.seller_id
          JOIN catalog.products c ON c.id = o.product_id
          WHERE o.status = 'PENDING_REVIEW'`,
  },
  // Pro requests and requests to go back to Free (staff approve each, 2026-12-10).
  PLAN: {
    permission: 'admin.billing.view',
    sql: `SELECT x.id, ${time('COALESCE(x.end_requested_at, x.requested_at)')}, s.name, NULL::jsonb,
            CASE WHEN x.status = 'REQUESTED' THEN 'TO_PRO' ELSE 'TO_FREE' END, NULL::int,
            x.monthly_price_minor::float8
          FROM billing.subscriptions x JOIN sellers.sellers s ON s.id = x.seller_id
          WHERE x.status = 'REQUESTED' OR (x.status = 'ACTIVE' AND x.end_requested_at IS NOT NULL)`,
  },
  REPORT: {
    permission: 'admin.moderation.view',
    sql: `SELECT r.product_id, ${time('max(r.created_at)')}, NULL,
            jsonb_strip_nulls(jsonb_build_object('fr', c.title_fr, 'ar', c.title_ar, 'en', c.title_en)),
            (array_agg(r.reason ORDER BY r.created_at DESC))[1], count(*)::int, NULL::float8
          FROM catalog.product_reports r JOIN catalog.products c ON c.id = r.product_id
          WHERE r.status = 'OPEN' GROUP BY r.product_id, c.title_fr, c.title_ar, c.title_en`,
  },
  CONTENT: {
    permission: 'admin.moderation.view',
    sql: `SELECT r.id, ${time('r.created_at')}, NULL, NULL::jsonb, r.kind, NULL::int, NULL::float8
          FROM platform.content_reports r WHERE r.status = 'OPEN'`,
  },
  ESCALATION: {
    permission: 'admin.support.view',
    sql: `SELECT c.id, ${time('c.updated_at')}, so.snapshot->>'sellerName', NULL::jsonb,
            c.category, NULL::int, NULL::float8
          FROM commerce.support_cases c JOIN commerce.seller_orders so ON so.id = c.seller_order_id
          WHERE c.status = 'ESCALATED'`,
  },
  // A shop's request waiting for the team (owner, 2026-12-22).
  SHOP_TICKET: {
    permission: 'admin.support.view',
    sql: `SELECT t.id, ${time('t.updated_at')}, s.name, NULL::jsonb, t.topic, NULL::int, NULL::float8
          FROM sellers.team_tickets t JOIN sellers.sellers s ON s.id = t.seller_id
          WHERE t.status = 'OPEN'`,
  },
  LATE_ORDER: {
    permission: 'admin.orders.view',
    sql: `SELECT so.id, ${time('so.created_at')}, so.snapshot->>'sellerName', NULL::jsonb, NULL,
            NULL::int, (so.snapshot->>'totalMinor')::float8
          FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
          WHERE o.payment_state = 'CASH_ON_DELIVERY' AND so.status = 'AWAITING_SELLER'
            -- Waiting for the client's confirmation is not late (2026-12-12).
            AND (NOT o.confirmation_required OR ${CLIENT_CONFIRMED_AT_SQL} IS NOT NULL)
            AND COALESCE(CASE WHEN o.confirmation_required THEN ${CLIENT_CONFIRMED_AT_SQL} END,
              so.created_at) < clock_timestamp() - interval '6 hours'`,
  },
};

/**
 * The team's work feed: what waits, newest first, only the kinds the member's role can see
 * (`types` narrows it further). `total` counts everything waiting that the member can see.
 */
export async function staffInbox(
  pool: Pool,
  permissions: ReadonlySet<string>,
  types?: readonly StaffInboxType[],
): Promise<StaffInbox> {
  const visible = (Object.keys(SOURCES) as StaffInboxType[]).filter((type) =>
    permissions.has(SOURCES[type].permission),
  );
  const shown = types ? visible.filter((type) => types.includes(type)) : visible;
  const parts = await Promise.all(
    visible.map(async (type) => {
      const source = SOURCES[type];
      const [rows, count] = await Promise.all([
        shown.includes(type)
          ? pool.query<{
              id: string;
              at: string;
              seller_name: string | null;
              title: StaffInboxItem['title'];
              reason: string | null;
              count: number | null;
              amount: number | null;
            }>(`SELECT * FROM (${source.sql}) AS q(id, at, seller_name, title, reason, count, amount)
                ORDER BY at DESC LIMIT 40`)
          : Promise.resolve({ rows: [] }),
        pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM (${source.sql}) AS q`),
      ]);
      return {
        total: count.rows[0]?.n ?? 0,
        items: rows.rows.map((row): StaffInboxItem => ({
          type,
          id: row.id,
          at: row.at,
          sellerName: row.seller_name,
          title: row.title,
          reason: row.reason,
          count: row.count,
          amountMinor: row.amount === null ? null : Math.round(row.amount),
        })),
      };
    }),
  );
  return {
    items: parts
      .flatMap((part) => part.items)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 60),
    total: parts.reduce((sum, part) => sum + part.total, 0),
  };
}

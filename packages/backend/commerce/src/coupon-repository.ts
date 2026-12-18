import { randomBytes } from 'node:crypto';
import type { CreateSellerCouponInput, SellerCoupon } from '@atlas/contracts';
import type { Pool } from 'pg';

/** Coupons one seller may keep (active or not). */
export const COUPONS_PER_SELLER = 50;

export class CouponError extends Error {
  public constructor(
    public readonly code: 'CONFLICT' | 'LIMIT_REACHED' | 'NOT_FOUND' | 'FORBIDDEN',
  ) {
    super(code);
  }
}

const ISO = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const COUPON_JSON = `jsonb_build_object('id', id, 'code', code, 'percentOff', percent_off,
  'amountOffMinor', amount_off_minor,
  'minSubtotalMinor', min_subtotal_minor, 'maxUses', max_uses, 'usedCount', used_count,
  'endsAt', CASE WHEN ends_at IS NULL THEN NULL ELSE ${ISO('ends_at')} END,
  'active', active, 'automatic', automatic, 'createdAt', ${ISO('created_at')})`;

/** A seller's own discount codes (created, listed, switched on or off; never deleted once used). */
export class PostgresCouponRepository {
  public constructor(private readonly pool: Pool) {}

  public async list(sellerId: string): Promise<SellerCoupon[]> {
    const result = await this.pool.query<{ coupon: SellerCoupon }>(
      `SELECT ${COUPON_JSON} AS coupon FROM sellers.coupons WHERE seller_id = $1
       ORDER BY active DESC, created_at DESC`,
      [sellerId],
    );
    return result.rows.map((row) => row.coupon);
  }

  public async create(
    sellerId: string,
    actorId: string,
    input: CreateSellerCouponInput,
    correlationId: string,
    actorType: 'seller_user' | 'staff' = 'seller_user',
  ): Promise<SellerCoupon> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const seller = await client.query<{ status: string }>(
        'SELECT status FROM sellers.sellers WHERE id = $1 FOR UPDATE',
        [sellerId],
      );
      if (seller.rows[0]?.status !== 'APPROVED') throw new CouponError('FORBIDDEN');
      const count = await client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM sellers.coupons WHERE seller_id = $1',
        [sellerId],
      );
      if ((count.rows[0]?.n ?? 0) >= COUPONS_PER_SELLER) throw new CouponError('LIMIT_REACHED');
      const inserted = await client.query<{ coupon: SellerCoupon }>(
        `INSERT INTO sellers.coupons
           (seller_id, code, percent_off, min_subtotal_minor, max_uses, ends_at, automatic,
            amount_off_minor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (seller_id, code) DO NOTHING
         RETURNING ${COUPON_JSON} AS coupon`,
        [
          sellerId,
          // An automatic discount needs no code to share: the server names it.
          input.code ?? `AUTO${randomBytes(4).toString('hex').toUpperCase()}`,
          input.percentOff ?? null,
          input.minSubtotalMinor ?? 0,
          input.maxUses ?? null,
          input.endsAt ?? null,
          input.automatic === true,
          input.amountOffMinor ?? null,
        ],
      );
      const coupon = inserted.rows[0]?.coupon;
      if (!coupon) throw new CouponError('CONFLICT');
      await this.audit(
        client,
        sellerId,
        actorId,
        coupon.id,
        'seller_coupon.created',
        correlationId,
        {
          code: coupon.code,
          percentOff: coupon.percentOff,
          amountOffMinor: coupon.amountOffMinor,
        },
        actorType,
      );
      await client.query('COMMIT');
      return coupon;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Switches a coupon on or off (orders already placed keep their discount). */
  public async setActive(
    sellerId: string,
    actorId: string,
    couponId: string,
    active: boolean,
    correlationId: string,
  ): Promise<SellerCoupon> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query<{ coupon: SellerCoupon }>(
        `UPDATE sellers.coupons SET active = $3 WHERE id = $1 AND seller_id = $2
         RETURNING ${COUPON_JSON} AS coupon`,
        [couponId, sellerId, active],
      );
      const coupon = updated.rows[0]?.coupon;
      if (!coupon) throw new CouponError('NOT_FOUND');
      await this.audit(
        client,
        sellerId,
        actorId,
        coupon.id,
        active ? 'seller_coupon.enabled' : 'seller_coupon.disabled',
        correlationId,
        { code: coupon.code },
      );
      await client.query('COMMIT');
      return coupon;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async audit(
    client: { query: Pool['query'] },
    sellerId: string,
    actorId: string,
    couponId: string,
    action: string,
    correlationId: string,
    after: Record<string, unknown>,
    actorType: 'seller_user' | 'staff' = 'seller_user',
  ) {
    await client.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ($7, $1, $2, $3, 'SUCCEEDED', 'seller_coupon', $4, $5, $6)`,
      [
        actorId,
        JSON.stringify({ type: 'SELLER', id: sellerId }),
        action,
        couponId,
        correlationId,
        JSON.stringify(after),
        actorType,
      ],
    );
  }
}

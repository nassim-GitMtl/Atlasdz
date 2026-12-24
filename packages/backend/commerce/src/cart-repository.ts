import {
  CustomerCartSchema,
  SetCartItemInputSchema,
  UuidSchema,
  type CustomerCart,
  type SetCartItemInput,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';

export class CartWriteError extends Error {
  constructor(readonly code: 'CART_CONFLICT' | 'CART_OFFER_UNAVAILABLE' | 'CART_LIMIT_REACHED') {
    super(code);
    this.name = 'CartWriteError';
  }
}

// The same publication criteria as anonymous discovery. A saved reference never grants
// access to an unpublished seller/product. The snapshot is current at this SQL statement.
/** While a seller promotion runs, the cart (and so checkout) uses its price. */
const PROMO = `(o.promo_price_minor IS NOT NULL AND now() >= o.promo_starts_at AND now() < o.promo_ends_at)`;
const EFFECTIVE = `(CASE WHEN ${PROMO} THEN o.promo_price_minor ELSE o.price_minor END)`;
const PUBLIC = `o.status = 'APPROVED' AND s.status = 'APPROVED'
  AND (s.holiday_until IS NULL OR s.holiday_until <= now()) AND NOT s.billing_paused
  AND p.status = 'ACTIVE' AND p.moderation_status = 'APPROVED'
  AND c.status = 'ACTIVE' AND c.moderation_status = 'APPROVED'
  AND c.restriction_class = 'STANDARD'`;
/**
 * Price of one item of a cart line (owner, 2026-12-21): a pack's price, or the piece price
 * when single pieces are sold; null when that choice is no longer offered.
 */
const ITEM_PRICE = `(CASE WHEN ci.pack_size = 1 THEN CASE WHEN o.sells_unit THEN ${EFFECTIVE} END
  ELSE (SELECT (pk->>'priceMinor')::bigint FROM jsonb_array_elements(o.packs) pk
    WHERE (pk->>'size')::int = ci.pack_size LIMIT 1) END)`;
const PIECES = `(ci.quantity * ci.pack_size)`;
const JOINS = `JOIN sellers.sellers s ON s.id = o.seller_id
  JOIN catalog.products p ON p.id = o.product_id
  JOIN catalog.categories c ON c.id = p.category_id`;

export async function readCartSnapshot(
  connection: Pool | PoolClient,
  customerId: string,
): Promise<CustomerCart> {
  const result = await connection.query<{ cart: unknown }>(
    `
    SELECT jsonb_build_object('version', cart.row_version, 'currency', 'DZD',
      'items', COALESCE(lines.items, '[]'::jsonb),
      'availableSubtotalMinor', COALESCE(lines.subtotal, 0)) AS cart
    FROM commerce.carts cart
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'offerId', ci.offer_id, 'quantity', ci.quantity, 'packSize', ci.pack_size,
        'itemPriceMinor', CASE WHEN ${PUBLIC} THEN ${ITEM_PRICE} END,
        'state', CASE WHEN NOT (${PUBLIC}) OR ${ITEM_PRICE} IS NULL THEN 'UNAVAILABLE'
          WHEN ${PIECES} > o.available_quantity THEN 'INSUFFICIENT_STOCK' ELSE 'AVAILABLE' END,
        'product', CASE WHEN ${PUBLIC} THEN jsonb_build_object(
          'id', p.id, 'slug', p.slug, 'title', jsonb_strip_nulls(jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar, 'en', p.title_en)),
          'imageUrl', p.image_url) ELSE NULL END,
        'offer', CASE WHEN ${PUBLIC} THEN jsonb_build_object(
          'id', o.id, 'seller', jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name),
          'priceMinor', ${EFFECTIVE}, 'currency', o.currency, 'availableQuantity', o.available_quantity,
          -- Struck price: the lower of the price and the price before a raise in the last
          -- 30 days (owner, 2026-12-23, migration 000127), as on the product page.
          'regularPriceMinor', CASE WHEN ${PROMO} THEN LEAST(o.price_minor, CASE
            WHEN o.price_raised_at > now() - interval '30 days' THEN o.price_before_raise_minor END) END,
          'handlingDays', o.handling_days, 'deliveryFeeMinor', o.delivery_fee_minor,
          'preorder', CASE WHEN o.preorder THEN jsonb_build_object('minDays', o.preorder_min_days,
            'maxDays', o.preorder_max_days, 'origin', o.preorder_origin)
      || CASE WHEN o.preorder_deposit_percent IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('depositPercent', o.preorder_deposit_percent) END ELSE NULL END,
          'variantId', o.variant_id,
          'variantLabel', (SELECT v.label FROM catalog.product_variants v WHERE v.id = o.variant_id),
          'packs', CASE WHEN jsonb_array_length(o.packs) > 0 THEN (SELECT jsonb_agg(pk ORDER BY (pk->>'size')::int)
            FROM jsonb_array_elements(o.packs) pk) END,
          'sellsUnit', CASE WHEN NOT o.sells_unit THEN false END,
          -- The shop's best automatic discount, shown in the cart (owner, 2026-12-11).
          'autoDiscount', (SELECT jsonb_build_object('percentOff', ac.percent_off,
              'minSubtotalMinor', ac.min_subtotal_minor,
              'endsAt', CASE WHEN ac.ends_at IS NULL THEN NULL ELSE
                to_char(ac.ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END)
            FROM sellers.coupons ac
            WHERE ac.seller_id = o.seller_id AND ac.automatic AND ac.active
              AND (ac.ends_at IS NULL OR ac.ends_at > clock_timestamp())
              AND (ac.max_uses IS NULL OR ac.used_count < ac.max_uses)
            ORDER BY ac.percent_off DESC, ac.min_subtotal_minor LIMIT 1),
          -- The shop's free shipping, shown in the cart (owner, 2026-12-12).
          'freeShipping', (SELECT jsonb_build_object('minSubtotalMinor', fs.min_subtotal_minor, 'modes', fs.modes,
          'someWilayas', cardinality(fs.wilaya_ids) + cardinality(fs.commune_ids) > 0)
        FROM sellers.free_shipping fs WHERE fs.seller_id = o.seller_id AND fs.enabled)
        ) ELSE NULL END,
        'lineSubtotalMinor', CASE WHEN ${PUBLIC} THEN ci.quantity::bigint * ${ITEM_PRICE} ELSE NULL END
      ) ORDER BY ci.created_at, ci.offer_id) AS items,
      SUM(CASE WHEN (${PUBLIC}) AND ${PIECES} <= o.available_quantity
        THEN COALESCE(ci.quantity::bigint * ${ITEM_PRICE}, 0) ELSE 0 END) AS subtotal
      FROM commerce.cart_items ci JOIN offers.offers o ON o.id = ci.offer_id ${JOINS}
      WHERE ci.customer_id = cart.customer_id
    ) lines ON true WHERE cart.customer_id = $1`,
    [customerId],
  );
  return CustomerCartSchema.parse(
    result.rows[0]?.cart ?? {
      version: 0,
      currency: 'DZD',
      items: [],
      availableSubtotalMinor: 0,
    },
  );
}

export class PostgresCartRepository {
  constructor(private readonly pool: Pool) {}

  async getCart(customerId: string): Promise<CustomerCart> {
    return readCartSnapshot(this.pool, UuidSchema.parse(customerId));
  }

  async setItem(
    customerId: string,
    offerId: string,
    input: SetCartItemInput,
  ): Promise<CustomerCart> {
    UuidSchema.parse(customerId);
    UuidSchema.parse(offerId);
    const { quantity, expectedVersion, packSize: chosen } = SetCartItemInputSchema.parse(input);
    const client = await this.pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO commerce.carts (customer_id) VALUES ($1) ON CONFLICT DO NOTHING',
        [customerId],
      );
      const cart = await client.query<{ row_version: number }>(
        'SELECT row_version FROM commerce.carts WHERE customer_id = $1 FOR UPDATE',
        [customerId],
      );
      if (cart.rows[0]?.row_version !== expectedVersion) throw new CartWriteError('CART_CONFLICT');
      if (quantity === 0) {
        // Removing a hidden/stockless offer must remain possible.
        await client.query(
          'DELETE FROM commerce.cart_items WHERE customer_id = $1 AND offer_id = $2',
          [customerId, offerId],
        );
      } else {
        // Absent: the line keeps its pack (older apps only change the quantity).
        const kept = await client.query<{ pack_size: number }>(
          'SELECT pack_size FROM commerce.cart_items WHERE customer_id = $1 AND offer_id = $2',
          [customerId, offerId],
        );
        const packSize = chosen ?? kept.rows[0]?.pack_size ?? 1;
        const offer = await client.query(
          `SELECT o.id FROM offers.offers o ${JOINS}
          WHERE o.id = $1 AND ${PUBLIC} AND o.available_quantity >= $2::int * $3::int
            AND CASE WHEN $3::int = 1 THEN o.sells_unit
              ELSE o.packs @> jsonb_build_array(jsonb_build_object('size', $3::int)) END`,
          [offerId, quantity, packSize],
        );
        if (offer.rows.length !== 1) throw new CartWriteError('CART_OFFER_UNAVAILABLE');
        const size = await client.query<{ count: number; exists: boolean }>(
          `SELECT count(*)::integer AS count, COALESCE(bool_or(offer_id = $2), false) AS exists
           FROM commerce.cart_items WHERE customer_id = $1`,
          [customerId, offerId],
        );
        if ((size.rows[0]?.count ?? 0) >= 50 && !size.rows[0]?.exists)
          throw new CartWriteError('CART_LIMIT_REACHED');
        await client.query(
          `INSERT INTO commerce.cart_items (customer_id, offer_id, quantity, pack_size)
          VALUES ($1, $2, $3, $4) ON CONFLICT (customer_id, offer_id)
          DO UPDATE SET quantity = EXCLUDED.quantity, pack_size = EXCLUDED.pack_size`,
          [customerId, offerId, quantity, packSize],
        );
      }
      await client.query(
        `UPDATE commerce.carts SET row_version = row_version + 1,
        updated_at = clock_timestamp() WHERE customer_id = $1`,
        [customerId],
      );
      const result = await readCartSnapshot(client, customerId);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
    }
  }
}

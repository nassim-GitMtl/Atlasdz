import { CatalogSlugSchema, SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Put, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A shop's rating: average of its clients' stars (one per delivered order) and their count. */
export interface ShopRating {
  readonly average: number | null;
  readonly count: number;
}

/**
 * Shop ratings (owner, 2026-12-18): after a delivered order the client gives the shop 1 to 5
 * stars, once per shop order and changeable.
 */
@Controller('api/v1/reviews/shop')
@RequirePermission('review.write')
export class ShopRatingController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  /** May this order's shop be rated yet, and the client's stars if given. */
  @Get(':sellerOrderId')
  @RateLimited('authenticated', 'commerce.shop_rating.read')
  public async get(@Req() req: AuthenticatedRequest, @Param('sellerOrderId') id: string) {
    if (!UUID.test(id)) throw new SafeApplicationError('VALIDATION_FAILED');
    const { rows } = await this.database.pool.query<{ status: string; rating: number | null }>(
      `SELECT so.status, r.rating FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       LEFT JOIN commerce.shop_ratings r ON r.seller_order_id = so.id
       WHERE so.id = $1 AND o.customer_id = $2`,
      [id, this.customer(req)],
    );
    const row = rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return {
      sellerOrderId: id,
      canRate: row.status === 'DELIVERY_REPORTED' || row.status === 'DELIVERED',
      rating: row.rating,
    };
  }

  @Put(':sellerOrderId')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.shop_rating.write')
  public async put(
    @Req() req: AuthenticatedRequest,
    @Param('sellerOrderId') id: string,
    @Body() body: unknown,
  ) {
    const rating =
      typeof body === 'object' && body !== null && 'rating' in body
        ? (body as { rating: unknown }).rating
        : undefined;
    if (!UUID.test(id) || typeof rating !== 'number' || !Number.isInteger(rating))
      throw new SafeApplicationError('VALIDATION_FAILED');
    if (rating < 1 || rating > 5) throw new SafeApplicationError('VALIDATION_FAILED');
    const { rowCount } = await this.database.pool.query(
      `INSERT INTO commerce.shop_ratings (seller_order_id, seller_id, customer_id, rating)
       SELECT so.id, so.seller_id, o.customer_id, $3 FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       WHERE so.id = $1 AND o.customer_id = $2
         AND so.status IN ('DELIVERY_REPORTED', 'DELIVERED')
       ON CONFLICT (seller_order_id) DO UPDATE
         SET rating = EXCLUDED.rating, updated_at = clock_timestamp()
         WHERE commerce.shop_ratings.customer_id = EXCLUDED.customer_id`,
      [id, this.customer(req), rating],
    );
    // Not the client's order, or not delivered yet.
    if (rowCount !== 1) throw new SafeApplicationError('REVIEW_NOT_ALLOWED');
    return { sellerOrderId: id, canRate: true, rating };
  }
}

/** The shop's rating, for its page and next to it on product pages. */
@Controller('api/v1/catalog/sellers')
@Public()
export class PublicShopRatingController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get(':slug/rating')
  public async get(@Param('slug') slug: string): Promise<ShopRating> {
    if (!CatalogSlugSchema.safeParse(slug).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const { rows } = await this.database.pool.query<{
      found: boolean;
      average: string | null;
      count: string;
    }>(
      `SELECT s.id IS NOT NULL AS found, avg(r.rating)::numeric(3, 2) AS average,
         count(r.rating) AS count
       FROM sellers.sellers s LEFT JOIN commerce.shop_ratings r ON r.seller_id = s.id
       WHERE s.slug = $1 AND s.status = 'APPROVED' GROUP BY s.id`,
      [slug],
    );
    const row = rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { average: row.average === null ? null : Number(row.average), count: Number(row.count) };
  }
}

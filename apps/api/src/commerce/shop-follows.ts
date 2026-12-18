import { CatalogSlugSchema, SafeApplicationError } from '@atlas/contracts';
import { Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

interface FollowRow {
  slug: string;
  name: string;
  followed_at: Date;
  new_count: string;
  promo_count: string;
  newest: string[];
}

function shopSlug(value: string): string {
  if (!CatalogSlugSchema.safeParse(value).success)
    throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return value;
}

/**
 * Follow shops (owner, 2026-12-18): « Suivre » on a shop page; « Boutiques suivies » lists each
 * followed shop with its newest products, how many are new since the last visit, and how many
 * offers are on promotion now.
 */
@Controller('api/v1/follows')
@RequirePermission('order.create')
export class ShopFollowsController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'commerce.follows.read')
  public async list(@Req() req: AuthenticatedRequest) {
    const { rows } = await this.database.pool.query<FollowRow>(
      `SELECT s.slug, s.name, f.created_at AS followed_at,
         (SELECT count(DISTINCT o.product_id) FROM offers.offers o
          WHERE o.seller_id = s.id AND o.status = 'APPROVED' AND o.approved_at > f.seen_at)
           AS new_count,
         (SELECT count(*) FROM offers.offers o
          WHERE o.seller_id = s.id AND o.status = 'APPROVED' AND o.promo_price_minor IS NOT NULL
            AND clock_timestamp() BETWEEN o.promo_starts_at AND o.promo_ends_at) AS promo_count,
         COALESCE((SELECT array_agg(n.slug ORDER BY n.at DESC) FROM (
            SELECT p.slug, max(o.approved_at) AS at FROM offers.offers o
            JOIN catalog.products p ON p.id = o.product_id
            WHERE o.seller_id = s.id AND o.status = 'APPROVED' AND o.approved_at IS NOT NULL
            GROUP BY p.slug ORDER BY at DESC LIMIT 8) n), '{}') AS newest
       FROM commerce.shop_follows f JOIN sellers.sellers s ON s.id = f.seller_id
       WHERE f.customer_id = $1 AND s.status = 'APPROVED'
       ORDER BY f.created_at DESC`,
      [this.customer(req)],
    );
    return {
      items: rows.map((row) => ({
        shop: { slug: row.slug, name: row.name },
        followedAt: row.followed_at.toISOString(),
        newProducts: Number(row.new_count),
        promotions: Number(row.promo_count),
        newest: row.newest,
      })),
    };
  }

  /** Opening « Boutiques suivies »: products counted as new start again from now. */
  @Post('seen')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.follows.write')
  public async seen(@Req() req: AuthenticatedRequest) {
    await this.database.pool.query(
      'UPDATE commerce.shop_follows SET seen_at = clock_timestamp() WHERE customer_id = $1',
      [this.customer(req)],
    );
    return { status: 'SEEN' as const };
  }

  @Put(':slug')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.follows.write')
  public async follow(@Req() req: AuthenticatedRequest, @Param('slug') slug: string) {
    const { rowCount } = await this.database.pool.query(
      `INSERT INTO commerce.shop_follows (customer_id, seller_id)
       SELECT $1, id FROM sellers.sellers WHERE slug = $2 AND status = 'APPROVED'
       ON CONFLICT (customer_id, seller_id) DO UPDATE SET customer_id = EXCLUDED.customer_id`,
      [this.customer(req), shopSlug(slug)],
    );
    if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { following: true };
  }

  @Delete(':slug')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.follows.write')
  public async unfollow(@Req() req: AuthenticatedRequest, @Param('slug') slug: string) {
    await this.database.pool.query(
      `DELETE FROM commerce.shop_follows f USING sellers.sellers s
       WHERE f.seller_id = s.id AND f.customer_id = $1 AND s.slug = $2`,
      [this.customer(req), shopSlug(slug)],
    );
    return { following: false };
  }
}

/** How many clients follow a shop (shown on its page). */
@Controller('api/v1/catalog/sellers')
@Public()
export class ShopFollowersController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get(':slug/followers')
  public async count(@Param('slug') slug: string) {
    const { rows } = await this.database.pool.query<{ count: string }>(
      `SELECT count(f.customer_id) AS count FROM sellers.sellers s
       LEFT JOIN commerce.shop_follows f ON f.seller_id = s.id
       WHERE s.slug = $1 AND s.status = 'APPROVED' GROUP BY s.id`,
      [shopSlug(slug)],
    );
    const row = rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { count: Number(row.count) };
  }
}

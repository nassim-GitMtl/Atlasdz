import { randomBytes } from 'node:crypto';
import { CatalogSlugSchema, SafeApplicationError, UuidSchema } from '@atlas/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

const LISTS = 20;
const ITEMS = 200;
const TOKEN = /^[A-Za-z0-9_-]{22,64}$/;

interface ListRow {
  id: string;
  name: string;
  share_token: string | null;
  slugs: string[];
}

function name(raw: unknown): string {
  const value =
    typeof raw === 'object' && raw !== null && 'name' in raw
      ? (raw as { name: unknown }).name
      : null;
  if (typeof value !== 'string') throw new SafeApplicationError('VALIDATION_FAILED');
  const text = value.trim().replace(/\s+/g, ' ');
  if (text.length < 1 || text.length > 60) throw new SafeApplicationError('VALIDATION_FAILED');
  return text;
}

function slugs(raw: unknown): string[] {
  const value =
    typeof raw === 'object' && raw !== null && 'slugs' in raw
      ? (raw as { slugs: unknown }).slugs
      : null;
  if (!Array.isArray(value) || value.length < 1 || value.length > ITEMS)
    throw new SafeApplicationError('VALIDATION_FAILED');
  if (!value.every((slug) => CatalogSlugSchema.safeParse(slug).success))
    throw new SafeApplicationError('VALIDATION_FAILED');
  return [...new Set(value as string[])];
}

function listId(value: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return parsed.data;
}

const view = (row: ListRow) => ({
  id: row.id,
  name: row.name,
  shareToken: row.share_token,
  slugs: row.slugs,
});

/** The products of each list, newest first, as slugs (frontends read the catalogue for them). */
const LIST_SELECT = `SELECT w.id, w.name, w.share_token,
    COALESCE(array_agg(p.slug ORDER BY i.added_at DESC) FILTER (WHERE p.id IS NOT NULL), '{}')
      AS slugs
  FROM commerce.wishlists w
  LEFT JOIN commerce.wishlist_items i ON i.wishlist_id = w.id
  LEFT JOIN catalog.products p ON p.id = i.product_id`;

/**
 * Wishlists on the account (owner, 2026-12-18): several named lists per client, products added
 * from product pages or moved in from the device's favorites; one may be shared by a link.
 */
@Controller('api/v1/wishlists')
@RequirePermission('order.create')
export class WishlistsController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  private async one(customer: string, id: string) {
    const { rows } = await this.database.pool.query<ListRow>(
      `${LIST_SELECT} WHERE w.id = $1 AND w.customer_id = $2 GROUP BY w.id`,
      [id, customer],
    );
    const row = rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return view(row);
  }

  private async owned(customer: string, id: string) {
    const { rowCount } = await this.database.pool.query(
      'SELECT 1 FROM commerce.wishlists WHERE id = $1 AND customer_id = $2',
      [id, customer],
    );
    if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  }

  private touch(id: string) {
    return this.database.pool.query(
      'UPDATE commerce.wishlists SET updated_at = clock_timestamp() WHERE id = $1',
      [id],
    );
  }

  @Get()
  @RateLimited('authenticated', 'commerce.wishlists.read')
  public async list(@Req() req: AuthenticatedRequest) {
    const { rows } = await this.database.pool.query<ListRow>(
      `${LIST_SELECT} WHERE w.customer_id = $1 GROUP BY w.id ORDER BY w.created_at, w.id`,
      [this.customer(req)],
    );
    return { items: rows.map(view) };
  }

  @Post()
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async create(@Req() req: AuthenticatedRequest, @Body() raw: unknown) {
    const customer = this.customer(req);
    const { rows } = await this.database.pool.query<{ id: string }>(
      `INSERT INTO commerce.wishlists (customer_id, name)
       SELECT $1, $2 WHERE (SELECT count(*) FROM commerce.wishlists WHERE customer_id = $1) < ${LISTS}
       RETURNING id`,
      [customer, name(raw)],
    );
    const created = rows[0];
    if (!created) throw new SafeApplicationError('VALIDATION_FAILED');
    return this.one(customer, created.id);
  }

  /** Renames a list. */
  @Post(':id')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async rename(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const customer = this.customer(req);
    const { rowCount } = await this.database.pool.query(
      `UPDATE commerce.wishlists SET name = $3, updated_at = clock_timestamp()
       WHERE id = $1 AND customer_id = $2`,
      [listId(id), customer, name(raw)],
    );
    if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return this.one(customer, listId(id));
  }

  @Delete(':id')
  @HttpCode(204)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.database.pool.query(
      'DELETE FROM commerce.wishlists WHERE id = $1 AND customer_id = $2',
      [listId(id), this.customer(req)],
    );
  }

  /** Adds products (by slug; unknown ones are skipped) up to 200 per list. */
  @Post(':id/items')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async add(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    const customer = this.customer(req);
    const list = listId(id);
    const wanted = slugs(raw);
    await this.owned(customer, list);
    await this.database.pool.query(
      `INSERT INTO commerce.wishlist_items (wishlist_id, product_id)
       SELECT $1, p.id FROM catalog.products p WHERE p.slug = ANY($2::text[])
         AND (SELECT count(*) FROM commerce.wishlist_items WHERE wishlist_id = $1) < ${ITEMS}
       ON CONFLICT (wishlist_id, product_id) DO UPDATE SET added_at = clock_timestamp()`,
      [list, wanted],
    );
    await this.touch(list);
    return this.one(customer, list);
  }

  @Delete(':id/items/:slug')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async drop(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('slug') slug: string,
  ) {
    const customer = this.customer(req);
    const list = listId(id);
    if (!CatalogSlugSchema.safeParse(slug).success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    await this.owned(customer, list);
    await this.database.pool.query(
      `DELETE FROM commerce.wishlist_items i USING catalog.products p
       WHERE i.wishlist_id = $1 AND i.product_id = p.id AND p.slug = $2`,
      [list, slug],
    );
    await this.touch(list);
    return this.one(customer, list);
  }

  /** Shares the list by a private link (a new token each time it is switched on). */
  @Post(':id/share')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async share(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const customer = this.customer(req);
    const list = listId(id);
    const { rowCount } = await this.database.pool.query(
      `UPDATE commerce.wishlists SET share_token = COALESCE(share_token, $3)
       WHERE id = $1 AND customer_id = $2`,
      [list, customer, randomBytes(18).toString('base64url')],
    );
    if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return this.one(customer, list);
  }

  /** Stops sharing: the old link no longer opens anything. */
  @Delete(':id/share')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.wishlists.write')
  public async unshare(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const customer = this.customer(req);
    const list = listId(id);
    const { rowCount } = await this.database.pool.query(
      'UPDATE commerce.wishlists SET share_token = NULL WHERE id = $1 AND customer_id = $2',
      [list, customer],
    );
    if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return this.one(customer, list);
  }
}

/** A shared list, for whoever has its link: its name and products, never who made it. */
@Controller('api/v1/catalog/wishlists')
@Public()
export class SharedWishlistController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get(':token')
  public async get(@Param('token') token: string) {
    if (!TOKEN.test(token)) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const { rows } = await this.database.pool.query<ListRow>(
      `${LIST_SELECT} WHERE w.share_token = $1 GROUP BY w.id`,
      [token],
    );
    const row = rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { name: row.name, slugs: row.slugs };
  }
}

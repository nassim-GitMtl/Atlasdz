import { SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** `{ threshold }`: whole items, 0 (never) to 999, and nothing else. */
const threshold = (body: unknown): number | null => {
  if (typeof body !== 'object' || body === null || Object.keys(body).length !== 1) return null;
  const value = (body as { threshold?: unknown }).threshold;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999
    ? value
    : null;
};

/**
 * Low-stock alerts (owner, 2026-12-18): how few items left make an offer « stock bas » for this
 * shop (0 = never). The outbox dispatcher e-mails the shop once per offer that falls to it.
 */
@Controller('api/v1/seller/low-stock')
export class LowStockController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private seller(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    return p.scope.id;
  }

  @Get()
  @RequirePermission('offer.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.low_stock.read')
  public async get(@Req() req: AuthenticatedRequest) {
    const row = await this.database.pool.query<{ low_stock_threshold: number }>(
      'SELECT low_stock_threshold FROM sellers.sellers WHERE id = $1',
      [this.seller(req)],
    );
    return { threshold: row.rows[0]?.low_stock_threshold ?? 5 };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('offer.update', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.low_stock.write')
  public async set(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const value = threshold(body);
    if (value === null) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.database.pool.query(
      'UPDATE sellers.sellers SET low_stock_threshold = $2 WHERE id = $1',
      [this.seller(req), value],
    );
    return { threshold: value };
  }
}

import { SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** `{ enabled: boolean, source?: 'ACCOUNT' | 'ORDER' }` and nothing else. */
const choice = (body: unknown): { enabled: boolean; source: 'ACCOUNT' | 'ORDER' } | null => {
  if (typeof body !== 'object' || body === null) return null;
  const input = body as Record<string, unknown>;
  const keys = Object.keys(input);
  if (typeof input['enabled'] !== 'boolean') return null;
  if (keys.some((key) => key !== 'enabled' && key !== 'source')) return null;
  const source = input['source'] ?? 'ACCOUNT';
  if (source !== 'ACCOUNT' && source !== 'ORDER') return null;
  return { enabled: input['enabled'], source };
};

/**
 * Deals list (owner, 2026-12-20): on unless the client turns it off in the account. Admin
 * announcements for the DEALS audience reach every client who has not turned it off.
 */
@Controller('api/v1/account/deals')
@RequirePermission('order.create')
export class DealsOptInController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'account.deals.read')
  public async get(@Req() req: AuthenticatedRequest) {
    const row = await this.database.pool.query(
      'SELECT 1 FROM commerce.deals_optouts WHERE user_id = $1',
      [this.customer(req)],
    );
    return { enabled: row.rowCount === 0 };
  }

  @Post()
  @HttpCode(200)
  @RateLimited('authenticated', 'account.deals.write')
  public async set(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = choice(body);
    if (input === null) throw new SafeApplicationError('VALIDATION_FAILED');
    const userId = this.customer(req);
    await this.database.pool.query(
      input.enabled
        ? 'DELETE FROM commerce.deals_optouts WHERE user_id = $1'
        : `INSERT INTO commerce.deals_optouts (user_id) VALUES ($1)
           ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    return { enabled: input.enabled };
  }
}

import { SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** `{ enabled: boolean }` and nothing else. */
const choice = (body: unknown): boolean | null =>
  typeof body === 'object' &&
  body !== null &&
  Object.keys(body).length === 1 &&
  typeof (body as { enabled?: unknown }).enabled === 'boolean'
    ? (body as { enabled: boolean }).enabled
    : null;

/**
 * Cart reminders (owner, 2026-12-18): on unless the client turns them off. One e-mail for a cart
 * that waited 24 hours, then a phone notification a day for a week at most (sent by the outbox
 * dispatcher).
 */
@Controller('api/v1/account/cart-reminders')
@RequirePermission('order.create')
export class CartReminderController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'account.cart_reminders.read')
  public async get(@Req() req: AuthenticatedRequest) {
    const row = await this.database.pool.query(
      'SELECT 1 FROM commerce.cart_reminder_optouts WHERE user_id = $1',
      [this.customer(req)],
    );
    return { enabled: row.rowCount === 0 };
  }

  @Post()
  @HttpCode(200)
  @RateLimited('authenticated', 'account.cart_reminders.write')
  public async set(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const enabled = choice(body);
    if (enabled === null) throw new SafeApplicationError('VALIDATION_FAILED');
    const userId = this.customer(req);
    await this.database.pool.query(
      enabled
        ? 'DELETE FROM commerce.cart_reminder_optouts WHERE user_id = $1'
        : `INSERT INTO commerce.cart_reminder_optouts (user_id) VALUES ($1)
           ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    return { enabled };
  }
}

import { SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };
/** `{ optedIn: boolean }` and nothing else. */
const choice = (body: unknown): boolean | null =>
  typeof body === 'object' &&
  body !== null &&
  Object.keys(body).length === 1 &&
  typeof (body as { optedIn?: unknown }).optedIn === 'boolean'
    ? (body as { optedIn: boolean }).optedIn
    : null;

/** The customer's choice: order updates and shop messages on WhatsApp (off by default). */
@Controller('api/v1/account/whatsapp')
@RequirePermission('order.create')
export class WhatsAppConsentController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'account.whatsapp.read')
  public async get(@Req() req: AuthenticatedRequest) {
    const row = await this.database.pool.query<{ opted_in: boolean }>(
      'SELECT opted_in FROM commerce.whatsapp_consents WHERE user_id = $1',
      [this.customer(req)],
    );
    return { optedIn: row.rows[0]?.opted_in ?? false };
  }

  @Post()
  @HttpCode(200)
  @RateLimited('authenticated', 'account.whatsapp.write')
  public async set(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const optedIn = choice(body);
    if (optedIn === null) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.database.pool.query(
      `INSERT INTO commerce.whatsapp_consents (user_id, opted_in) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET opted_in = $2, updated_at = clock_timestamp()`,
      [this.customer(req), optedIn],
    );
    return { optedIn };
  }
}

/** Staff: the latest WhatsApp messages (sent, logged only, failed) and whether sending is on. */
@Controller('api/v1/admin/whatsapp')
@RequirePermission('admin.orders.view', GLOBAL)
export class AdminWhatsAppController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get()
  @RateLimited('authenticated', 'admin.whatsapp.read')
  public async list() {
    const rows = await this.database.pool.query(
      `SELECT id, seller_order_id AS "sellerOrderId",
         regexp_replace(to_phone, '^(\\+213)([0-9])[0-9]{5}([0-9]{3})$', '\\1\\2•••••\\3') AS "toPhone",
         template, language, params, status, note,
         to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
       FROM platform.whatsapp_messages ORDER BY created_at DESC LIMIT 100`,
    );
    return {
      sending: Boolean(
        process.env['WHATSAPP_ACCESS_TOKEN'] && process.env['WHATSAPP_PHONE_NUMBER_ID'],
      ),
      items: rows.rows,
    };
  }
}

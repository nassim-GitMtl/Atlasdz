import { SafeApplicationError } from '@atlas/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Logger } from 'pino';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';
import { STRUCTURED_LOGGER } from '../tokens.js';
import { MARKETPLACE_NOTIFIER, type MarketplaceNotifier } from './marketplace-notifier.js';
import { announcementPath, type Text3 } from './inbox.js';
import { pushNotifierFromEnv, type PushNotifier } from './push.js';

const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAGE = 30;
const time = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

interface Cursor {
  readonly at: string;
  readonly id: string;
}
function readCursor(value: unknown): Cursor | null {
  if (value === undefined || value === '') return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8')) as Cursor;
    if (
      typeof parsed.at === 'string' &&
      !Number.isNaN(Date.parse(parsed.at)) &&
      UUID.test(parsed.id)
    )
      return parsed;
  } catch {
    // Falls through to the refusal.
  }
  throw new SafeApplicationError('VALIDATION_FAILED');
}

/** `{ fr, ar, en? }`, each 1 to `max` characters once trimmed. */
function text3(value: unknown, max: number): Text3 | null {
  if (typeof value !== 'object' || value === null) return null;
  const { fr, ar, en, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  const ok = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
  if (!ok(fr) || !ok(ar) || (en !== undefined && en !== '' && !ok(en))) return null;
  const french = (fr as string).trim();
  return {
    fr: french,
    ar: (ar as string).trim(),
    en: typeof en === 'string' && en.trim() ? en.trim() : french,
  };
}

/**
 * The client's in-app notifications (owner, 2026-12-18): messages, cart reminders, back in
 * stock, new products of followed shops, price drops on lists and Atlas DZ announcements. Order
 * updates stay at /api/v1/notifications; the app's bell shows both.
 */
@Controller('api/v1/inbox')
@RequirePermission('order.create')
export class CustomerInboxController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'inbox.read')
  public async list(@Req() req: AuthenticatedRequest, @Query('cursor') cursorValue?: string) {
    const userId = this.customer(req);
    const cursor = readCursor(cursorValue);
    const rows = await this.database.pool.query<{
      id: string;
      kind: string;
      title: Text3;
      body: Text3;
      path: string | null;
      createdAt: string;
      readAt: string | null;
    }>(
      `SELECT id, kind, title, body, path, ${time('created_at')} AS "createdAt",
         ${time('read_at')} AS "readAt"
       FROM commerce.customer_inbox
       WHERE customer_id = $1
         AND ($2::timestamptz IS NULL OR (created_at, id) < ($2::timestamptz, $3::uuid))
       ORDER BY created_at DESC, id DESC LIMIT ${PAGE + 1}`,
      [userId, cursor?.at ?? null, cursor?.id ?? null],
    );
    const unread = await this.database.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM commerce.customer_inbox
       WHERE customer_id = $1 AND read_at IS NULL`,
      [userId],
    );
    const items = rows.rows.slice(0, PAGE);
    const last = items.at(-1);
    return {
      items,
      unreadCount: unread.rows[0]?.count ?? 0,
      nextCursor:
        rows.rows.length > PAGE && last
          ? Buffer.from(JSON.stringify({ at: last.createdAt, id: last.id })).toString('base64url')
          : null,
    };
  }

  @Post('read')
  @HttpCode(200)
  @RateLimited('authenticated', 'inbox.write')
  public async read(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const id = (body as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || !UUID.test(id))
      throw new SafeApplicationError('VALIDATION_FAILED');
    const result = await this.database.pool.query(
      `UPDATE commerce.customer_inbox SET read_at = coalesce(read_at, clock_timestamp())
       WHERE id = $1 AND customer_id = $2`,
      [id, this.customer(req)],
    );
    if (result.rowCount === 0) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { read: true };
  }

  @Post('read-all')
  @HttpCode(200)
  @RateLimited('authenticated', 'inbox.write')
  public async readAll(@Req() req: AuthenticatedRequest) {
    const result = await this.database.pool.query(
      `UPDATE commerce.customer_inbox SET read_at = clock_timestamp()
       WHERE customer_id = $1 AND read_at IS NULL`,
      [this.customer(req)],
    );
    return { marked: result.rowCount ?? 0 };
  }
}

/**
 * Admin › Annonces (owner, 2026-12-18): a message from Atlas DZ to every client, in the inbox
 * and on their phones, optionally opening a product, a shop, the flash sales or the cart.
 */
@Controller('api/v1/admin/announcements')
@RequirePermission('staff.manage', GLOBAL)
export class AnnouncementController {
  private readonly push: PushNotifier | null;

  public constructor(
    @Inject(SharedDatabasePool) private readonly database: SharedDatabasePool,
    @Inject(STRUCTURED_LOGGER) logger: Logger,
    @Optional() @Inject(MARKETPLACE_NOTIFIER) private readonly notifier?: MarketplaceNotifier,
  ) {
    this.push = pushNotifierFromEnv(database.pool, logger);
  }

  private staff(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'admin.announcements.read')
  public async list(@Req() req: AuthenticatedRequest) {
    this.staff(req);
    const rows = await this.database.pool.query(
      `SELECT id, title, body, path, recipients, audience, ${time('created_at')} AS "createdAt"
       FROM commerce.announcements ORDER BY created_at DESC LIMIT 20`,
    );
    return { items: rows.rows };
  }

  @Post()
  @HttpCode(201)
  @RateLimited('authenticated', 'admin.announcements.write')
  public async send(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const staffId = this.staff(req);
    const input = (typeof body === 'object' && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    const title = text3(input['title'], 80);
    const message = text3(input['body'], 300);
    const path = announcementPath(input['path']);
    // ALL = service information to every client; DEALS = only the opted-in list (2026-12-20).
    const audience = input['audience'] ?? 'ALL';
    if (!title || !message || path === undefined || (audience !== 'ALL' && audience !== 'DEALS'))
      throw new SafeApplicationError('VALIDATION_FAILED');
    const client = await this.database.pool.connect();
    let sent: { id: string; recipients: number };
    let recipientIds: string[];
    try {
      await client.query('BEGIN');
      const created = await client.query<{ id: string }>(
        `INSERT INTO commerce.announcements (title, body, path, sent_by, audience)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [title, message, path, staffId, audience],
      );
      const recipients = await client.query(
        `INSERT INTO commerce.customer_inbox (customer_id, kind, title, body, path)
         SELECT u.id, 'ANNOUNCEMENT', $1::jsonb, $2::jsonb, $3
         FROM identity.users u
         WHERE u.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id
           WHERE a.user_id = u.id AND r.code = 'CUSTOMER' AND a.revoked_at IS NULL)
           AND ($4::text = 'ALL'
             OR NOT EXISTS (SELECT 1 FROM commerce.deals_optouts o WHERE o.user_id = u.id))
         RETURNING customer_id`,
        [title, message, path, audience],
      );
      recipientIds = recipients.rows.map((row: { customer_id: string }) => row.customer_id);
      const id = created.rows[0]?.id ?? '';
      await client.query('UPDATE commerce.announcements SET recipients = $2 WHERE id = $1', [
        id,
        recipients.rowCount ?? 0,
      ]);
      await client.query('COMMIT');
      sent = { id, recipients: recipients.rowCount ?? 0 };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    await this.push?.announcement(title, message, path, audience);
    // Deals also go by e-mail to the list, each with how to leave it.
    if (audience === 'DEALS' && this.notifier)
      await this.notifier.dealsAnnouncement(recipientIds, title, message, path);
    return sent;
  }
}

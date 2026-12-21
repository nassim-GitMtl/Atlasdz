import { CatalogSlugSchema, SafeApplicationError, UuidSchema } from '@atlas/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { PUSH_NOTIFIER, type PushNotifier } from '../notifications/push.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** Who reads or writes: a client, or a member of one shop. */
type Side =
  | { readonly kind: 'CUSTOMER'; readonly userId: string }
  | {
      readonly kind: 'SELLER';
      readonly userId: string;
      readonly sellerId: string;
    };

interface ThreadRow {
  id: string;
  seller_id: string;
  seller_name: string;
  seller_slug: string;
  customer_id: string;
  product_slug: string | null;
  product_title: Record<string, string> | null;
  updated_at: Date;
  last_body: string | null;
  last_author: 'CUSTOMER' | 'SELLER' | null;
  unread: boolean;
}

interface MessageRow {
  id: string;
  author: 'CUSTOMER' | 'SELLER';
  body: string;
  created_at: Date;
}

const MESSAGES = 200;

function side(req: AuthenticatedRequest): Side {
  const p = getRequestPrincipal(req);
  if (p.actorType === 'customer' && p.scope.type === 'GLOBAL')
    return { kind: 'CUSTOMER', userId: p.userId };
  if (p.actorType === 'seller_user' && p.scope.type === 'SELLER')
    return { kind: 'SELLER', userId: p.userId, sellerId: p.scope.id };
  throw new SafeApplicationError('FORBIDDEN');
}

function body(raw: unknown): string {
  const value =
    typeof raw === 'object' && raw !== null && 'body' in raw
      ? (raw as { body: unknown }).body
      : null;
  if (typeof value !== 'string') throw new SafeApplicationError('VALIDATION_FAILED');
  const text = value.trim();
  if (text.length < 1 || text.length > 2000) throw new SafeApplicationError('VALIDATION_FAILED');
  return text;
}

/** The shop never sees who the client is before an order: a short label from the thread. */
const clientLabel = (threadId: string) => `Client ${threadId.slice(0, 4).toUpperCase()}`;

/**
 * Chat with a shop before ordering (owner, 2026-12-18): one conversation per client and shop,
 * started from the shop or a product page; the shop answers from the Seller Center or the app.
 * Order conversations stay per order (api/v1/messages).
 */
@Controller('api/v1/shop-chat')
@RequirePermission('support.manage')
export class ShopChatController {
  public constructor(
    @Inject(SharedDatabasePool) private readonly database: SharedDatabasePool,
    /** The other side's phones hear of each message (owner, 2026-12-21), never its text. */
    @Optional() @Inject(PUSH_NOTIFIER) private readonly push: PushNotifier | null = null,
  ) {}

  private threads(who: Side, where: string, values: unknown[]) {
    const mine = who.kind === 'CUSTOMER' ? 't.customer_id = $1' : 't.seller_id = $1';
    const readAt = who.kind === 'CUSTOMER' ? 't.customer_read_at' : 't.seller_read_at';
    const other = who.kind === 'CUSTOMER' ? 'SELLER' : 'CUSTOMER';
    return this.database.pool.query<ThreadRow>(
      `SELECT t.id, t.seller_id, s.name AS seller_name, s.slug AS seller_slug,
         t.customer_id, p.slug AS product_slug,
         CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar) END AS product_title, t.updated_at,
         lm.body AS last_body, lm.author AS last_author,
         EXISTS (SELECT 1 FROM commerce.shop_thread_messages m WHERE m.thread_id = t.id
           AND m.author = '${other}' AND m.created_at > COALESCE(${readAt}, '-infinity')) AS unread
       FROM commerce.shop_threads t
       JOIN sellers.sellers s ON s.id = t.seller_id
       LEFT JOIN catalog.products p ON p.id = t.product_id
       LEFT JOIN LATERAL (SELECT body, author FROM commerce.shop_thread_messages
         WHERE thread_id = t.id ORDER BY created_at DESC, id DESC LIMIT 1) lm ON true
       WHERE ${mine} ${where}
       ORDER BY t.updated_at DESC, t.id DESC LIMIT 100`,
      [who.kind === 'CUSTOMER' ? who.userId : who.sellerId, ...values],
    );
  }

  private view(who: Side, row: ThreadRow) {
    return {
      id: row.id,
      shop: { name: row.seller_name, slug: row.seller_slug },
      client: who.kind === 'SELLER' ? clientLabel(row.id) : null,
      product: row.product_slug ? { slug: row.product_slug, title: row.product_title } : null,
      updatedAt: row.updated_at.toISOString(),
      last: row.last_body === null ? null : { body: row.last_body, author: row.last_author },
      unread: row.unread,
    };
  }

  private async thread(who: Side, id: string) {
    const parsed = UuidSchema.safeParse(id);
    if (!parsed.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const row = (await this.threads(who, 'AND t.id = $2', [parsed.data])).rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const messages = await this.database.pool.query<MessageRow>(
      `SELECT id, author, body, created_at FROM (
         SELECT id, author, body, created_at FROM commerce.shop_thread_messages
         WHERE thread_id = $1 ORDER BY created_at DESC, id DESC LIMIT ${MESSAGES}) m
       ORDER BY created_at, id`,
      [row.id],
    );
    await this.database.pool.query(
      `UPDATE commerce.shop_threads SET ${who.kind === 'CUSTOMER' ? 'customer_read_at' : 'seller_read_at'} = clock_timestamp() WHERE id = $1`,
      [row.id],
    );
    return {
      ...this.view(who, { ...row, unread: false }),
      messages: messages.rows.map((m) => ({
        id: m.id,
        author: m.author,
        mine: m.author === who.kind,
        body: m.body,
        createdAt: m.created_at.toISOString(),
      })),
    };
  }

  private async post(client: PoolClient, threadId: string, who: Side, text: string) {
    await client.query(
      `INSERT INTO commerce.shop_thread_messages (thread_id, author, author_id, body)
       VALUES ($1, $2, $3, $4)`,
      [threadId, who.kind, who.userId, text],
    );
    await client.query(
      `UPDATE commerce.shop_threads SET updated_at = clock_timestamp(),
         ${who.kind === 'CUSTOMER' ? 'customer_read_at' : 'seller_read_at'} = clock_timestamp()
       WHERE id = $1`,
      [threadId],
    );
  }

  /** The actor's conversations, newest first, with the number not read yet. */
  @Get()
  @RateLimited('authenticated', 'commerce.shop_chat.list')
  public async list(@Req() req: AuthenticatedRequest) {
    const who = side(req);
    const items = (await this.threads(who, '', [])).rows.map((row) => this.view(who, row));
    return { items, unread: items.filter((item) => item.unread).length };
  }

  @Get(':threadId')
  @RateLimited('authenticated', 'commerce.shop_chat.read')
  public get(@Req() req: AuthenticatedRequest, @Param('threadId') id: string) {
    return this.thread(side(req), id);
  }

  /** A client writes to a shop (first message or not), from its page or a product page. */
  @Post('shops/:slug')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.shop_chat.send')
  public async start(
    @Req() req: AuthenticatedRequest,
    @Param('slug') slug: string,
    @Body() raw: unknown,
  ) {
    const who = side(req);
    if (who.kind !== 'CUSTOMER') throw new SafeApplicationError('FORBIDDEN');
    if (!CatalogSlugSchema.safeParse(slug).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const text = body(raw);
    const productSlug =
      typeof raw === 'object' && raw !== null && 'productSlug' in raw
        ? (raw as { productSlug: unknown }).productSlug
        : undefined;
    if (productSlug !== undefined && !CatalogSlugSchema.safeParse(productSlug).success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    const client = await this.database.pool.connect();
    let threadId: string;
    try {
      await client.query('BEGIN');
      const shop = await client.query<{ id: string }>(
        "SELECT id FROM sellers.sellers WHERE slug = $1 AND status = 'APPROVED'",
        [slug],
      );
      const sellerId = shop.rows[0]?.id;
      if (!sellerId) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      const thread = await client.query<{ id: string }>(
        `INSERT INTO commerce.shop_threads (seller_id, customer_id, product_id)
         VALUES ($1, $2, (SELECT id FROM catalog.products WHERE slug = $3))
         ON CONFLICT (seller_id, customer_id) DO UPDATE
           SET product_id = COALESCE(EXCLUDED.product_id, commerce.shop_threads.product_id)
         RETURNING id`,
        [sellerId, who.userId, productSlug ?? null],
      );
      const created = thread.rows[0];
      if (!created) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      threadId = created.id;
      await this.post(client, threadId, who, text);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    await this.push?.chatMessage(threadId, who.kind);
    return this.thread(who, threadId);
  }

  /** Either side answers in a conversation it belongs to. */
  @Post(':threadId')
  @HttpCode(200)
  @RateLimited('authenticated', 'commerce.shop_chat.send')
  public async send(
    @Req() req: AuthenticatedRequest,
    @Param('threadId') id: string,
    @Body() raw: unknown,
  ) {
    const who = side(req);
    const text = body(raw);
    const parsed = UuidSchema.safeParse(id);
    if (!parsed.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const owned = await this.database.pool.query(
      `SELECT 1 FROM commerce.shop_threads WHERE id = $1 AND ${
        who.kind === 'CUSTOMER' ? 'customer_id' : 'seller_id'
      } = $2`,
      [parsed.data, who.kind === 'CUSTOMER' ? who.userId : who.sellerId],
    );
    if (owned.rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await this.post(client, parsed.data, who, text);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    await this.push?.chatMessage(parsed.data, who.kind);
    return this.thread(who, parsed.data);
  }
}

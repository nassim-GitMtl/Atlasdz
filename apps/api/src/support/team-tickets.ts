import { randomUUID } from 'node:crypto';
import {
  CreateContactInputSchema,
  CreateTeamTicketInputSchema,
  SafeApplicationError,
  StaffCreateTeamTicketInputSchema,
  TeamTicketMessageInputSchema,
  UuidSchema,
  type TeamTicket,
  type TeamTicketDetail,
  type TeamTicketList,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { Logger } from 'pino';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { detectImage, MAX_IMAGE_BYTES, normalizeImage } from '../media/media.js';
import type { ProductMediaService } from '../media/media.js';
import type { MarketplaceNotifier } from '../notifications/marketplace-notifier.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** Who reads or writes: a member of one shop, a customer (« Contactez-nous »), or the team. */
type Side =
  | { readonly kind: 'SELLER'; readonly userId: string; readonly sellerId: string }
  | { readonly kind: 'CUSTOMER'; readonly userId: string }
  | { readonly kind: 'STAFF'; readonly userId: string };

interface TicketRow {
  id: string;
  seller_id: string | null;
  seller_name: string | null;
  seller_slug: string | null;
  customer_id: string | null;
  customer_label: string | null;
  customer_orders: number | null;
  seller_order_id: string | null;
  topic: TeamTicket['topic'];
  subject: string;
  status: TeamTicket['status'];
  started_by: TeamTicket['startedBy'];
  created_at: Date;
  updated_at: Date;
  last_body: string | null;
  last_author: 'SELLER' | 'STAFF' | 'CUSTOMER' | null;
  last_photo: boolean | null;
  unread: boolean;
}

const MESSAGES = 500;

function shopSide(req: AuthenticatedRequest): Side {
  const p = getRequestPrincipal(req);
  if (p.actorType === 'seller_user' && p.scope.type === 'SELLER')
    return { kind: 'SELLER', userId: p.userId, sellerId: p.scope.id };
  throw new SafeApplicationError('FORBIDDEN');
}

function customerSide(req: AuthenticatedRequest): Side {
  const p = getRequestPrincipal(req);
  if (p.actorType === 'customer' && p.scope.type === 'GLOBAL')
    return { kind: 'CUSTOMER', userId: p.userId };
  throw new SafeApplicationError('FORBIDDEN');
}

/** The subject of a customer's request: the first words of their message. */
export function contactSubject(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  const chars = [...flat];
  if (chars.length <= 80) return flat.length >= 3 ? flat : `${flat}…`.padEnd(3, '.');
  // By characters, so an emoji is never cut in half.
  const cut = chars.slice(0, 80).join('');
  const space = cut.lastIndexOf(' ');
  return `${space >= 40 ? cut.slice(0, space) : cut}…`;
}

function staffSide(req: AuthenticatedRequest): Side {
  const p = getRequestPrincipal(req);
  if (p.actorType === 'staff') return { kind: 'STAFF', userId: p.userId };
  throw new SafeApplicationError('FORBIDDEN');
}

function parsed<T>(
  schema: { safeParse(raw: unknown): { success: boolean; data?: T } },
  raw: unknown,
) {
  const result = schema.safeParse(raw);
  if (!result.success || result.data === undefined)
    throw new SafeApplicationError('VALIDATION_FAILED');
  return result.data;
}

function ticketId(raw: string) {
  if (!UuidSchema.safeParse(raw).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return raw;
}

/** The shared work of both sides; each controller only says who is asking. */
export class TeamTickets {
  public constructor(
    private readonly database: SharedDatabasePool,
    private readonly media: ProductMediaService | null,
    private readonly notifier: MarketplaceNotifier | null,
    private readonly logger: Logger | null = null,
  ) {}

  /** The requester's mark (shop or customer) or the team's. */
  private readAt = (who: Side) => (who.kind === 'STAFF' ? 'staff_read_at' : 'seller_read_at');

  private async rows(who: Side, where: string, values: unknown[]) {
    const mine =
      who.kind === 'SELLER'
        ? 't.seller_id = $1'
        : who.kind === 'CUSTOMER'
          ? 't.customer_id = $1'
          : '$1::uuid IS NULL';
    const result = await this.database.pool.query<TicketRow>(
      `SELECT t.id, t.seller_id, s.name AS seller_name, s.slug AS seller_slug, t.topic, t.subject,
         t.customer_id, t.seller_order_id,
         CASE WHEN t.customer_id IS NULL THEN NULL
           ELSE COALESCE(pc.email, '+' || sp.phone, 'Client') END AS customer_label,
         CASE WHEN t.customer_id IS NULL THEN NULL
           ELSE (SELECT count(*)::int FROM commerce.orders o WHERE o.customer_id = t.customer_id)
         END AS customer_orders,
         t.status, t.started_by, t.created_at, t.updated_at,
         lm.body AS last_body, lm.author AS last_author, lm.image_url IS NOT NULL AS last_photo,
         EXISTS (SELECT 1 FROM sellers.team_ticket_messages m WHERE m.ticket_id = t.id
           AND m.author <> '${who.kind}'
           AND m.created_at > COALESCE(t.${this.readAt(who)}, '-infinity')) AS unread
       FROM sellers.team_tickets t
       LEFT JOIN sellers.sellers s ON s.id = t.seller_id
       LEFT JOIN identity.password_credentials pc ON pc.user_id = t.customer_id
       LEFT JOIN identity.sign_in_phones sp ON sp.user_id = t.customer_id
       LEFT JOIN LATERAL (SELECT body, author, image_url FROM sellers.team_ticket_messages
         WHERE ticket_id = t.id ORDER BY created_at DESC, id DESC LIMIT 1) lm ON true
       WHERE ${mine} ${where}
       ORDER BY t.updated_at DESC, t.id DESC LIMIT 200`,
      [
        who.kind === 'SELLER' ? who.sellerId : who.kind === 'CUSTOMER' ? who.userId : null,
        ...values,
      ],
    );
    return result.rows;
  }

  private view(row: TicketRow): TeamTicket {
    return {
      id: row.id,
      shop:
        row.seller_id === null
          ? null
          : { id: row.seller_id, name: row.seller_name ?? '', slug: row.seller_slug ?? '' },
      customer:
        row.customer_id === null
          ? null
          : {
              id: row.customer_id,
              label: row.customer_label ?? 'Client',
              orders: row.customer_orders ?? 0,
            },
      sellerOrderId: row.seller_order_id,
      topic: row.topic,
      subject: row.subject,
      status: row.status,
      startedBy: row.started_by,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      last:
        row.last_author === null
          ? null
          : {
              body: row.last_body === null ? null : row.last_body.slice(0, 140),
              author: row.last_author,
              photo: row.last_photo === true,
            },
      unread: row.unread,
    };
  }

  /** The reader's requests (staff: all, or by status and by shops / customers), newest first. */
  public async list(who: Side, status?: string, kind?: string): Promise<TeamTicketList> {
    const filter =
      (status === 'OPEN' || status === 'ANSWERED' || status === 'CLOSED'
        ? ` AND t.status = '${status}'`
        : '') +
      (who.kind !== 'STAFF'
        ? ''
        : kind === 'CUSTOMER'
          ? ' AND t.customer_id IS NOT NULL'
          : kind === 'SELLER'
            ? ' AND t.seller_id IS NOT NULL'
            : '');
    const rows = await this.rows(who, filter, []);
    return {
      items: rows.map((row) => this.view(row)),
      unread: rows.filter((r) => r.unread).length,
    };
  }

  /** One request with its messages; opening it marks it read for the reader. */
  public async get(who: Side, id: string): Promise<TeamTicketDetail> {
    const row = (await this.rows(who, 'AND t.id = $2', [ticketId(id)]))[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const messages = await this.database.pool.query<{
      id: string;
      author: 'SELLER' | 'STAFF' | 'CUSTOMER';
      body: string | null;
      image_url: string | null;
      created_at: Date;
    }>(
      `SELECT id, author, body, image_url, created_at FROM (
         SELECT id, author, body, image_url, created_at FROM sellers.team_ticket_messages
         WHERE ticket_id = $1 ORDER BY created_at DESC, id DESC LIMIT ${MESSAGES}) m
       ORDER BY created_at, id`,
      [row.id],
    );
    await this.database.pool.query(
      `UPDATE sellers.team_tickets SET ${this.readAt(who)} = clock_timestamp() WHERE id = $1`,
      [row.id],
    );
    return {
      ...this.view({ ...row, unread: false }),
      messages: messages.rows.map((m) => ({
        id: m.id,
        author: m.author,
        mine: m.author === who.kind,
        body: m.body,
        imageUrl: m.image_url,
        createdAt: m.created_at.toISOString(),
      })),
    };
  }

  private async transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Adds a message: the team's answer waits for the shop, the shop's waits for the team. */
  private async post(
    client: PoolClient,
    ticket: string,
    who: Side,
    body: string | null,
    imageUrl: string | null,
  ) {
    await client.query(
      `INSERT INTO sellers.team_ticket_messages (ticket_id, author, author_id, body, image_url)
       VALUES ($1, $2, $3, $4, $5)`,
      [ticket, who.kind, who.userId, body, imageUrl],
    );
    await client.query(
      `UPDATE sellers.team_tickets SET updated_at = clock_timestamp(),
         status = $2, ${this.readAt(who)} = clock_timestamp()
       WHERE id = $1`,
      [ticket, who.kind === 'STAFF' ? 'ANSWERED' : 'OPEN'],
    );
  }

  /**
   * The shop or the customer hears of the team's message: the shop by email; the customer in the
   * app's notifications and by email (« Contactez-nous »). Never fails the request.
   */
  private async tellShop(who: Side, ticket: string) {
    if (who.kind !== 'STAFF') return;
    const row = (
      await this.database.pool.query<{
        seller_id: string | null;
        customer_id: string | null;
        subject: string;
      }>('SELECT seller_id, customer_id, subject FROM sellers.team_tickets WHERE id = $1', [ticket])
    ).rows[0];
    if (!row) return;
    if (row.seller_id !== null && this.notifier)
      await this.notifier
        .teamTicketReply(row.seller_id, ticket, row.subject)
        .catch(() => this.logger?.warn({ code: 'TEAM_TICKET_MAIL_FAILED', ticket }));
    if (row.customer_id !== null) {
      await this.database.pool
        .query(
          `INSERT INTO commerce.customer_inbox (customer_id, kind, title, body, path)
           VALUES ($1, 'MESSAGE', $2::jsonb, $3::jsonb, $4)`,
          [
            row.customer_id,
            JSON.stringify({
              fr: 'L’équipe Atlas DZ vous a répondu',
              ar: 'ردّ عليك فريق أطلس',
              en: 'The Atlas DZ team replied',
            }),
            JSON.stringify({ fr: row.subject, ar: row.subject, en: row.subject }),
            `/contact/${ticket}`,
          ],
        )
        // The reply is saved either way; the log shows the notice that was not.
        .catch(() => this.logger?.warn({ code: 'INBOX_WRITE_FAILED', ticket }));
      if (this.notifier)
        await this.notifier
          .contactReply(row.customer_id, ticket, row.subject)
          .catch(() => this.logger?.warn({ code: 'TEAM_TICKET_MAIL_FAILED', ticket }));
    }
  }

  private async owned(client: PoolClient, who: Side, id: string) {
    const found = await client.query<{ id: string }>(
      `SELECT id FROM sellers.team_tickets WHERE id = $1 ${
        who.kind === 'SELLER'
          ? 'AND seller_id = $2'
          : who.kind === 'CUSTOMER'
            ? 'AND customer_id = $2'
            : ''
      } FOR UPDATE`,
      who.kind === 'SELLER'
        ? [ticketId(id), who.sellerId]
        : who.kind === 'CUSTOMER'
          ? [ticketId(id), who.userId]
          : [ticketId(id)],
    );
    if (!found.rows[0]) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return found.rows[0].id;
  }

  public async create(who: Side, raw: unknown): Promise<TeamTicketDetail> {
    if (who.kind === 'CUSTOMER') return this.contact(who, raw);
    const input =
      who.kind === 'SELLER'
        ? { ...parsed(CreateTeamTicketInputSchema, raw), sellerId: who.sellerId }
        : parsed(StaffCreateTeamTicketInputSchema, raw);
    const id = await this.transaction(async (client) => {
      const shop = await client.query(
        "SELECT 1 FROM sellers.sellers WHERE id = $1 AND status <> 'REJECTED'",
        [input.sellerId],
      );
      if (!shop.rows[0]) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      const created = await client.query<{ id: string }>(
        `INSERT INTO sellers.team_tickets (seller_id, topic, subject, started_by)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.sellerId, input.topic, input.subject, who.kind],
      );
      const ticket = created.rows[0]?.id;
      if (!ticket) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      await this.post(client, ticket, who, input.body, null);
      return ticket;
    });
    await this.tellShop(who, id);
    return this.get(who, id);
  }

  /** A customer's « Contactez-nous »: a real account (no guest), their own order if named. */
  private async contact(
    who: Extract<Side, { kind: 'CUSTOMER' }>,
    raw: unknown,
  ): Promise<TeamTicketDetail> {
    const input = parsed(CreateContactInputSchema, raw);
    const id = await this.transaction(async (client) => {
      const user = await client.query<{ guest: boolean }>(
        "SELECT guest FROM identity.users WHERE id = $1 AND status = 'ACTIVE'",
        [who.userId],
      );
      if (!user.rows[0]) throw new SafeApplicationError('FORBIDDEN');
      if (user.rows[0].guest) throw new SafeApplicationError('ACCOUNT_REQUIRED');
      if (input.sellerOrderId) {
        const order = await client.query(
          `SELECT 1 FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
           WHERE so.id = $1 AND o.customer_id = $2`,
          [input.sellerOrderId, who.userId],
        );
        if (!order.rows[0]) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      }
      const created = await client.query<{ id: string }>(
        `INSERT INTO sellers.team_tickets (customer_id, seller_order_id, topic, subject, started_by)
         VALUES ($1, $2, $3, $4, 'CUSTOMER') RETURNING id`,
        [who.userId, input.sellerOrderId ?? null, input.topic, contactSubject(input.body)],
      );
      const ticket = created.rows[0]?.id;
      if (!ticket) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      await this.post(client, ticket, who, input.body, null);
      return ticket;
    });
    return this.get(who, id);
  }

  public async send(who: Side, id: string, raw: unknown): Promise<TeamTicketDetail> {
    const { body } = parsed(TeamTicketMessageInputSchema, raw);
    const ticket = await this.transaction(async (client) => {
      const found = await this.owned(client, who, id);
      await this.post(client, found, who, body, null);
      return found;
    });
    await this.tellShop(who, ticket);
    return this.get(who, ticket);
  }

  /** A photo as its own message (raw JPEG, PNG or WebP, at most 5 MiB; stored as WebP). */
  public async photo(who: Side, id: string, raw: unknown): Promise<TeamTicketDetail> {
    if (!this.media) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    if (!Buffer.isBuffer(raw) || raw.length === 0)
      throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    if (raw.length > MAX_IMAGE_BYTES) throw new SafeApplicationError('PAYLOAD_TOO_LARGE');
    if (detectImage(raw) === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    const image = await normalizeImage(raw);
    if (image === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    const file = `${randomUUID()}.webp`;
    await this.media.store.put(file, image.large);
    let ticket: string;
    try {
      ticket = await this.transaction(async (client) => {
        const found = await this.owned(client, who, id);
        await this.post(client, found, who, null, `/media/${file}`);
        return found;
      });
    } catch (error) {
      await this.media.store.remove(file).catch(() => undefined);
      throw error;
    }
    await this.tellShop(who, ticket);
    return this.get(who, ticket);
  }

  public async close(who: Side, id: string): Promise<TeamTicketDetail> {
    const ticket = await this.transaction(async (client) => {
      const found = await this.owned(client, who, id);
      await client.query(
        `UPDATE sellers.team_tickets SET status = 'CLOSED', updated_at = clock_timestamp()
         WHERE id = $1`,
        [found],
      );
      return found;
    });
    return this.get(who, ticket);
  }
}

export const TEAM_TICKETS = Symbol('atlas.team-tickets');

/** « Aide Atlas » in Seller Center and the shop's app. */
@Controller('api/v1/seller/team-tickets')
@RequirePermission('support.manage')
export class SellerTeamTicketsController {
  public constructor(@Inject(TEAM_TICKETS) private readonly tickets: TeamTickets) {}

  @Get()
  @RateLimited('authenticated', 'sellers.team_tickets.list')
  public list(@Req() req: AuthenticatedRequest) {
    return this.tickets.list(shopSide(req));
  }

  @Post()
  @HttpCode(201)
  @RateLimited('authenticated', 'sellers.team_tickets.create')
  public create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.tickets.create(shopSide(req), body);
  }

  @Get(':ticketId')
  @RateLimited('authenticated', 'sellers.team_tickets.read')
  public get(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.get(shopSide(req), id);
  }

  @Post(':ticketId/messages')
  @HttpCode(200)
  @RateLimited('authenticated', 'sellers.team_tickets.send')
  public send(
    @Req() req: AuthenticatedRequest,
    @Param('ticketId') id: string,
    @Body() body: unknown,
  ) {
    return this.tickets.send(shopSide(req), id, body);
  }

  @Post(':ticketId/photo')
  @HttpCode(200)
  @RateLimited('authenticated', 'sellers.team_tickets.photo')
  public photo(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.photo(shopSide(req), id, req.body);
  }

  @Post(':ticketId/close')
  @HttpCode(200)
  @RateLimited('authenticated', 'sellers.team_tickets.close')
  public close(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.close(shopSide(req), id);
  }
}

/** « Contactez-nous » on the site and in the app: a customer's requests to the team. */
@Controller('api/v1/contact')
@RequirePermission('support.manage')
export class CustomerContactController {
  public constructor(@Inject(TEAM_TICKETS) private readonly tickets: TeamTickets) {}

  @Get()
  @RateLimited('authenticated', 'customers.contact.list')
  public list(@Req() req: AuthenticatedRequest) {
    return this.tickets.list(customerSide(req));
  }

  @Post()
  @HttpCode(201)
  @RateLimited('authenticated', 'customers.contact.create')
  public create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.tickets.create(customerSide(req), body);
  }

  @Get(':ticketId')
  @RateLimited('authenticated', 'customers.contact.read')
  public get(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.get(customerSide(req), id);
  }

  @Post(':ticketId/messages')
  @HttpCode(200)
  @RateLimited('authenticated', 'customers.contact.send')
  public send(
    @Req() req: AuthenticatedRequest,
    @Param('ticketId') id: string,
    @Body() body: unknown,
  ) {
    return this.tickets.send(customerSide(req), id, body);
  }

  @Post(':ticketId/photo')
  @HttpCode(200)
  @RateLimited('authenticated', 'customers.contact.photo')
  public photo(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.photo(customerSide(req), id, req.body);
  }

  @Post(':ticketId/close')
  @HttpCode(200)
  @RateLimited('authenticated', 'customers.contact.close')
  public close(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.close(customerSide(req), id);
  }
}

/** The team's side: every shop's requests, answers, and requests the team starts. */
@Controller('api/v1/admin/team-tickets')
@RequirePermission('support.escalations', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
export class AdminTeamTicketsController {
  public constructor(@Inject(TEAM_TICKETS) private readonly tickets: TeamTickets) {}

  @Get()
  @RequirePermission('admin.support.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.team_tickets.list')
  public list(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('kind') kind?: string,
  ) {
    return this.tickets.list(staffSide(req), status, kind);
  }

  @Post()
  @HttpCode(201)
  @RateLimited('authenticated', 'admin.team_tickets.create')
  public create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.tickets.create(staffSide(req), body);
  }

  @Get(':ticketId')
  @RequirePermission('admin.support.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.team_tickets.read')
  public get(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.get(staffSide(req), id);
  }

  @Post(':ticketId/messages')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.team_tickets.send')
  public send(
    @Req() req: AuthenticatedRequest,
    @Param('ticketId') id: string,
    @Body() body: unknown,
  ) {
    return this.tickets.send(staffSide(req), id, body);
  }

  @Post(':ticketId/photo')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.team_tickets.photo')
  public photo(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.photo(staffSide(req), id, req.body);
  }

  @Post(':ticketId/close')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.team_tickets.close')
  public close(@Req() req: AuthenticatedRequest, @Param('ticketId') id: string) {
    return this.tickets.close(staffSide(req), id);
  }
}

/** Builds the service from what the app has (photos and email are optional). */
export function teamTicketsFactory(
  database: SharedDatabasePool,
  media?: ProductMediaService | null,
  notifier?: MarketplaceNotifier | null,
  logger?: Logger | null,
) {
  return new TeamTickets(database, media ?? null, notifier ?? null, logger ?? null);
}

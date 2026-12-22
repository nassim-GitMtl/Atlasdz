import { randomUUID } from 'node:crypto';
import {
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

/** Who reads or writes: a member of one shop, or the Atlas team. */
type Side =
  | { readonly kind: 'SELLER'; readonly userId: string; readonly sellerId: string }
  | { readonly kind: 'STAFF'; readonly userId: string };

interface TicketRow {
  id: string;
  seller_id: string;
  seller_name: string;
  seller_slug: string;
  topic: TeamTicket['topic'];
  subject: string;
  status: TeamTicket['status'];
  started_by: TeamTicket['startedBy'];
  created_at: Date;
  updated_at: Date;
  last_body: string | null;
  last_author: 'SELLER' | 'STAFF' | null;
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
  ) {}

  private readAt = (who: Side) => (who.kind === 'SELLER' ? 'seller_read_at' : 'staff_read_at');

  private async rows(who: Side, where: string, values: unknown[]) {
    const other = who.kind === 'SELLER' ? 'STAFF' : 'SELLER';
    const mine = who.kind === 'SELLER' ? 't.seller_id = $1' : '$1::uuid IS NULL';
    const result = await this.database.pool.query<TicketRow>(
      `SELECT t.id, t.seller_id, s.name AS seller_name, s.slug AS seller_slug, t.topic, t.subject,
         t.status, t.started_by, t.created_at, t.updated_at,
         lm.body AS last_body, lm.author AS last_author, lm.image_url IS NOT NULL AS last_photo,
         EXISTS (SELECT 1 FROM sellers.team_ticket_messages m WHERE m.ticket_id = t.id
           AND m.author = '${other}'
           AND m.created_at > COALESCE(t.${this.readAt(who)}, '-infinity')) AS unread
       FROM sellers.team_tickets t
       JOIN sellers.sellers s ON s.id = t.seller_id
       LEFT JOIN LATERAL (SELECT body, author, image_url FROM sellers.team_ticket_messages
         WHERE ticket_id = t.id ORDER BY created_at DESC, id DESC LIMIT 1) lm ON true
       WHERE ${mine} ${where}
       ORDER BY t.updated_at DESC, t.id DESC LIMIT 200`,
      [who.kind === 'SELLER' ? who.sellerId : null, ...values],
    );
    return result.rows;
  }

  private view(row: TicketRow): TeamTicket {
    return {
      id: row.id,
      shop: { id: row.seller_id, name: row.seller_name, slug: row.seller_slug },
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

  /** The reader's requests (staff: all, or those waiting for the team), newest first. */
  public async list(who: Side, status?: string): Promise<TeamTicketList> {
    const filter =
      status === 'OPEN' || status === 'ANSWERED' || status === 'CLOSED'
        ? ` AND t.status = '${status}'`
        : '';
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
      author: 'SELLER' | 'STAFF';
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
      [ticket, who.kind === 'SELLER' ? 'OPEN' : 'ANSWERED'],
    );
  }

  /** The shop hears of the team's message by email (its first lines and a link), never fails. */
  private async tellShop(who: Side, ticket: string) {
    if (who.kind !== 'STAFF' || !this.notifier) return;
    const row = (
      await this.database.pool.query<{ seller_id: string; subject: string }>(
        'SELECT seller_id, subject FROM sellers.team_tickets WHERE id = $1',
        [ticket],
      )
    ).rows[0];
    if (row)
      await this.notifier
        .teamTicketReply(row.seller_id, ticket, row.subject)
        .catch(() => undefined);
  }

  private async owned(client: PoolClient, who: Side, id: string) {
    const found = await client.query<{ id: string }>(
      `SELECT id FROM sellers.team_tickets WHERE id = $1 ${
        who.kind === 'SELLER' ? 'AND seller_id = $2' : ''
      } FOR UPDATE`,
      who.kind === 'SELLER' ? [ticketId(id), who.sellerId] : [ticketId(id)],
    );
    if (!found.rows[0]) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return found.rows[0].id;
  }

  public async create(who: Side, raw: unknown): Promise<TeamTicketDetail> {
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

/** The team's side: every shop's requests, answers, and requests the team starts. */
@Controller('api/v1/admin/team-tickets')
@RequirePermission('support.escalations', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
export class AdminTeamTicketsController {
  public constructor(@Inject(TEAM_TICKETS) private readonly tickets: TeamTickets) {}

  @Get()
  @RequirePermission('admin.support.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.team_tickets.list')
  public list(@Req() req: AuthenticatedRequest, @Query('status') status?: string) {
    return this.tickets.list(staffSide(req), status);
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
) {
  return new TeamTickets(database, media ?? null, notifier ?? null);
}

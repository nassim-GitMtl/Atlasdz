import { SafeApplicationError, type CheckoutQuote } from '@atlas/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** Addresses kept per client (the oldest goes first). */
const KEEP = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Addresses on the account (owner, 2026-12-18): a placed order remembers its recipient, phone,
 * commune and delivery way; the same details again only move it to the top.
 */
export async function rememberAddress(
  pool: Pool,
  userId: string,
  quote: CheckoutQuote,
): Promise<void> {
  const contact = quote.deliveryContact;
  const destination = quote.destination;
  if (contact === undefined || destination === undefined) return;
  const desk = quote.sellers.some((seller) => seller.deliveryRate?.mode === 'STOP_DESK');
  await pool.query(
    `INSERT INTO commerce.customer_addresses
       (user_id, recipient_name, phone, destination_id, destination_name, wilaya_id, wilaya_name,
        delivery_mode)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, recipient_name, phone, destination_id) DO UPDATE
       SET delivery_mode = EXCLUDED.delivery_mode, last_used_at = clock_timestamp()`,
    [
      userId,
      contact.recipientName,
      contact.phone,
      destination.id,
      JSON.stringify(destination.name),
      destination.wilaya?.id ?? null,
      destination.wilaya ? JSON.stringify(destination.wilaya.name) : null,
      desk ? 'STOP_DESK' : 'HOME',
    ],
  );
  await pool.query(
    `DELETE FROM commerce.customer_addresses WHERE user_id = $1 AND id NOT IN (
       SELECT id FROM commerce.customer_addresses WHERE user_id = $1
       ORDER BY last_used_at DESC LIMIT ${KEEP})`,
    [userId],
  );
}

interface Row {
  id: string;
  recipient_name: string;
  phone: string;
  destination_id: string;
  destination_name: Record<string, string>;
  wilaya_id: string | null;
  wilaya_name: Record<string, string> | null;
  delivery_mode: 'HOME' | 'STOP_DESK';
  last_used_at: Date;
}

/** The client's saved addresses, last used first: the first one also gives the remembered way. */
@Controller('api/v1/account/addresses')
@RequirePermission('order.create')
export class CustomerAddressesController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'account.addresses.read')
  public async list(@Req() req: AuthenticatedRequest) {
    const rows = await this.database.pool.query<Row>(
      `SELECT id, recipient_name, phone, destination_id, destination_name, wilaya_id, wilaya_name,
         delivery_mode, last_used_at
       FROM commerce.customer_addresses WHERE user_id = $1
       ORDER BY last_used_at DESC LIMIT ${KEEP}`,
      [this.customer(req)],
    );
    return {
      items: rows.rows.map((row) => ({
        id: row.id,
        recipientName: row.recipient_name,
        phone: row.phone,
        destinationId: row.destination_id,
        destinationName: row.destination_name,
        wilayaId: row.wilaya_id,
        wilayaName: row.wilaya_name,
        deliveryMode: row.delivery_mode,
        lastUsedAt: row.last_used_at.toISOString(),
      })),
    };
  }

  @Delete(':id')
  @HttpCode(204)
  @RateLimited('authenticated', 'account.addresses.write')
  public async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    if (!UUID.test(id)) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.database.pool.query(
      'DELETE FROM commerce.customer_addresses WHERE id = $1 AND user_id = $2',
      [id, this.customer(req)],
    );
  }
}

interface LocationRow {
  id: string;
  name_fr: string;
  name_ar: string;
  wilaya_id: string;
}

/**
 * The commune on the account (owner, 2026-12-18): the one the client last picked anywhere, else
 * the commune of their last order. A new browser or phone starts from it.
 */
@Controller('api/v1/account/location')
@RequirePermission('order.create')
export class CustomerLocationController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  private customer(req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return p.userId;
  }

  @Get()
  @RateLimited('authenticated', 'account.location.read')
  public async get(@Req() req: AuthenticatedRequest) {
    const { rows } = await this.database.pool.query<LocationRow>(
      `SELECT c.id, c.name_fr, c.name_ar, c.wilaya_id FROM locations.communes c
       WHERE c.is_active AND c.id = COALESCE(
         (SELECT commune_id FROM commerce.customer_locations WHERE user_id = $1),
         (SELECT destination_id FROM commerce.customer_addresses WHERE user_id = $1
          ORDER BY last_used_at DESC LIMIT 1))`,
      [this.customer(req)],
    );
    const row = rows[0];
    return {
      commune: row
        ? { id: row.id, name: { fr: row.name_fr, ar: row.name_ar }, wilayaId: row.wilaya_id }
        : null,
    };
  }

  @Post()
  @HttpCode(200)
  @RateLimited('authenticated', 'account.location.write')
  public async save(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const communeId =
      typeof body === 'object' && body !== null && 'communeId' in body
        ? (body as { communeId: unknown }).communeId
        : undefined;
    if (typeof communeId !== 'string' || !UUID.test(communeId))
      throw new SafeApplicationError('VALIDATION_FAILED');
    const { rowCount } = await this.database.pool.query(
      `INSERT INTO commerce.customer_locations (user_id, commune_id)
       SELECT $1, c.id FROM locations.communes c WHERE c.id = $2 AND c.is_active
       ON CONFLICT (user_id) DO UPDATE
         SET commune_id = EXCLUDED.commune_id, updated_at = clock_timestamp()`,
      [this.customer(req), communeId],
    );
    if (rowCount !== 1) throw new SafeApplicationError('VALIDATION_FAILED');
    return { status: 'SAVED' as const };
  }
}

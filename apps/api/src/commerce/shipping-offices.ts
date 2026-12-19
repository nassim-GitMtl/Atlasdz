import {
  ChooseOrderOfficeInputSchema,
  SafeApplicationError,
  ShippingOfficeInputSchema,
  type ShippingOffice,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/** At most this many offices per shop. */
const MAX_OFFICES = 30;

function seller(req: AuthenticatedRequest) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}

interface OfficeRow {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly maps_url: string | null;
}
const office = (row: OfficeRow): ShippingOffice => ({
  id: row.id,
  name: row.name,
  address: row.address,
  mapsUrl: row.maps_url,
});

/**
 * The shop's courier offices (owner, 2026-12-19): name, address and Google Maps link, picked for
 * orders collected at an office and shown to the client.
 */
@Controller('api/v1/seller/shipping-offices')
export class ShippingOfficesController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get()
  @RequirePermission('delivery.read')
  @RateLimited('authenticated', 'seller.shipping_offices.read')
  public async list(@Req() req: AuthenticatedRequest) {
    const rows = await this.database.pool.query<OfficeRow>(
      `SELECT id, name, address, maps_url FROM sellers.shipping_offices
       WHERE seller_id = $1 ORDER BY created_at, id`,
      [seller(req).sellerId],
    );
    return { items: rows.rows.map(office) };
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.shipping_offices.write')
  public async add(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = ShippingOfficeInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const row = await this.database.pool.query<OfficeRow>(
      `INSERT INTO sellers.shipping_offices (seller_id, name, address, maps_url)
       SELECT $1, $2, $3, $4
       WHERE (SELECT count(*) FROM sellers.shipping_offices WHERE seller_id = $1) < ${MAX_OFFICES}
       RETURNING id, name, address, maps_url`,
      [
        seller(req).sellerId,
        input.data.name,
        input.data.address ?? null,
        input.data.mapsUrl ?? null,
      ],
    );
    const added = row.rows[0];
    if (!added) throw new SafeApplicationError('VALIDATION_FAILED');
    return office(added);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.shipping_offices.write')
  public async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<void> {
    if (!UuidSchema.safeParse(id).success) return;
    await this.database.pool.query(
      'DELETE FROM sellers.shipping_offices WHERE id = $1 AND seller_id = $2',
      [id, seller(req).sellerId],
    );
  }
}

/**
 * The office an order collected at an office goes to (owner, 2026-12-19). A copy is kept on the
 * order; the shop can change it until the order is finished.
 */
@Controller('api/v1/seller/orders/:sellerOrderId/office')
export class SellerOrderOfficeController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Post()
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.office')
  public async choose(
    @Req() req: AuthenticatedRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const input = ChooseOrderOfficeInputSchema.safeParse(body);
    if (!UuidSchema.safeParse(sellerOrderId).success)
      throw new SafeApplicationError('ORDER_NOT_FOUND');
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const order = await this.database.pool.query<{ pickup: boolean; open: boolean }>(
      `SELECT so.snapshot->'deliveryRate'->>'mode' = 'STOP_DESK' AS pickup,
         so.status IN ('ACCEPTED','PREPARING','SHIPPED','DELIVERY_FAILED') AS open
       FROM commerce.seller_orders so WHERE so.id = $1 AND so.seller_id = $2`,
      [sellerOrderId, actor.sellerId],
    );
    const found = order.rows[0];
    if (!found) throw new SafeApplicationError('ORDER_NOT_FOUND');
    if (!found.pickup || !found.open) throw new SafeApplicationError('VALIDATION_FAILED');
    const saved = await this.database.pool.query<OfficeRow>(
      `INSERT INTO commerce.seller_order_offices
         (seller_order_id, name, address, maps_url, chosen_by)
       SELECT $1, o.name, o.address, o.maps_url, $4
       FROM sellers.shipping_offices o WHERE o.id = $2 AND o.seller_id = $3
       ON CONFLICT (seller_order_id) DO UPDATE SET name = EXCLUDED.name,
         address = EXCLUDED.address, maps_url = EXCLUDED.maps_url,
         chosen_by = EXCLUDED.chosen_by, chosen_at = clock_timestamp()
       RETURNING seller_order_id AS id, name, address, maps_url`,
      [sellerOrderId, input.data.officeId, actor.sellerId, actor.userId],
    );
    const row = saved.rows[0];
    if (!row) throw new SafeApplicationError('VALIDATION_FAILED');
    return { pickupOffice: { name: row.name, address: row.address, mapsUrl: row.maps_url } };
  }
}

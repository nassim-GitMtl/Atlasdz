import {
  ConnectPlatformCourierInputSchema,
  CourierDeskListSchema,
  CourierPriceGridSchema,
  DeliveryFeeSettingsSchema,
  DeliveryOptionsSchema,
  PlatformCouriersSchema,
  SafeApplicationError,
  UpdatePlatformCourierInputSchema,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { CourierError } from './couriers.js';
import {
  PLATFORM_COURIERS,
  PlatformCourierError,
  type PlatformCourierService,
} from './platform-couriers.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

const uuid = (value: string) => {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return parsed.data;
};
function mapped(error: unknown): never {
  if (error instanceof PlatformCourierError)
    throw new SafeApplicationError(
      error.code === 'NOT_FOUND' ? 'RESOURCE_NOT_FOUND' : 'VALIDATION_FAILED',
    );
  if (error instanceof CourierError)
    throw new SafeApplicationError(
      error.code === 'CREDENTIALS_REFUSED' ? 'VALIDATION_FAILED' : 'SERVICE_UNAVAILABLE',
    );
  throw error;
}
const wilaya = (value: string | undefined) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 58) throw new SafeApplicationError('VALIDATION_FAILED');
  return n;
};

/** Admin › Livraison: Atlas DZ's courier accounts, the fee, the price grid. */
@Controller('api/v1/admin/delivery')
@RequirePermission('delivery.admin', GLOBAL)
export class AdminCourierAccountsController {
  public constructor(
    @Inject(PLATFORM_COURIERS) private readonly couriers: PlatformCourierService,
  ) {}

  @Get('couriers')
  @RequirePermission('admin.delivery.view', GLOBAL)
  @RateLimited('authenticated', 'delivery.admin.read')
  public async list() {
    return PlatformCouriersSchema.parse(await this.couriers.overview());
  }

  @Post('couriers')
  @HttpCode(201)
  @RateLimited('authenticated', 'delivery.admin.connect')
  public async connect(@Req() req: Request, @Body() body: unknown) {
    const input = ConnectPlatformCourierInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const id = await this.couriers
      .connect(input.data, getRequestPrincipal(req).userId, req.correlationId)
      .catch(mapped);
    return { id };
  }

  @Post('couriers/:id')
  @HttpCode(200)
  @RateLimited('authenticated', 'delivery.admin.write')
  public async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const input = UpdatePlatformCourierInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const change = {
      ...(input.data.enabled === undefined ? {} : { enabled: input.data.enabled }),
      ...(input.data.name === undefined ? {} : { name: input.data.name }),
    };
    await this.couriers
      .update(uuid(id), change, getRequestPrincipal(req).userId, req.correlationId)
      .catch(mapped);
    return { status: 'UPDATED' };
  }

  @Post('couriers/:id/refresh')
  @HttpCode(200)
  @RateLimited('authenticated', 'delivery.admin.write')
  public async refresh(@Param('id') id: string) {
    await this.couriers.refresh(uuid(id)).catch(mapped);
    return { status: 'QUEUED' };
  }

  @Post('couriers/:id/remove')
  @HttpCode(200)
  @RateLimited('authenticated', 'delivery.admin.write')
  public async remove(@Req() req: Request, @Param('id') id: string) {
    await this.couriers
      .remove(uuid(id), getRequestPrincipal(req).userId, req.correlationId)
      .catch(mapped);
    return { status: 'REMOVED' };
  }

  @Post('fees')
  @HttpCode(200)
  @RateLimited('authenticated', 'delivery.admin.write')
  public async fees(@Req() req: Request, @Body() body: unknown) {
    const input = DeliveryFeeSettingsSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return DeliveryFeeSettingsSchema.parse(
      await this.couriers.setFees(input.data, getRequestPrincipal(req).userId),
    );
  }

  @Get('prices')
  @RequirePermission('admin.delivery.view', GLOBAL)
  @RateLimited('authenticated', 'delivery.admin.read')
  public async prices(@Query('from') from?: string, @Query('to') to?: string) {
    return CourierPriceGridSchema.parse(await this.couriers.grid(wilaya(from), wilaya(to)));
  }
}

/** Shop and app: the couriers that reach the customer's commune, per shop of the cart. */
@Controller('api/v1/catalog/delivery')
export class DeliveryOptionsController {
  public constructor(
    @Inject(PLATFORM_COURIERS) private readonly couriers: PlatformCourierService,
  ) {}

  @Get('options')
  @Public()
  public async options(
    @Query('destinationId') destinationId?: string,
    @Query('sellerIds') sellerIds?: string,
  ) {
    const destination = uuid(destinationId ?? '');
    const sellers = (sellerIds ?? '').split(',').filter(Boolean).slice(0, 20).map(uuid);
    return DeliveryOptionsSchema.parse({
      sellers: await this.couriers.options(destination, sellers),
    });
  }

  @Get('desks')
  @Public()
  public async desks(
    @Query('accountId') accountId?: string,
    @Query('destinationId') destinationId?: string,
  ) {
    const items = await this.couriers
      .desks(uuid(accountId ?? ''), uuid(destinationId ?? ''))
      .catch(mapped);
    return CourierDeskListSchema.parse({ items });
  }
}

/** Seller Center › Livraison: where the shop hands its parcels to couriers. */
@Controller('api/v1/seller/pickup')
export class SellerPickupController {
  public constructor(
    @Inject(PLATFORM_COURIERS) private readonly couriers: PlatformCourierService,
  ) {}

  private seller(req: Request) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    return { sellerId: p.scope.id, userId: p.userId };
  }

  @Get()
  @RequirePermission('delivery.read')
  @RateLimited('authenticated', 'seller.pickup.read')
  public async read(@Req() req: Request) {
    return { communeId: await this.couriers.pickup(this.seller(req).sellerId) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.pickup.write')
  public async save(@Req() req: Request, @Body() body: unknown) {
    const actor = this.seller(req);
    const communeId = UuidSchema.safeParse((body as { communeId?: unknown } | null)?.communeId);
    if (!communeId.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.couriers
      .setPickup(actor.sellerId, communeId.data, actor.userId, req.correlationId)
      .catch(mapped);
    return { communeId: communeId.data };
  }
}

import { DeliveryWriteError } from '@atlas/commerce';
import {
  DeliveryDestinationSchema,
  DeliveryFeesQuerySchema,
  DeliveryFeesSchema,
  SafeApplicationError,
  SellerDeliveryRateSchema,
  SetSellerDeliveryRateInputSchema,
  SetAllWilayaRatesInputSchema,
  UuidSchema,
  FreeShippingSchema,
  CarrierChoiceSchema,
  SellerCarriersSchema,
} from '@atlas/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { PLATFORM_COURIERS, type PlatformCourierService } from '../couriers/platform-couriers.js';
import {
  Public,
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from './order-infrastructure.js';
type Request = AuthenticatedRequest & CorrelatedRequest;
async function mapped<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof DeliveryWriteError) throw new SafeApplicationError(error.code);
    throw error;
  }
}
function seller(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, actorId: p.userId };
}
@Controller('api/v1/delivery')
export class DeliveryDestinationsController {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
    // Atlas DZ's couriers (absent without the identity key).
    @Optional()
    @Inject(PLATFORM_COURIERS)
    private readonly couriers: PlatformCourierService | null = null,
  ) {}
  /** Public reference data: shoppers pick their commune before any account exists. */
  @Get('destinations')
  @Public()
  async list() {
    return mapped(async () => ({
      items: DeliveryDestinationSchema.array().parse(await this.orders.listDestinations()),
    }));
  }
  /** Public: each seller's fee to one commune, or that it does not deliver there. */
  @Get('fees')
  @Public()
  async fees(@Query() query: unknown) {
    const input = DeliveryFeesQuerySchema.safeParse(query);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      DeliveryFeesSchema.parse({
        items: await this.orders.sellerFees(input.data.destinationId, input.data.sellerIds),
      }),
    );
  }
  /**
   * Public: the communes each seller delivers to now (all open shops without sellerIds), so
   * pickers only offer places where an order can be placed.
   */
  @Get('coverage')
  @Public()
  async coverage(@Query('sellerIds') raw?: string) {
    const ids = raw === undefined ? undefined : raw.split(',').filter(Boolean);
    if (
      ids &&
      (ids.length === 0 || ids.length > 20 || !ids.every((id) => UuidSchema.safeParse(id).success))
    )
      throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () => {
      const items = await this.orders.deliveryCoverage(ids);
      if (!this.couriers) return { items };
      // Atlas DZ's couriers also reach communes from each shop's pickup wilaya.
      const byCourier = await this.couriers.coverage(ids);
      const merged = items.map((item) => ({
        ...item,
        destinationIds: [
          ...new Set([...item.destinationIds, ...(byCourier.get(item.sellerId) ?? [])]),
        ],
      }));
      for (const [sellerId, destinationIds] of byCourier)
        if (!merged.some((item) => item.sellerId === sellerId))
          merged.push({ sellerId, destinationIds });
      return { items: merged };
    });
  }
}
@Controller('api/v1/seller/delivery')
export class SellerDeliveryController {
  constructor(@Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort) {}
  @Get()
  @RequirePermission('delivery.read')
  @RateLimited('authenticated', 'commerce.seller_delivery.read')
  async list(@Req() req: Request) {
    const actor = seller(req);
    return mapped(async () => ({
      items: SellerDeliveryRateSchema.array().parse(
        await this.orders.listSellerRates(actor.sellerId),
      ),
    }));
  }
  /** The couriers the shop may ship with, and its default (owner, 2026-12-12). */
  @Get('carriers')
  @RequirePermission('delivery.read')
  @RateLimited('authenticated', 'commerce.seller_delivery.read')
  async carriers(@Req() req: Request) {
    const actor = seller(req);
    return mapped(async () =>
      SellerCarriersSchema.parse(await this.orders.sellerCarriers(actor.sellerId)),
    );
  }
  @Post('carriers/default')
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_delivery.write')
  async setDefaultCarrier(@Req() req: Request, @Body() body: unknown) {
    const actor = seller(req);
    const input = CarrierChoiceSchema.safeParse((body as { carrier?: unknown } | null)?.carrier);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerCarriersSchema.parse(await this.orders.setDefaultCarrier(actor.sellerId, input.data)),
    );
  }
  /** « Livraison gratuite dès X DA » (owner, 2026-12-12). Declared before :destinationId. */
  @Get('free-shipping')
  @RequirePermission('delivery.read')
  @RateLimited('authenticated', 'commerce.seller_delivery.read')
  async freeShipping(@Req() req: Request) {
    const actor = seller(req);
    return mapped(async () => this.orders.getFreeShipping(actor.sellerId));
  }
  @Post('free-shipping')
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_delivery.write')
  async setFreeShipping(@Req() req: Request, @Body() body: unknown) {
    const actor = seller(req);
    const input = FreeShippingSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      this.orders.setFreeShipping(
        actor.sellerId,
        input.data,
        { type: 'seller_user', id: actor.actorId },
        req.correlationId,
      ),
    );
  }
  /** « Même prix partout »: both fees for every wilaya (before :destinationId, which matches). */
  @Post('all')
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_delivery.write')
  async setAll(@Req() req: Request, @Body() body: unknown) {
    const actor = seller(req);
    const input = SetAllWilayaRatesInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () => ({
      items: SellerDeliveryRateSchema.array().parse(
        await this.orders.setAllWilayaRates(
          actor.sellerId,
          actor.actorId,
          input.data,
          req.correlationId,
        ),
      ),
    }));
  }
  @Post(':destinationId')
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_delivery.write')
  async set(
    @Req() req: Request,
    @Param('destinationId') destinationId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const id = UuidSchema.safeParse(destinationId);
    const input = SetSellerDeliveryRateInputSchema.safeParse(body);
    if (!id.success || !input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerDeliveryRateSchema.parse(
        await this.orders.setSellerRate(
          actor.sellerId,
          actor.actorId,
          id.data,
          input.data,
          req.correlationId,
        ),
      ),
    );
  }
}

/** Staff change a shop's delivery price or switch a destination off, from the vendor page. */
@Controller('api/v1/admin/sellers/:sellerId/delivery')
export class AdminDeliveryController {
  constructor(@Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort) {}
  /** Staff set a shop's free shipping too (admin edits everything on shops). */
  @Post('free-shipping')
  @HttpCode(200)
  @RequirePermission('delivery.admin', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.seller_delivery.write')
  async setFreeShipping(
    @Req() req: Request,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'staff' || p.scope.type !== 'GLOBAL')
      throw new SafeApplicationError('FORBIDDEN');
    const shop = UuidSchema.safeParse(sellerId);
    const input = FreeShippingSchema.safeParse(body);
    if (!shop.success || !input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      this.orders.setFreeShipping(
        shop.data,
        input.data,
        { type: 'staff', id: p.userId },
        req.correlationId,
      ),
    );
  }
  @Post(':destinationId')
  @HttpCode(200)
  @RequirePermission('delivery.admin', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.seller_delivery.write')
  async set(
    @Req() req: Request,
    @Param('sellerId') sellerId: string,
    @Param('destinationId') destinationId: string,
    @Body() body: unknown,
  ) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'staff' || p.scope.type !== 'GLOBAL')
      throw new SafeApplicationError('FORBIDDEN');
    const shop = UuidSchema.safeParse(sellerId);
    const id = UuidSchema.safeParse(destinationId);
    const input = SetSellerDeliveryRateInputSchema.safeParse(body);
    if (!shop.success || !id.success || !input.success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerDeliveryRateSchema.parse(
        await this.orders.setSellerRate(
          shop.data,
          p.userId,
          id.data,
          input.data,
          req.correlationId,
          'staff',
        ),
      ),
    );
  }
}

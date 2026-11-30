import {
  ConnectCourierInputSchema,
  CourierProviderSchema,
  CreateCourierParcelInputSchema,
  SafeApplicationError,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';

import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from '../commerce/order-infrastructure.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { COURIER_SERVICE, CourierService, ParcelError } from './courier-service.js';
import { CourierError } from './couriers.js';

type Request = AuthenticatedRequest & CorrelatedRequest;

function seller(request: Request) {
  const principal = getRequestPrincipal(request);
  if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: principal.scope.id, userId: principal.userId };
}

const refused = (path: string, reason: string) =>
  new SafeApplicationError('VALIDATION_FAILED', { fields: [{ path, reason }] });

/** Courier and parcel failures as safe API errors (the courier's own text is not echoed). */
async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CourierError) {
      if (error.code === 'UNAVAILABLE') throw new SafeApplicationError('SERVICE_UNAVAILABLE');
      if (error.code === 'CREDENTIALS_REFUSED') throw refused('token', 'COURIER_REFUSED');
      throw refused('parcel', 'COURIER_REJECTED');
    }
    if (error instanceof ParcelError) {
      if (error.code === 'ORDER_STATE') throw new SafeApplicationError('ORDER_STATE_CONFLICT');
      if (error.code === 'NOT_CONNECTED') throw refused('provider', 'COURIER_NOT_CONNECTED');
      if (error.code === 'STOP_DESK_UNAVAILABLE')
        throw refused('stopDeskId', 'STOP_DESK_UNAVAILABLE');
      throw refused('destination', 'DESTINATION_MISSING');
    }
    throw error;
  }
}

/** A seller's own courier accounts: connected by the owner, used for the shop's parcels. */
@Controller('api/v1/seller/couriers')
export class SellerCouriersController {
  public constructor(@Inject(COURIER_SERVICE) private readonly couriers: CourierService) {}

  @Get()
  @RequirePermission('delivery.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.couriers.list')
  public async list(@Req() request: Request) {
    return { items: await this.couriers.list(seller(request).sellerId) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.couriers.connect')
  public async connect(@Req() request: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(request);
    const input = ConnectCourierInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(() => this.couriers.connect(sellerId, userId, input.data, request.correlationId));
  }

  @Post(':provider/remove')
  @HttpCode(200)
  @RequirePermission('delivery.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.couriers.remove')
  public async remove(@Req() request: Request, @Param('provider') provider: string) {
    const { sellerId, userId } = seller(request);
    const parsed = CourierProviderSchema.safeParse(provider);
    if (!parsed.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const removed = await this.couriers.disconnect(
      sellerId,
      userId,
      parsed.data,
      request.correlationId,
    );
    if (!removed) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { removed: true };
  }
}

/** The courier parcel of one seller order: created once from the order, then read. */
@Controller('api/v1/seller/orders/:sellerOrderId/parcel')
export class SellerOrderParcelController {
  public constructor(
    @Inject(COURIER_SERVICE) private readonly couriers: CourierService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
  ) {}

  @Get()
  @RequirePermission('order.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order_parcel.read')
  public async read(@Req() request: Request, @Param('sellerOrderId') sellerOrderId: string) {
    const { sellerId } = seller(request);
    if (!UuidSchema.safeParse(sellerOrderId).success)
      throw new SafeApplicationError('ORDER_NOT_FOUND');
    // Null until a parcel is created (no error: most orders have none yet).
    return { parcel: await this.couriers.parcel(sellerId, sellerOrderId) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order_parcel.create')
  public async create(
    @Req() request: Request,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const { sellerId, userId } = seller(request);
    const input = CreateCourierParcelInputSchema.safeParse(body);
    if (!UuidSchema.safeParse(sellerOrderId).success || !input.success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    // Ownership first: another seller's order is simply not found.
    const order = await this.orders.getSellerOrder(sellerId, sellerOrderId);
    if (!order) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return mapped(() =>
      this.couriers.createParcel(
        order,
        userId,
        input.data.provider,
        request.correlationId,
        input.data.stopDeskId,
      ),
    );
  }

  /** The courier's offices in the order's wilaya (read from the courier when asked). */
  @Get('stop-desks')
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order_parcel.stop_desks')
  public async stopDesks(
    @Req() request: Request,
    @Param('sellerOrderId') sellerOrderId: string,
    @Query('provider') provider: unknown,
  ) {
    const { sellerId } = seller(request);
    const parsed = CourierProviderSchema.safeParse(provider);
    if (!UuidSchema.safeParse(sellerOrderId).success || !parsed.success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    const order = await this.orders.getSellerOrder(sellerId, sellerOrderId);
    if (!order) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return { items: await mapped(() => this.couriers.stopDesks(order, parsed.data)) };
  }
}

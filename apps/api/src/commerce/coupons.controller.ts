import { CouponError, type PostgresCouponRepository } from '@atlas/commerce';
import { CreateSellerCouponInputSchema, SafeApplicationError, UuidSchema } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';

export const SELLER_COUPONS = Symbol('atlas.seller-coupons');
export type CouponsPort = Pick<PostgresCouponRepository, 'list' | 'create' | 'setActive'>;
type Request = AuthenticatedRequest & CorrelatedRequest;

function seller(request: Request) {
  const principal = getRequestPrincipal(request);
  if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: principal.scope.id, userId: principal.userId };
}
const mapped = async <T>(work: () => Promise<T>) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CouponError)
      throw new SafeApplicationError(
        error.code === 'CONFLICT'
          ? 'ACCOUNT_CONFLICT'
          : error.code === 'LIMIT_REACHED'
            ? 'RATE_LIMITED'
            : error.code === 'FORBIDDEN'
              ? 'FORBIDDEN'
              : 'RESOURCE_NOT_FOUND',
      );
    throw error;
  }
};

/** The seller's own discount codes (percentage off its items, funded by the seller). */
@Controller('api/v1/seller/coupons')
export class SellerCouponsController {
  public constructor(@Inject(SELLER_COUPONS) private readonly coupons: CouponsPort) {}

  @Get()
  @RequirePermission('shop.coupons.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.coupons.list')
  public async list(@Req() req: Request) {
    return { items: await this.coupons.list(seller(req).sellerId) };
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('shop.coupons.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.coupons.create')
  public async create(@Req() req: Request, @Body() body: unknown) {
    const actor = seller(req);
    const input = CreateSellerCouponInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // A code to share needs its code; an automatic discount is named by the server.
    if (!input.data.automatic && !input.data.code)
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'code', reason: 'REQUIRED' }],
      });
    if (input.data.endsAt && new Date(input.data.endsAt).getTime() <= Date.now())
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'endsAt', reason: 'PAST' }],
      });
    return mapped(() =>
      this.coupons.create(actor.sellerId, actor.userId, input.data, req.correlationId),
    );
  }

  @Post(':couponId/:state')
  @HttpCode(200)
  @RequirePermission('shop.coupons.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.coupons.update')
  public async setActive(
    @Req() req: Request,
    @Param('couponId') couponId: string,
    @Param('state') state: string,
  ) {
    const actor = seller(req);
    if (!UuidSchema.safeParse(couponId).success || (state !== 'enable' && state !== 'disable'))
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return mapped(() =>
      this.coupons.setActive(
        actor.sellerId,
        actor.userId,
        couponId,
        state === 'enable',
        req.correlationId,
      ),
    );
  }
}

/** Staff create a discount for a shop (owner, 2026-12-11: admin edits everything on shops). */
@Controller('api/v1/admin/sellers/:sellerId/coupons')
export class AdminSellerCouponsController {
  public constructor(@Inject(SELLER_COUPONS) private readonly coupons: CouponsPort) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('catalog.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.sellers.coupons.create')
  public async create(
    @Req() req: Request,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(req);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL')
      throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(sellerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = CreateSellerCouponInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    if (!input.data.automatic && !input.data.code)
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'code', reason: 'REQUIRED' }],
      });
    if (input.data.endsAt && new Date(input.data.endsAt).getTime() <= Date.now())
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'endsAt', reason: 'PAST' }],
      });
    return mapped(() =>
      this.coupons.create(sellerId, principal.userId, input.data, req.correlationId, 'staff'),
    );
  }
}

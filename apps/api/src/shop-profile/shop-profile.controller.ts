import {
  AdminProfileChangeListSchema,
  ONBOARDING_SHOP_DESCRIPTION_MIN,
  RefuseProfileChangeInputSchema,
  SafeApplicationError,
  ShopProfileSchema,
  SubmitShopProfileInputSchema,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { SHOP_PROFILE, ShopProfileError, ShopProfileService } from './shop-profile.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

function seller(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}
export function mappedProfile(error: unknown): never {
  if (error instanceof ShopProfileError)
    throw new SafeApplicationError(error.code === 'NOT_FOUND' ? 'RESOURCE_NOT_FOUND' : 'FORBIDDEN');
  throw error;
}

/** Seller Center › Ma boutique: the shop's profile and its change waiting for staff. */
@Controller('api/v1/seller/profile')
export class SellerProfileController {
  public constructor(@Inject(SHOP_PROFILE) private readonly profiles: ShopProfileService) {}

  @Get()
  @RequirePermission('shop.profile.view')
  @RateLimited('authenticated', 'seller.profile.read')
  public async read(@Req() req: Request) {
    return ShopProfileSchema.parse(
      await this.profiles.view(seller(req).sellerId).catch(mappedProfile),
    );
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.profile.write')
  public async submit(@Req() req: Request, @Body() body: unknown) {
    const input = SubmitShopProfileInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // Shop descriptions: 40 characters or more in French and Arabic (owner, 2026-12-11).
    if (
      input.data.description.fr.trim().length < ONBOARDING_SHOP_DESCRIPTION_MIN ||
      input.data.description.ar.trim().length < ONBOARDING_SHOP_DESCRIPTION_MIN
    )
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'description', reason: 'TOO_SHORT' }],
      });
    const actor = seller(req);
    return ShopProfileSchema.parse(
      await this.profiles.submit(actor.sellerId, actor.userId, input.data).catch(mappedProfile),
    );
  }

  @Post('cancel')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.profile.write')
  public async cancel(@Req() req: Request) {
    if (!(await this.profiles.cancel(seller(req).sellerId)))
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { status: 'CANCELLED' };
  }
}

/** À valider › Profils: staff publish or refuse shops' profile changes. */
@Controller('api/v1/admin/profile-changes')
@RequirePermission('seller.approve', GLOBAL)
export class AdminProfileChangesController {
  public constructor(@Inject(SHOP_PROFILE) private readonly profiles: ShopProfileService) {}

  @Get()
  @RequirePermission('admin.sellers.view', GLOBAL)
  @RateLimited('authenticated', 'admin.profile_changes.list')
  public async list() {
    return AdminProfileChangeListSchema.parse({ items: await this.profiles.queue() });
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.profile_changes.decide')
  public async approve(@Req() req: Request, @Param('id') id: string) {
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    await this.profiles
      .approve(id, getRequestPrincipal(req).userId, req.correlationId)
      .catch(mappedProfile);
    return { status: 'APPROVED' };
  }

  @Post(':id/refuse')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.profile_changes.decide')
  public async refuse(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = RefuseProfileChangeInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.profiles
      .refuse(id, getRequestPrincipal(req).userId, input.data.reason, req.correlationId)
      .catch(mappedProfile);
    return { status: 'REFUSED' };
  }
}

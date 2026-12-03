import {
  AdminBillingSchema,
  AutoRenewInputSchema,
  CreditOrderInputSchema,
  SponsoredClickSchema,
  BillingSettingsSchema,
  DecidePromotionInputSchema,
  StopPromotionInputSchema,
  FeaturedShopsSchema,
  MarkPaidInputSchema,
  PromotionSchema,
  RequestPromotionInputSchema,
  SafeApplicationError,
  SellerBillingSchema,
  SetCategoryCommissionInputSchema,
  SetPlanInputSchema,
  SetSellerBillingInputSchema,
  SponsoredListSchema,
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
import { BILLING, BillingError, BillingService } from './billing.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function seller(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}
function staff(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'staff' || p.scope.type !== 'GLOBAL')
    throw new SafeApplicationError('FORBIDDEN');
  return p.userId;
}
function id(value: string) {
  if (!UuidSchema.safeParse(value).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return value;
}
async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof BillingError)) throw error;
    if (error.code === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (error.code === 'INVALID') throw new SafeApplicationError('VALIDATION_FAILED');
    throw new SafeApplicationError('VALIDATION_FAILED', {
      fields: [
        {
          path: 'promotion',
          reason: error.code === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK' : 'ALREADY_PROMOTED',
        },
      ],
    });
  }
}

/** The seller's plan, statements and promotions ("Abonnement et factures", "Mettre en avant"). */
@Controller('api/v1/seller/billing')
export class SellerBillingController {
  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Get()
  @RequirePermission('offer.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.read')
  async overview(@Req() req: Request) {
    const { sellerId } = seller(req);
    // The seller's own negotiated rate is for staff; the seller sees the rate that applies.
    const view = await mapped(() => this.billing.sellerOverview(sellerId));
    return SellerBillingSchema.parse({ ...view, sellerCommissionBps: undefined });
  }

  @Post('plan')
  @HttpCode(200)
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.plan')
  async plan(@Req() req: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(req);
    const input = SetPlanInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.setPlan(
        sellerId,
        input.data.plan,
        { type: 'seller_user', id: userId },
        req.correlationId,
      ),
    );
    return { plan: input.data.plan };
  }

  @Post('promotions')
  @HttpCode(200)
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.promotion')
  async promote(@Req() req: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(req);
    const input = RequestPromotionInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return PromotionSchema.parse(
      await mapped(() =>
        this.billing.requestPromotion(sellerId, input.data, userId, req.correlationId),
      ),
    );
  }

  @Post('promotions/:id/cancel')
  @HttpCode(200)
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.promotion')
  async cancel(@Req() req: Request, @Param('id') promotionId: string) {
    const { sellerId, userId } = seller(req);
    await mapped(() =>
      this.billing.cancelPromotion(sellerId, id(promotionId), userId, req.correlationId),
    );
    return { promotionId, status: 'CANCELLED' };
  }

  /** The same promotion (or pack) again, at today's prices. */
  @Post('promotions/:id/renew')
  @HttpCode(200)
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.promotion')
  async renew(@Req() req: Request, @Param('id') promotionId: string) {
    const { sellerId, userId } = seller(req);
    return PromotionSchema.parse(
      await mapped(() =>
        this.billing.renewPromotion(sellerId, id(promotionId), userId, req.correlationId),
      ),
    );
  }

  @Post('promotions/:id/auto-renew')
  @HttpCode(200)
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.promotion')
  async autoRenew(@Req() req: Request, @Param('id') promotionId: string, @Body() body: unknown) {
    const { sellerId } = seller(req);
    const input = AutoRenewInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() => this.billing.setAutoRenew(sellerId, id(promotionId), input.data.on));
    return { promotionId, autoRenew: input.data.on };
  }
}

/** Staff: revenue settings, statements (record payments), promotion requests, rates. */
@Controller('api/v1/admin/billing')
export class AdminBillingController {
  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Get()
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async overview(@Req() req: Request, @Query('month') month?: string) {
    staff(req);
    if (month !== undefined && !MONTH.test(month))
      throw new SafeApplicationError('VALIDATION_FAILED');
    return AdminBillingSchema.parse(await mapped(() => this.billing.adminOverview(month)));
  }

  @Post('settings')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async settings(@Req() req: Request, @Body() body: unknown) {
    const actor = staff(req);
    const input = BillingSettingsSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.billing.updateSettings(input.data, actor, req.correlationId);
    return BillingSettingsSchema.parse(await this.billing.settings());
  }

  @Post('statements/:id/paid')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async paid(@Req() req: Request, @Param('id') statementId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = MarkPaidInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.markPaid(id(statementId), input.data.method, actor, req.correlationId),
    );
    return { statementId, status: 'PAID' };
  }

  @Post('promotions/:id')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async decide(@Req() req: Request, @Param('id') promotionId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = DecidePromotionInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.decidePromotion(
        id(promotionId),
        input.data.approve,
        input.data.reason,
        actor,
        req.correlationId,
      ),
    );
    return { promotionId, status: input.data.approve ? 'ACTIVE' : 'REJECTED' };
  }

  /** Stop a running promotion early (only the days already run stay billed this month). */
  @Post('promotions/:id/stop')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async stop(@Req() req: Request, @Param('id') promotionId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = StopPromotionInputSchema.safeParse(body ?? {});
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.stopPromotion(id(promotionId), input.data.reason, actor, req.correlationId),
    );
    return { promotionId, status: 'ENDED' };
  }

  @Get('sellers/:id')
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async sellerView(@Req() req: Request, @Param('id') sellerId: string) {
    staff(req);
    return SellerBillingSchema.parse(await mapped(() => this.billing.sellerOverview(id(sellerId))));
  }

  @Post('sellers/:id')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async sellerSet(@Req() req: Request, @Param('id') sellerId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = SetSellerBillingInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const shop = id(sellerId);
    if (input.data.plan !== undefined) {
      const plan = input.data.plan;
      await mapped(() =>
        this.billing.setPlan(shop, plan, { type: 'staff', id: actor }, req.correlationId),
      );
    }
    if (input.data.commissionBps !== undefined) {
      const rate = input.data.commissionBps;
      await mapped(() => this.billing.setSellerCommission(shop, rate, actor, req.correlationId));
    }
    return SellerBillingSchema.parse(await mapped(() => this.billing.sellerOverview(shop)));
  }

  @Post('categories/:id')
  @HttpCode(200)
  @RequirePermission('account.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async category(@Req() req: Request, @Param('id') categoryId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = SetCategoryCommissionInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.setCategoryCommission(
        id(categoryId),
        input.data.commissionBps,
        actor,
        req.correlationId,
      ),
    );
    return { categoryId, commissionBps: input.data.commissionBps };
  }
}

/** Shop: sponsored products shown first (always labeled), featured shops, click counting. */
@Controller('api/v1/catalog')
export class PromotionsController {
  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Get('sponsored')
  @Public()
  async sponsored(
    @Query('placement') placement?: string,
    @Query('q') query?: string,
    @Query('category') category?: string,
  ) {
    if (placement !== 'SEARCH' && placement !== 'CATEGORY' && placement !== 'HOME')
      throw new SafeApplicationError('VALIDATION_FAILED');
    const q = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    const slug = typeof category === 'string' ? category.trim().slice(0, 100) : '';
    if (placement === 'SEARCH' && q.length < 2) return SponsoredListSchema.parse({ items: [] });
    if (placement === 'CATEGORY' && !slug) return SponsoredListSchema.parse({ items: [] });
    return SponsoredListSchema.parse(
      await this.billing.sponsored(
        placement,
        {
          ...(placement === 'SEARCH' ? { query: q } : {}),
          ...(placement === 'CATEGORY' ? { categorySlug: slug } : {}),
        },
        placement === 'HOME' ? 6 : 2,
      ),
    );
  }

  @Get('featured-shops')
  @Public()
  async featured() {
    return FeaturedShopsSchema.parse(await this.billing.featuredShops());
  }

  @Post('sponsored/:id/click')
  @HttpCode(200)
  @Public()
  async click(@Param('id') promotionId: string) {
    return SponsoredClickSchema.parse({ clickId: await this.billing.click(id(promotionId)) });
  }

  /** The buyer's new order with the sponsored clicks the shop kept (credited to sellers). */
  @Post('sponsored/orders/:orderId')
  @HttpCode(200)
  @RequirePermission('order.create')
  @RateLimited('authenticated', 'billing.sponsored.credit')
  async credit(@Req() req: Request, @Param('orderId') orderId: string, @Body() body: unknown) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'customer' || p.scope.type !== 'GLOBAL')
      throw new SafeApplicationError('FORBIDDEN');
    const input = CreditOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return {
      credited: await this.billing.creditOrder(p.userId, id(orderId), input.data.clickIds),
    };
  }
}

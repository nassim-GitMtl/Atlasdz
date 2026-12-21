import {
  AdminBillingSchema,
  PlacesSchema,
  RevenueReportSchema,
  SetPlaceLimitsInputSchema,
  AdjustCreditInputSchema,
  BillAlertSchema,
  SellerCreditSchema,
  AutoRenewInputSchema,
  CreditOrderInputSchema,
  SponsoredClickSchema,
  BillingSettingsSchema,
  PublicSellerPlansSchema,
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
  AdTopupInputSchema,
  AdTopupDecisionSchema,
  ProBannerInputSchema,
  DecideSubscriptionInputSchema,
  GiftPromotionInputSchema,
  SellerTermsInputSchema,
  SellerTermsSchema,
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
import { InMemoryRateLimiter } from '../rate-limit/in-memory-rate-limiter.js';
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
          reason:
            error.code === 'OUT_OF_STOCK'
              ? 'OUT_OF_STOCK'
              : error.code === 'FULL'
                ? 'PLACE_FULL'
                : error.code === 'NOT_ALLOWED'
                  ? 'PLACE_NOT_ALLOWED'
                  : 'ALREADY_PROMOTED',
        },
      ],
    });
  }
}

/** The seller's plan, statements and promotions ("Abonnement et factures", "Mettre en avant"). */
@Controller('api/v1/seller/billing')
export class SellerBillingController {
  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Post('banner')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.write')
  async banner(@Req() req: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(req);
    const input = ProBannerInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.setProBanner(sellerId, input.data.text, userId, req.correlationId),
    );
    return { done: true };
  }

  @Post('topups')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.write')
  async topup(@Req() req: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(req);
    const input = AdTopupInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() => this.billing.requestTopup(sellerId, input.data, userId, req.correlationId));
    return { done: true };
  }

  /** The oldest unpaid bill, for the banner at the top of Seller Center. */
  @Get('alert')
  @RequirePermission('shop.billing.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.read')
  async alert(@Req() req: Request) {
    const { sellerId } = seller(req);
    return BillAlertSchema.parse(await this.billing.billAlert(sellerId));
  }

  @Get()
  @RequirePermission('shop.billing.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.read')
  async overview(@Req() req: Request) {
    const { sellerId } = seller(req);
    // The seller's own negotiated rate is for staff; the seller sees the rate that applies.
    const view = await mapped(() => this.billing.sellerOverview(sellerId));
    return SellerBillingSchema.parse({ ...view, sellerCommissionBps: undefined });
  }

  @Post('plan')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'billing.seller.plan')
  async plan(@Req() req: Request, @Body() body: unknown) {
    const { sellerId, userId } = seller(req);
    const input = SetPlanInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // A request: staff approve going Pro or back to Free (billing restructure, 2026-12-10).
    await mapped(() =>
      this.billing.requestPlan(sellerId, input.data.plan, userId, req.correlationId),
    );
    return { plan: input.data.plan, status: 'REQUESTED' };
  }

  @Post('promotions')
  @HttpCode(200)
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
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
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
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
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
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
  @RequirePermission('shop.billing.manage', { minimumAssurance: 'MFA' })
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

  @Post('topups/:id/decision')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async topupDecision(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = AdTopupDecisionSchema.safeParse(body);
    if (!UuidSchema.safeParse(id).success || !input.success)
      throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() => this.billing.decideTopup(id, input.data.approved, actor, req.correlationId));
    return { done: true };
  }

  @Get()
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async overview(@Req() req: Request, @Query('month') month?: string) {
    staff(req);
    if (month !== undefined && !MONTH.test(month))
      throw new SafeApplicationError('VALIDATION_FAILED');
    return AdminBillingSchema.parse(await mapped(() => this.billing.adminOverview(month)));
  }

  @Post('settings')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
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
  @RequirePermission('billing.manage', GLOBAL)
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
  @RequirePermission('billing.manage', GLOBAL)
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
  @RequirePermission('billing.manage', GLOBAL)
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

  /** Revenue month by month by source, how places fill and perform, top advertisers. */
  @Get('report')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async report(@Query('months') months?: string) {
    return RevenueReportSchema.parse(await this.billing.report(months === '12' ? 12 : 6));
  }

  /** Place limits and the category banner calendar. */
  @Get('places')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async places() {
    return PlacesSchema.parse(await this.billing.places());
  }

  @Post('places')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async setPlaces(@Req() req: Request, @Body() body: unknown) {
    const actor = staff(req);
    const input = SetPlaceLimitsInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.billing.setPlaceLimits(input.data.limits, actor, req.correlationId);
    return PlacesSchema.parse(await this.billing.places());
  }

  /** A seller's ad credit and every movement of it. */
  @Get('sellers/:id/credit')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async credit(@Param('id') sellerId: string) {
    return SellerCreditSchema.parse(await this.billing.sellerCredit(id(sellerId)));
  }

  /** Add or remove ad credit by hand, with a reason the seller sees. */
  @Post('sellers/:id/credit')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async adjust(@Req() req: Request, @Param('id') sellerId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = AdjustCreditInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.adjustCredit(id(sellerId), input.data, actor, req.correlationId),
    );
    return SellerCreditSchema.parse(await this.billing.sellerCredit(id(sellerId)));
  }

  @Get('sellers/:id')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async sellerView(@Req() req: Request, @Param('id') sellerId: string) {
    staff(req);
    return SellerBillingSchema.parse(await mapped(() => this.billing.sellerOverview(id(sellerId))));
  }

  @Post('sellers/:id')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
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

  /** Pro requests and requests to go back to Free, oldest first. */
  @Get('subscriptions')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async subscriptions() {
    return { items: await this.billing.waitingSubscriptions() };
  }

  @Post('subscriptions/:id/decision')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async decideSubscription(
    @Req() req: Request,
    @Param('id') subscription: string,
    @Body() body: unknown,
  ) {
    const actor = staff(req);
    const input = DecideSubscriptionInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await mapped(() =>
      this.billing.decideSubscription(
        id(subscription),
        input.data.approve,
        input.data.reason,
        actor,
        req.correlationId,
      ),
    );
    return { status: input.data.approve ? 'APPROVED' : 'REFUSED' };
  }

  /** A shop's own promotion terms: places allowed, own prices, discount. */
  @Get('sellers/:id/terms')
  @RequirePermission('admin.billing.view', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.read')
  async terms(@Param('id') sellerId: string) {
    return SellerTermsSchema.parse(await mapped(() => this.billing.sellerTerms(id(sellerId))));
  }

  @Post('sellers/:id/terms')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async setTerms(@Req() req: Request, @Param('id') sellerId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = SellerTermsInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const shop = id(sellerId);
    await mapped(() => this.billing.setSellerTerms(shop, input.data, actor, req.correlationId));
    return SellerTermsSchema.parse(await this.billing.sellerTerms(shop));
  }

  /** Free promotion days offered to a shop (running at once). */
  @Post('sellers/:id/gift')
  @HttpCode(201)
  @RequirePermission('billing.manage', GLOBAL)
  @RateLimited('authenticated', 'billing.admin.write')
  async gift(@Req() req: Request, @Param('id') sellerId: string, @Body() body: unknown) {
    const actor = staff(req);
    const input = GiftPromotionInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(() =>
      this.billing.giftPromotion(id(sellerId), input.data, actor, req.correlationId),
    );
  }

  @Post('categories/:id')
  @HttpCode(200)
  @RequirePermission('billing.manage', GLOBAL)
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
  // Public clicks are capped per address (security check 2026-12-20).
  private readonly clicks = new InMemoryRateLimiter({ click: { limit: 300, windowSeconds: 60 } });

  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Get('seller-plans')
  @Public()
  async sellerPlans() {
    const { commissionBps, proCommissionBps, proPriceMinor, freeOfferLimit } =
      await this.billing.settings();
    return PublicSellerPlansSchema.parse({
      commissionBps,
      proCommissionBps,
      proPriceMinor,
      freeOfferLimit,
    });
  }

  @Get('sponsored')
  @Public()
  async sponsored(
    @Query('placement') placement?: string,
    @Query('q') query?: string,
    @Query('category') category?: string,
    @Query('except') except?: string,
  ) {
    const LIMIT = { SEARCH: 2, CATEGORY: 2, HOME: 6, PRODUCT: 3, CART: 4, BANNER: 1 } as const;
    if (!placement || !Object.hasOwn(LIMIT, placement))
      throw new SafeApplicationError('VALIDATION_FAILED');
    const kind = placement as keyof typeof LIMIT;
    const q = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    const slug = typeof category === 'string' ? category.trim().slice(0, 100) : '';
    const other = typeof except === 'string' ? except.trim().slice(0, 200) : '';
    const empty = SponsoredListSchema.parse({ items: [] });
    if (kind === 'SEARCH' && q.length < 2) return empty;
    if ((kind === 'CATEGORY' || kind === 'PRODUCT' || kind === 'BANNER') && !slug) return empty;
    return SponsoredListSchema.parse(
      await this.billing.sponsored(
        kind,
        {
          ...(kind === 'SEARCH' ? { query: q } : {}),
          ...(kind === 'CATEGORY' || kind === 'PRODUCT' || kind === 'BANNER'
            ? { categorySlug: slug }
            : {}),
          ...(kind === 'PRODUCT' && other ? { exceptProductSlug: other } : {}),
        },
        LIMIT[kind],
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
  async click(@Req() req: Request, @Param('id') promotionId: string) {
    const decision = this.clicks.hit('click', req.ip ?? 'unknown');
    if (!decision.allowed)
      throw new SafeApplicationError('RATE_LIMITED', {
        retryAfterSeconds: decision.resetAfterSeconds,
      });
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

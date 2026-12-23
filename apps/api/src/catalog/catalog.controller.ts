import { CatalogWriteError } from '@atlas/catalog';
import {
  CatalogCategoryListSchema,
  type CatalogCategoryList,
  CatalogProductListSchema,
  CatalogProductSchema,
  CatalogSellerSchema,
  CatalogSlugSchema,
  CreateOfferInputSchema,
  ListProductsInputSchema,
  ModerationSettingsSchema,
  AdminOfferTermsInputSchema,
  SafeApplicationError,
  SetAutoApproveInputSchema,
  RejectOfferInputSchema,
  SellerOfferSchema,
  UpdateOfferInputSchema,
  OfferVisibilityInputSchema,
  UuidSchema,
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

import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { CATALOG_REPOSITORY, type CatalogRepositoryPort } from './catalog-infrastructure.js';
import { SELLER_LEGAL_REQUIRED, withoutSellerLegal } from '../seller-legal.js';
import { IMPORT_SHOP } from './import-shop.js';

type CatalogRequest = AuthenticatedRequest & CorrelatedRequest;

const validSlug = (value: string): string => {
  const result = CatalogSlugSchema.safeParse(value);
  if (!result.success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return result.data;
};

export const translateWriteError = (error: unknown): never => {
  if (!(error instanceof CatalogWriteError)) throw error;
  switch (error.code) {
    case 'PRODUCT_STATE_CONFLICT':
      throw new SafeApplicationError('PRODUCT_STATE_CONFLICT');
    case 'SELLER_NOT_APPROVED':
      throw new SafeApplicationError('FORBIDDEN');
    case 'OFFER_NOT_FOUND':
    case 'PRODUCT_NOT_AVAILABLE':
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    case 'OFFER_NOT_PENDING':
    case 'OFFER_STATE_CONFLICT':
    case 'OFFER_ALREADY_EXISTS':
      throw new SafeApplicationError('OFFER_STATE_CONFLICT');
    case 'OFFER_INVALID':
      throw new SafeApplicationError('VALIDATION_FAILED');
    case 'PHOTO_REQUIRED':
      throw new SafeApplicationError('PRODUCT_PHOTO_REQUIRED');
    case 'PLAN_LIMIT':
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'plan', reason: 'PLAN_LIMIT' }],
      });
    case 'VARIANT_REQUIRED':
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'variantId', reason: 'VARIANT_REQUIRED' }],
      });
    case 'PRODUCT_TEXTS_REQUIRED':
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'texts', reason: 'PRODUCT_TEXTS_REQUIRED' }],
      });
    case 'PROMOTION_CUT_TOO_SMALL':
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'promotion.priceMinor', reason: 'PROMOTION_CUT_TOO_SMALL' }],
      });
    case 'VARIANTS_LOCKED':
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [{ path: 'variants', reason: 'VARIANTS_LOCKED' }],
      });
  }
};

@Controller('api/v1/catalog')
@Public()
export class CatalogController {
  public constructor(
    @Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort,
    @Inject(SELLER_LEGAL_REQUIRED) private readonly legalRequired: boolean,
    @Optional() @Inject(IMPORT_SHOP) private readonly importShop: string | null = null,
  ) {}

  /** Where « Demander une importation » goes (owner, 2026-12-21): null hides the button. */
  @Get('import-shop')
  public async importShopInfo() {
    if (!this.importShop) return { shop: null };
    const seller = await this.catalog.getSeller(this.importShop);
    return { shop: seller ? { slug: seller.slug, name: seller.name } : null };
  }

  @Get('products')
  public async list(@Query() query: Record<string, unknown>) {
    const number = (key: string) =>
      typeof query[key] === 'string' ? { [key]: Number(query[key]) } : {};
    const parsed = ListProductsInputSchema.safeParse({
      ...query,
      ...number('limit'),
      ...number('page'),
      ...number('minPrice'),
      ...number('maxPrice'),
      ...(typeof query['slugs'] === 'string'
        ? { slugs: query['slugs'].split(',').filter(Boolean) }
        : {}),
      ...(query['available'] === undefined ? {} : { available: query['available'] === 'true' }),
      ...(query['flash'] === undefined ? {} : { flash: query['flash'] === 'true' }),
      // Shop filters (owner, 2026-12-20).
      ...number('maxHandlingDays'),
      ...number('minRating'),
      ...(typeof query['brands'] === 'string'
        ? { brands: query['brands'].split(',').filter(Boolean) }
        : {}),
      ...Object.fromEntries(
        (['freeShipping', 'stopDesk', 'promo', 'readyOnly', 'importOnly', 'verified'] as const)
          .filter((key) => query[key] !== undefined)
          .map((key) => [key, query[key] === 'true']),
      ),
    });
    if (!parsed.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const list = CatalogProductListSchema.parse(await this.catalog.listProducts(parsed.data));
    return this.legalRequired ? list : withoutSellerLegal(list);
  }

  /**
   * The category menu barely changes and every page and app asks for it: kept a minute, so the
   * database answers it once a minute instead of each time (owner, 2026-12-23). Searches are not
   * kept; a failure is not kept either.
   */
  private menu: { readonly until: number; readonly list: Promise<CatalogCategoryList> } | undefined;

  @Get('categories')
  public async categories(@Query('query') query?: string) {
    const parsed = ListProductsInputSchema.safeParse({ query });
    if (!parsed.success) throw new SafeApplicationError('VALIDATION_FAILED');
    if (parsed.data.query)
      return CatalogCategoryListSchema.parse(await this.catalog.listCategories(parsed.data.query));
    const now = Date.now();
    if (!this.menu || now >= this.menu.until) {
      const list = this.catalog
        .listCategories(undefined)
        .then((value) => CatalogCategoryListSchema.parse(value));
      this.menu = { until: now + 60_000, list };
      list.catch(() => {
        if (this.menu?.list === list) this.menu = undefined;
      });
    }
    return this.menu.list;
  }

  @Get('products/:slug')
  public async product(@Param('slug') slug: string) {
    const product = await this.catalog.getProduct(validSlug(slug));
    if (product === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const parsed = CatalogProductSchema.parse(product);
    return this.legalRequired ? parsed : withoutSellerLegal(parsed);
  }

  @Get('sellers/:slug')
  public async seller(@Param('slug') slug: string) {
    const seller = await this.catalog.getSeller(validSlug(slug));
    if (seller === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const parsed = CatalogSellerSchema.parse(seller);
    return this.legalRequired ? parsed : withoutSellerLegal(parsed);
  }
}

@Controller('api/v1/seller/offers')
export class SellerOffersController {
  public constructor(@Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort) {}

  @Get(':offerId')
  @RequirePermission('offer.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.read')
  public async get(@Req() request: CatalogRequest, @Param('offerId') offerId: string) {
    const p = getRequestPrincipal(request);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const offer = await this.catalog.getSellerOffer(p.scope.id, offerId);
    if (!offer) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return SellerOfferSchema.parse(offer);
  }

  /** « Masquer », « Remettre en vente » or « Supprimer » one of the shop's offers. */
  @Post(':offerId/visibility')
  @HttpCode(200)
  @RequirePermission('offer.update', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.visibility')
  public async visibility(
    @Req() request: CatalogRequest,
    @Param('offerId') offerId: string,
    @Body() body: unknown,
  ) {
    const p = getRequestPrincipal(request);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const data = OfferVisibilityInputSchema.safeParse(body);
    if (!data.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.setOfferVisibility(p.scope.id, offerId, data.data, {
          actorUserId: p.userId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }

  @Post(':offerId')
  @RequirePermission('offer.update', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.update')
  public async update(
    @Req() request: CatalogRequest,
    @Param('offerId') offerId: string,
    @Body() body: unknown,
  ) {
    const p = getRequestPrincipal(request);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const data = UpdateOfferInputSchema.safeParse(body);
    if (!data.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.updateOffer(p.scope.id, offerId, data.data, {
          actorUserId: p.userId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }

  @Get()
  @RequirePermission('offer.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.list')
  public async list(@Req() request: CatalogRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    return {
      items: SellerOfferSchema.array().parse(
        await this.catalog.listSellerOffers(principal.scope.id),
      ),
    };
  }

  @Post()
  @RequirePermission('offer.create', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.create')
  public async create(@Req() request: CatalogRequest, @Body() body: unknown) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const input = CreateOfferInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // A shop adds offers to its own products (proposed by it, or already sold by it), or to a
    // published product it chose in « Vous vendez déjà ce produit ? » (owner, 2026-12-11).
    const allowed = input.data.fromCatalog
      ? await this.catalog.isPublicProduct(input.data.productId)
      : await this.catalog.sellsOrProposed(principal.scope.id, input.data.productId);
    if (!allowed) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.createOffer(principal.scope.id, input.data, {
          actorUserId: principal.userId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }
}

@Controller('api/v1/admin/offers')
export class AdminOffersController {
  public constructor(@Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort) {}

  @Get()
  @RequirePermission('admin.offers.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.review')
  public async list(@Req() request: CatalogRequest, @Query() query: Record<string, unknown>) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (
      Object.keys(query).some((key) => key !== 'status') ||
      (query['status'] !== undefined && query['status'] !== 'PENDING_REVIEW')
    ) {
      throw new SafeApplicationError('VALIDATION_FAILED');
    }
    return { items: SellerOfferSchema.array().parse(await this.catalog.listPendingOffers()) };
  }

  @Post(':offerId/approve')
  @RequirePermission('offer.approve', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.approve')
  public async approve(@Req() request: CatalogRequest, @Param('offerId') offerId: string) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.approveOffer(principal.userId, offerId, request.correlationId),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }

  /** Staff correct an offer's price and stock from the vendor page (other terms unchanged). */
  @Post(':offerId/terms')
  @RequirePermission('billing.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.admin_terms')
  public async terms(
    @Req() request: CatalogRequest,
    @Param('offerId') offerId: string,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = AdminOfferTermsInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const offer = await this.catalog.findOffer(offerId);
    if (offer === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.updateOffer(
          offer.sellerId,
          offerId,
          {
            priceMinor: input.data.priceMinor,
            availableQuantity: input.data.availableQuantity,
            handlingDays: offer.handlingDays,
            preorder: offer.preorder ?? null,
            expectedVersion: input.data.expectedVersion,
          },
          { actorUserId: principal.userId, correlationId: request.correlationId, staff: true },
        ),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }

  @Post(':offerId/reject')
  @RequirePermission('offer.approve', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.offers.reject')
  public async reject(
    @Req() request: CatalogRequest,
    @Param('offerId') offerId: string,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(offerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = RejectOfferInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      return SellerOfferSchema.parse(
        await this.catalog.rejectOffer(
          principal.userId,
          offerId,
          input.data.reason,
          request.correlationId,
        ),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }
}

/**
 * Automatic approval of offers and product proposals, for every seller or one at a time. Turning
 * it on also approves what is waiting (up to 100 offers and 100 proposals per call; a proposal
 * without its photo stays for staff), recorded under the staff member who switched it on.
 */
@Controller('api/v1/admin/moderation-settings')
export class ModerationSettingsController {
  public constructor(@Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort) {}

  @Get()
  @RequirePermission('admin.offers.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.moderation_settings.read')
  public async read(@Req() request: CatalogRequest) {
    this.staff(request);
    return ModerationSettingsSchema.parse(await this.catalog.getModerationSettings());
  }

  @Post()
  @RequirePermission('offer.approve', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.moderation_settings.write')
  public async setAll(@Req() request: CatalogRequest, @Body() body: unknown) {
    return this.set(request, null, body);
  }

  @Post('sellers/:sellerId')
  @RequirePermission('offer.approve', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.moderation_settings.write')
  public async setSeller(
    @Req() request: CatalogRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    if (!UuidSchema.safeParse(sellerId).success)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return this.set(request, sellerId, body);
  }

  private staff(request: CatalogRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL')
      throw new SafeApplicationError('FORBIDDEN');
    return principal;
  }

  private async set(request: CatalogRequest, sellerId: string | null, body: unknown) {
    const principal = this.staff(request);
    const input = SetAutoApproveInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      await this.catalog.setAutoApprove(
        principal.userId,
        sellerId,
        input.data.autoApprove,
        request.correlationId,
      );
    } catch (error) {
      if (error instanceof CatalogWriteError && error.code === 'SELLER_NOT_APPROVED')
        throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      return translateWriteError(error);
    }
    const approved = { offers: 0, products: 0 };
    if (input.data.autoApprove) {
      const context = { actorUserId: principal.userId, correlationId: request.correlationId };
      for (const offer of await this.catalog.listPendingOffers()) {
        if (sellerId !== null && offer.sellerId !== sellerId) continue;
        try {
          await this.catalog.approveOffer(principal.userId, offer.id, request.correlationId);
          approved.offers += 1;
        } catch (error) {
          if (!(error instanceof CatalogWriteError)) throw error;
        }
      }
      for (const proposal of await this.catalog.listPendingProducts()) {
        if (sellerId !== null && proposal.sellerId !== sellerId) continue;
        // Texts still to write by the team (« Aidez-moi », a language left out): staff review it.
        if (proposal.helpRequested || proposal.missingLanguage) continue;
        try {
          await this.catalog.reviewProduct(
            proposal.id,
            { decision: 'APPROVED', expectedVersion: proposal.rowVersion },
            context,
          );
          approved.products += 1;
        } catch (error) {
          // No photo yet, or changed meanwhile: it stays for staff.
          if (!(error instanceof CatalogWriteError)) throw error;
        }
      }
    }
    return ModerationSettingsSchema.parse({
      ...(await this.catalog.getModerationSettings()),
      approved,
    });
  }
}

import {
  AdminEditProductInputSchema,
  CatalogCategorySchema,
  CatalogEntrySchema,
  ProductSubmissionSchema,
  SubmitProductInputSchema,
  productProposalIssue,
  ReviewProductInputSchema,
  SafeApplicationError,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
  PRINCIPAL_PERMISSION_AUTHORIZER,
  type PrincipalPermissionAuthorizer,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { CATALOG_REPOSITORY, type CatalogRepositoryPort } from './catalog-infrastructure.js';
import { translateWriteError } from './catalog.controller.js';

type ProductRequest = AuthenticatedRequest & CorrelatedRequest;
function seller(request: ProductRequest) {
  const p = getRequestPrincipal(request);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { id: p.scope.id, userId: p.userId };
}
function staff(request: ProductRequest) {
  const p = getRequestPrincipal(request);
  if (p.actorType !== 'staff' || p.scope.type !== 'GLOBAL')
    throw new SafeApplicationError('FORBIDDEN');
  return p.userId;
}

@Controller('api/v1/seller/products')
export class SellerProductsController {
  constructor(
    @Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort,
    @Inject(PRINCIPAL_PERMISSION_AUTHORIZER)
    private readonly authorizer: PrincipalPermissionAuthorizer,
  ) {}
  @Get('categories')
  @RequirePermission('shop.products.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.categories')
  async categories(@Req() request: ProductRequest) {
    const { id } = seller(request);
    return {
      items: CatalogCategorySchema.array().parse(await this.catalog.listProductCategories(id)),
    };
  }
  @Get('catalog')
  @RequirePermission('offer.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.select')
  async catalogProducts(@Req() request: ProductRequest) {
    // Only the shop's own products: those it proposed or already sells.
    const { id } = seller(request);
    return {
      items: CatalogEntrySchema.array().parse(await this.catalog.listSellerProducts(id)),
    };
  }
  @Get()
  @RequirePermission('shop.products.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.list')
  async list(@Req() request: ProductRequest) {
    return {
      items: ProductSubmissionSchema.array().parse(
        await this.catalog.listProductSubmissions(seller(request).id),
      ),
    };
  }
  @Get(':id')
  @RequirePermission('shop.products.view', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.read')
  async get(@Req() request: ProductRequest, @Param('id') id: string) {
    const owner = seller(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const submission = await this.catalog.getProductSubmission(owner.id, id);
    if (!submission) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return ProductSubmissionSchema.parse(submission);
  }
  @Post()
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.submit')
  async submit(@Req() request: ProductRequest, @Body() body: unknown) {
    const p = seller(request);
    const input = SubmitProductInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // A name, and a 40-character description or « Aidez-moi » (owner, 2026-12-11).
    const issue = productProposalIssue(input.data);
    if (issue)
      throw new SafeApplicationError('VALIDATION_FAILED', {
        fields: [
          issue === 'TITLE_REQUIRED'
            ? { path: 'title', reason: issue }
            : { path: 'description', reason: issue },
        ],
      });
    if (input.data.initialOffer) {
      const principal = getRequestPrincipal(request);
      if (
        !this.authorizer.authorize(principal, {
          permission: 'offer.create',
          scope: principal.scope,
          minimumAssurance: 'MFA',
        }).allowed
      )
        throw new SafeApplicationError('FORBIDDEN');
    }
    try {
      return ProductSubmissionSchema.parse(
        await this.catalog.submitProduct(p.id, input.data, {
          actorUserId: p.userId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }

  /** « Supprimer »: withdraws a proposal under review, or takes an approved product out of the shop. */
  @Post(':id/remove')
  @HttpCode(204)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.remove')
  async remove(@Req() request: ProductRequest, @Param('id') id: string) {
    const p = seller(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    try {
      await this.catalog.removeProduct(p.id, id, {
        actorUserId: p.userId,
        correlationId: request.correlationId,
      });
    } catch (error) {
      translateWriteError(error);
    }
  }

  /**
   * Called once the proposal's photos are attached: approves it at once when staff switched on
   * automatic approval (for everyone or this seller); otherwise it stays pending.
   */
  @Post(':id/auto-approve')
  @HttpCode(200)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.auto_approve')
  async autoApprove(@Req() request: ProductRequest, @Param('id') id: string) {
    const p = seller(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    try {
      return ProductSubmissionSchema.parse(
        await this.catalog.autoApproveSubmission(p.id, id, {
          actorUserId: p.userId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }
}

@Controller('api/v1/admin/products')
export class AdminProductsController {
  constructor(@Inject(CATALOG_REPOSITORY) private readonly catalog: CatalogRepositoryPort) {}
  @Get('catalog')
  @RequirePermission('admin.products.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.offer_review')
  async catalogProducts(@Req() request: ProductRequest) {
    staff(request);
    return { items: CatalogEntrySchema.array().parse(await this.catalog.listOfferProducts()) };
  }
  @Get()
  @RequirePermission('admin.products.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.review_list')
  async list(
    @Req() request: ProductRequest,
    @Query('status') status?: string,
    @Query('page') pageText?: string,
  ) {
    staff(request);
    if (
      (status !== undefined &&
        !['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'all'].includes(status)) ||
      (pageText !== undefined && !/^[1-9]\d{0,4}$/.test(pageText))
    )
      throw new SafeApplicationError('VALIDATION_FAILED');
    const page = Number(pageText ?? '1');
    if (page > 10000) throw new SafeApplicationError('VALIDATION_FAILED');
    const filter =
      status === 'all'
        ? undefined
        : ((status ?? 'PENDING_REVIEW') as 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED');
    return {
      items: ProductSubmissionSchema.array().parse(
        await this.catalog.listReviewHistory(filter, page),
      ),
    };
  }
  @Get(':id')
  @RequirePermission('admin.products.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.review_detail')
  async detail(@Req() request: ProductRequest, @Param('id') id: string) {
    staff(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const submission = await this.catalog.getReviewSubmission(id);
    if (!submission) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return ProductSubmissionSchema.parse(submission);
  }
  /** Staff edit a published product: names, descriptions, category, characteristics. */
  @Post(':id/content')
  @HttpCode(200)
  @RequirePermission('catalog.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.products.edit')
  async edit(@Req() request: ProductRequest, @Param('id') id: string, @Body() body: unknown) {
    const actorUserId = staff(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = AdminEditProductInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      return await this.catalog.staffEditProduct(id, input.data, {
        actorUserId,
        correlationId: request.correlationId,
        staff: true,
      });
    } catch (error) {
      return translateWriteError(error);
    }
  }
  @Post(':id/review')
  @RequirePermission('product.review', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.review')
  async review(@Req() request: ProductRequest, @Param('id') id: string, @Body() body: unknown) {
    const actorUserId = staff(request);
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const input = ReviewProductInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    try {
      return ProductSubmissionSchema.parse(
        await this.catalog.reviewProduct(id, input.data, {
          actorUserId,
          correlationId: request.correlationId,
        }),
      );
    } catch (error) {
      return translateWriteError(error);
    }
  }
}

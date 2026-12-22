import { PROPOSAL_PHOTO_MAX_PIXELS, SafeApplicationError, UuidSchema } from '@atlas/contracts';
import { Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';

import {
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import {
  contentTypeFor,
  detectImage,
  MAX_IMAGE_BYTES,
  MEDIA_FILE_PATTERN,
  MEDIA_SERVICE,
  normalizeImage,
  normalizeLogo,
  WEBP,
  type ProductMediaService,
  SHARE_FILE_PATTERN,
  onRequestSuffix,
  shareJpeg,
} from './media.js';
import { SHOP_PROFILE, type ShopProfileService } from '../shop-profile/shop-profile.js';
import { mappedProfile } from '../shop-profile/shop-profile.controller.js';

/** The seller behind a photo request, after checking the product id. */
function sellerFor(request: AuthenticatedRequest, productId: string) {
  const principal = getRequestPrincipal(request);
  if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
    throw new SafeApplicationError('FORBIDDEN');
  }
  if (!UuidSchema.safeParse(productId).success) {
    throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  }
  return { sellerId: principal.scope.id, userId: principal.userId };
}

/** Validates a raw image body and re-encodes it (the declared type is never trusted). */
async function uploadedImage(body: unknown, maxPixels?: number) {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
  }
  if (body.length > MAX_IMAGE_BYTES) throw new SafeApplicationError('PAYLOAD_TOO_LARGE');
  if (detectImage(body) === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
  const normalized = await normalizeImage(body, maxPixels);
  if (normalized === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
  return normalized;
}

@Controller('api/v1/seller/products/:productId/image')
export class SellerProductImageController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  /** Raw image body (image/jpeg, image/png or image/webp), at most 5 MiB. */
  @Post()
  @HttpCode(201)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.photo')
  public async upload(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(productId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const normalized = await uploadedImage(request.body);
    const result = await this.media.attach({
      productId,
      sellerId: principal.scope.id,
      userId: principal.userId,
      bytes: normalized.large,
      smallBytes: normalized.small,
      image: WEBP,
      correlationId: request.correlationId,
    });
    if (result.outcome === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (result.outcome === 'SELLER_NOT_APPROVED') throw new SafeApplicationError('FORBIDDEN');
    return { productId, imageUrl: result.imageUrl };
  }
}

@Controller('api/v1/seller/products/:productId/image/remove')
export class SellerProductImageRemoveController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  @Post()
  @HttpCode(200)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.photo')
  public async remove(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(productId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const removed = await this.media.removeOwnPhoto(
      productId,
      principal.scope.id,
      principal.userId,
      request.correlationId,
    );
    if (!removed) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { productId, imageUrl: '/assets/product-placeholder.svg' };
  }
}

/** Extra product photos (after the cover): add, remove, or make one the cover. */
/** Photos on the seller's own proposal awaiting review: staff see them, approval keeps them. */
@Controller('api/v1/seller/product-submissions/:submissionId/photos')
export class SellerSubmissionPhotosController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  /** Raw image body (image/jpeg, image/png or image/webp), at most 5 MiB; stored under 2 MP. */
  @Post()
  @HttpCode(201)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.submissions.photo')
  public async add(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('submissionId') submissionId: string,
  ) {
    const { sellerId, userId } = sellerFor(request, submissionId);
    const normalized = await uploadedImage(request.body, PROPOSAL_PHOTO_MAX_PIXELS);
    const result = await this.media.attachToSubmission({
      submissionId,
      sellerId,
      userId,
      bytes: normalized.large,
      smallBytes: normalized.small,
      image: WEBP,
      correlationId: request.correlationId,
    });
    if (result.outcome === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (result.outcome === 'LIMIT_REACHED')
      throw new SafeApplicationError('PROPOSAL_PHOTO_LIMIT_REACHED');
    return { submissionId, photo: { id: result.id, url: result.url } };
  }

  @Post(':mediaId/remove')
  @HttpCode(200)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.submissions.photo')
  public async remove(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('submissionId') submissionId: string,
    @Param('mediaId') mediaId: string,
  ) {
    const { sellerId, userId } = sellerFor(request, submissionId);
    if (!UuidSchema.safeParse(mediaId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const removed = await this.media.removeSubmissionPhoto({
      submissionId,
      mediaId,
      sellerId,
      userId,
      correlationId: request.correlationId,
    });
    if (removed === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { submissionId, mediaId };
  }
}

@Controller('api/v1/seller/products/:productId/gallery')
export class SellerProductGalleryController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  /** Raw image body (image/jpeg, image/png or image/webp), at most 5 MiB. */
  @Post()
  @HttpCode(201)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.photo')
  public async add(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
  ) {
    const { sellerId, userId } = sellerFor(request, productId);
    const normalized = await uploadedImage(request.body);
    const result = await this.media.attach({
      productId,
      sellerId,
      userId,
      bytes: normalized.large,
      smallBytes: normalized.small,
      image: WEBP,
      correlationId: request.correlationId,
      gallery: true,
    });
    if (result.outcome === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (result.outcome === 'SELLER_NOT_APPROVED') throw new SafeApplicationError('FORBIDDEN');
    if (result.outcome === 'LIMIT_REACHED') throw new SafeApplicationError('PHOTO_LIMIT_REACHED');
    return { productId, photo: { id: result.mediaId, url: result.imageUrl } };
  }

  @Post(':mediaId/remove')
  @HttpCode(200)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.photo')
  public async remove(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
  ) {
    const { sellerId, userId } = sellerFor(request, productId);
    if (!UuidSchema.safeParse(mediaId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const removed = await this.media.removeGalleryPhoto({
      productId,
      mediaId,
      sellerId,
      userId,
      correlationId: request.correlationId,
    });
    if (removed === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { productId, mediaId };
  }

  @Post(':mediaId/cover')
  @HttpCode(200)
  @RequirePermission('product.submit', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'catalog.products.photo')
  public async cover(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
  ) {
    const { sellerId, userId } = sellerFor(request, productId);
    if (!UuidSchema.safeParse(mediaId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const imageUrl = await this.media.makeCover({
      productId,
      mediaId,
      sellerId,
      userId,
      correlationId: request.correlationId,
    });
    if (imageUrl === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { productId, imageUrl };
  }
}

/** Staff add a photo to any product, or choose its cover (owner, 2026-12-11). */
@Controller('api/v1/admin/products/:productId')
export class AdminProductPhotosController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  /** Raw image body: replaces the cover. */
  @Post('image')
  @HttpCode(201)
  @RequirePermission('catalog.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.products.photo_add')
  public async cover(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
  ) {
    return this.add(request, productId, 'image');
  }

  /** Raw image body: adds an extra photo. */
  @Post('gallery')
  @HttpCode(201)
  @RequirePermission('catalog.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.products.photo_add')
  public async gallery(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
  ) {
    return this.add(request, productId, 'gallery');
  }

  private async add(
    request: AuthenticatedRequest & CorrelatedRequest,
    productId: string,
    target: 'image' | 'gallery',
  ) {
    const { sellerId, userId } = await this.staffFor(request, productId);
    const normalized = await uploadedImage(request.body);
    const result = await this.media.attach({
      productId,
      sellerId,
      userId,
      bytes: normalized.large,
      smallBytes: normalized.small,
      image: WEBP,
      correlationId: request.correlationId,
      gallery: target === 'gallery',
      actorType: 'staff',
    });
    if (result.outcome === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (result.outcome === 'SELLER_NOT_APPROVED') throw new SafeApplicationError('FORBIDDEN');
    if (result.outcome === 'LIMIT_REACHED') throw new SafeApplicationError('PHOTO_LIMIT_REACHED');
    return { productId, photo: { id: result.mediaId ?? null, url: result.imageUrl } };
  }

  @Post('gallery/:mediaId/cover')
  @HttpCode(200)
  @RequirePermission('catalog.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.products.photo_add')
  public async makeCover(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
  ) {
    const { sellerId, userId } = await this.staffFor(request, productId);
    if (!UuidSchema.safeParse(mediaId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const imageUrl = await this.media.makeCover({
      productId,
      mediaId,
      sellerId,
      userId,
      correlationId: request.correlationId,
      actorType: 'staff',
    });
    if (imageUrl === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { productId, imageUrl };
  }

  private async staffFor(request: AuthenticatedRequest, productId: string) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff' || principal.scope.type !== 'GLOBAL') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    if (!UuidSchema.safeParse(productId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const sellerId = await this.media.productOwner(productId);
    if (sellerId === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { sellerId, userId: principal.userId };
  }
}

/** The approved seller's square store logo (raw image body, at most 5 MiB). */
@Controller('api/v1/seller/logo')
export class SellerLogoController {
  public constructor(
    @Inject(MEDIA_SERVICE) private readonly media: ProductMediaService,
    // A logo change waits for staff approval with the rest of the shop profile.
    @Inject(SHOP_PROFILE) private readonly profiles: ShopProfileService,
  ) {}

  private seller(request: AuthenticatedRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    return { sellerId: principal.scope.id, userId: principal.userId };
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.logo')
  public async upload(@Req() request: AuthenticatedRequest & CorrelatedRequest) {
    const { sellerId, userId } = this.seller(request);
    const body: unknown = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    }
    if (body.length > MAX_IMAGE_BYTES) throw new SafeApplicationError('PAYLOAD_TOO_LARGE');
    if (detectImage(body) === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    const logo = await normalizeLogo(body);
    if (logo === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    // Not public until staff approve: the shop page keeps the current logo meanwhile.
    const logoUrl = await this.profiles.proposeLogo(sellerId, userId, logo).catch(mappedProfile);
    return { logoUrl, pending: true };
  }

  @Post('remove')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'sellers.logo')
  public async remove(@Req() request: AuthenticatedRequest & CorrelatedRequest) {
    const { sellerId, userId } = this.seller(request);
    await this.profiles.proposeLogoRemoval(sellerId, userId).catch(mappedProfile);
    return { logoUrl: null, pending: true };
  }
}

@Controller('media')
@Public()
export class MediaController {
  public constructor(@Inject(MEDIA_SERVICE) private readonly media: ProductMediaService) {}

  @Get(':file')
  public async serve(@Param('file') file: string, @Res() response: Response): Promise<void> {
    const share = SHARE_FILE_PATTERN.exec(file);
    if (share) return this.serveShare(share[1] ?? '', response);
    if (!MEDIA_FILE_PATTERN.test(file)) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    // Photos uploaded before small variants existed are served at full size instead.
    const variantOf = /^(.+)-640(\.\w+)$/.exec(file);
    const bytes = onRequestSuffix(file)
      ? await this.media.sizedPhoto(file)
      : ((await this.media.read(file)) ??
        (variantOf ? await this.media.read(`${variantOf[1]}${variantOf[2]}`) : null));
    if (bytes === null) {
      response.setHeader('Cache-Control', 'no-store');
      response.status(404).json({ code: 'RESOURCE_NOT_FOUND' });
      return;
    }
    response.setHeader('Content-Type', contentTypeFor(file));
    // File names are random and never reused, so browsers keep them forever. The CDN keeps them
    // a day (s-maxage; without it Vercel caches no function answer), so a removed photo leaves.
    response.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=86400, immutable');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.status(200).end(bytes);
  }

  /** The JPEG copy of a stored photo or logo for link previews, made on request. */
  private async serveShare(id: string, response: Response): Promise<void> {
    let source: Buffer | null = null;
    for (const ext of ['webp', 'png', 'jpg']) {
      source = await this.media.read(`${id}.${ext}`);
      if (source !== null) break;
    }
    const jpeg = source === null ? null : await shareJpeg(source);
    if (jpeg === null) {
      response.setHeader('Cache-Control', 'no-store');
      response.status(404).json({ code: 'RESOURCE_NOT_FOUND' });
      return;
    }
    response.setHeader('Content-Type', 'image/jpeg');
    // Derived from a file that never changes; a day lets a removed photo disappear from caches.
    response.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.status(200).end(jpeg);
  }
}

import {
  AdminContentReportListSchema,
  BlockInputSchema,
  DecideContentInputSchema,
  HiddenContentSchema,
  ReportContentInputSchema,
  SafeApplicationError,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { MODERATION, ModerationError, ModerationService } from './moderation.js';

type Request = AuthenticatedRequest & CorrelatedRequest;

function customer(req: Request): string {
  const principal = getRequestPrincipal(req);
  if (principal.actorType !== 'customer' || principal.scope.type !== 'GLOBAL')
    throw new SafeApplicationError('FORBIDDEN');
  return principal.userId;
}

function mapped(error: unknown): never {
  if (error instanceof ModerationError)
    throw new SafeApplicationError(
      error.code === 'NOT_FOUND' ? 'RESOURCE_NOT_FOUND' : 'VALIDATION_FAILED',
    );
  throw error;
}

/** Customers report reviews, questions, sellers' answers and shops (App Store 1.2). */
@Controller('api/v1/catalog/content-reports')
export class ContentReportsController {
  public constructor(@Inject(MODERATION) private readonly moderation: ModerationService) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('review.write')
  @RateLimited('authenticated', 'catalog.content_reports.create')
  public async report(@Req() req: Request, @Body() body: unknown) {
    const input = ReportContentInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.moderation.report(customer(req), input.data).catch(mapped);
    return { status: 'REPORTED' };
  }
}

/** What a customer chose not to see: blocked shops and hidden authors. */
@Controller('api/v1/account')
export class AccountBlocksController {
  public constructor(@Inject(MODERATION) private readonly moderation: ModerationService) {}

  @Get('hidden')
  @RequirePermission('review.write')
  @RateLimited('authenticated', 'account.hidden.read')
  public async hidden(@Req() req: Request) {
    return HiddenContentSchema.parse(await this.moderation.hidden(customer(req)));
  }

  @Post('blocks')
  @HttpCode(201)
  @RequirePermission('review.write')
  @RateLimited('authenticated', 'account.blocks.write')
  public async block(@Req() req: Request, @Body() body: unknown) {
    const input = BlockInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.moderation.block(customer(req), input.data).catch(mapped);
    return { status: 'BLOCKED' };
  }

  @Post('blocks/:id/remove')
  @HttpCode(200)
  @RequirePermission('review.write')
  @RateLimited('authenticated', 'account.blocks.write')
  public async unblock(@Req() req: Request, @Param('id') id: string) {
    if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (!(await this.moderation.unblock(customer(req), id)))
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { status: 'UNBLOCKED' };
  }
}

/** Staff keep or remove reported content within 24 hours. */
@Controller('api/v1/admin/content-reports')
@RequirePermission('review.moderate', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
export class AdminContentReportsController {
  public constructor(@Inject(MODERATION) private readonly moderation: ModerationService) {}

  @Get()
  @RequirePermission('admin.moderation.view', {
    scope: { type: 'GLOBAL' },
    minimumAssurance: 'MFA',
  })
  @RateLimited('authenticated', 'admin.content_reports.list')
  public async list(@Query('status') status?: string) {
    const which = status === 'KEPT' || status === 'REMOVED' ? status : 'OPEN';
    return AdminContentReportListSchema.parse({ items: await this.moderation.queue(which) });
  }

  @Post('decide')
  @HttpCode(200)
  @RateLimited('authenticated', 'admin.content_reports.decide')
  public async decide(@Req() req: Request, @Body() body: unknown) {
    const principal = getRequestPrincipal(req);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    const input = DecideContentInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const closed = await this.moderation
      .decide(principal.userId, input.data, req.correlationId)
      .catch(mapped);
    return { status: input.data.decision === 'REMOVE' ? 'REMOVED' : 'KEPT', closed };
  }
}

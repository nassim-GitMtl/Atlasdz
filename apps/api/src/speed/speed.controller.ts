import { SafeApplicationError, SpeedReportSchema, VitalsInputSchema } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public, RequirePermission } from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { InMemoryRateLimiter } from '../rate-limit/in-memory-rate-limiter.js';
import { SPEED, SpeedService } from './speed.js';

const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

/** Real-user speed: pages report their timings; staff read the 75th percentiles. */
@Controller('api/v1')
export class SpeedController {
  // Public writes are capped per address (security check 2026-12-20). Generous: the shop and
  // Seller Center servers send for all their visitors from one address.
  private readonly limiter = new InMemoryRateLimiter({ vitals: { limit: 600, windowSeconds: 60 } });

  constructor(@Inject(SPEED) private readonly speed: SpeedService) {}

  /** Sent by the shop and Seller Center servers on behalf of a page being left. */
  @Post('vitals')
  @HttpCode(204)
  @Public()
  async vitals(@Req() request: Request, @Body() body: unknown): Promise<void> {
    const decision = this.limiter.hit('vitals', request.ip ?? 'unknown');
    if (!decision.allowed)
      throw new SafeApplicationError('RATE_LIMITED', {
        retryAfterSeconds: decision.resetAfterSeconds,
      });
    const input = VitalsInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await this.speed.record(input.data);
  }

  @Get('admin/speed')
  @RequirePermission('marketplace.dashboard', GLOBAL)
  @RateLimited('authenticated', 'speed.admin.read')
  async report(@Query('days') days?: string) {
    const span = days === '1' ? 1 : days === '28' ? 28 : 7;
    return SpeedReportSchema.parse(await this.speed.report(span));
  }
}

import { SafeApplicationError, SpeedReportSchema, VitalsInputSchema } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import { Public, RequirePermission } from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SPEED, SpeedService } from './speed.js';

const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

/** Real-user speed: pages report their timings; staff read the 75th percentiles. */
@Controller('api/v1')
export class SpeedController {
  constructor(@Inject(SPEED) private readonly speed: SpeedService) {}

  /** Sent by the shop and Seller Center servers on behalf of a page being left. */
  @Post('vitals')
  @HttpCode(204)
  @Public()
  async vitals(@Body() body: unknown): Promise<void> {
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

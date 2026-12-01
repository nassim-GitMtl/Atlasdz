import {
  PushDeviceInputSchema,
  PushDeviceRemoveInputSchema,
  SafeApplicationError,
} from '@atlas/contracts';
import { Body, Controller, HttpCode, Inject, Post, Put, Req } from '@nestjs/common';

import {
  AuthenticatedOnly,
  getRequestPrincipal,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';
import { registerPushDevice, removePushDevice } from './push.js';

/**
 * The phone app registers its push token after sign-in (customers and sellers alike) and removes
 * it on sign-out. A token is tied to the sign-in that registered it.
 */
@AuthenticatedOnly()
@Controller('api/v1/push-devices')
export class PushDevicesController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Put()
  @HttpCode(204)
  @RateLimited('authenticated', 'notifications.push_device.register')
  public async register(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = PushDeviceInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const principal = getRequestPrincipal(request);
    await registerPushDevice(
      this.database.pool,
      principal.userId,
      principal.sessionFamilyId,
      input.data,
    );
  }

  @Post('remove')
  @HttpCode(204)
  @RateLimited('authenticated', 'notifications.push_device.remove')
  public async remove(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = PushDeviceRemoveInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    await removePushDevice(
      this.database.pool,
      getRequestPrincipal(request).userId,
      input.data.token,
    );
  }
}

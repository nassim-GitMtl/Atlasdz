import { AnswerOrderConfirmationInputSchema, SafeApplicationError } from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';

import { Public } from '../auth/index.js';
import { ORDER_CONFIRMATION, OrderConfirmationService } from './order-confirmation.js';

/**
 * The buyer's confirmation link, opened without signing in (from an SMS or email). The signed
 * reference is the only credential: it shows the order's date, total and sellers, nothing else.
 */
@Controller('api/v1/order-confirmations/:ref')
export class OrderConfirmationController {
  public constructor(
    @Inject(ORDER_CONFIRMATION) private readonly confirmations: OrderConfirmationService,
  ) {}

  @Get()
  @Public()
  public async read(@Param('ref') ref: string) {
    const view = await this.confirmations.view(ref);
    if (view === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return view;
  }

  @Post()
  @HttpCode(200)
  @Public()
  public async answer(@Param('ref') ref: string, @Body() body: unknown) {
    const input = AnswerOrderConfirmationInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    const view = await this.confirmations.answer(ref, input.data.answer);
    if (view === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return view;
  }
}

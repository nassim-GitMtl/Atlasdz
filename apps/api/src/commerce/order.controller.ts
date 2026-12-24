import { DeliveryWriteError, OrderWriteError } from '@atlas/commerce';
import {
  PreorderStageInputSchema,
  AnswerOrderConfirmationInputSchema,
  CheckoutQuoteSchema,
  CloseSellerOrderInputSchema,
  CreateCheckoutQuoteInputSchema,
  CreateShopOrderInputSchema,
  EditSellerOrderInputSchema,
  CustomerOrderSchema,
  OrderFollowLinkSchema,
  SafeApplicationError,
  SellerOrderSchema,
  SellerOrderStatusSchema,
  type SellerOrder,
  RejectSellerOrderInputSchema,
  ProcessSellerOrderInputSchema,
  ChangeShipmentInputSchema,
  ShopConfirmationInputSchema,
  UuidSchema,
  type DeskChoice,
} from '@atlas/contracts';
import {
  Body,
  Controller,
  Get,
  Headers,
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
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { SharedDatabasePool } from '../shared-database-pool.js';
import { rememberAddress } from './customer-addresses.js';
import { SHOP_DESKS, type ShopDeskService } from '../couriers/shop-desks.js';
import { RateLimited } from '../rate-limit/index.js';
import {
  LOCAL_CHECKOUT_POLICY,
  ORDER_REPOSITORY,
  type OrderRepositoryPort,
} from './order-infrastructure.js';
import type { CheckoutPolicy } from '@atlas/commerce';
import { ORDER_CONFIRMATION, type OrderConfirmationService } from './order-confirmation.js';
import { COD_RISK, RISKY_FAILED_DELIVERIES, type CodRiskService } from './cod-risk.js';
type OrderRequest = AuthenticatedRequest & CorrelatedRequest;
const id = (value: string) => {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new SafeApplicationError('ORDER_NOT_FOUND');
  return parsed.data;
};
function customer(request: OrderRequest) {
  const p = getRequestPrincipal(request);
  if (p.actorType !== 'customer' || p.scope.type !== 'GLOBAL')
    throw new SafeApplicationError('FORBIDDEN');
  return p.userId;
}
function seller(request: OrderRequest) {
  const p = getRequestPrincipal(request);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { userId: p.userId, sellerId: p.scope.id };
}
async function mapped<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof OrderWriteError || error instanceof DeliveryWriteError)
      throw new SafeApplicationError(error.code);
    throw error;
  }
}

@Controller('api/v1/checkout/quotes')
export class CheckoutController {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
    @Optional()
    @Inject(LOCAL_CHECKOUT_POLICY)
    private readonly policy: CheckoutPolicy | null = null,
    @Optional()
    @Inject(COD_RISK)
    private readonly risk: CodRiskService | null = null,
    @Optional()
    @Inject(SharedDatabasePool)
    private readonly database: SharedDatabasePool | null = null,
    @Optional()
    @Inject(SHOP_DESKS)
    private readonly desks: ShopDeskService | null = null,
  ) {}
  /** The offices the customer picked, each checked against the shop's courier now. */
  private async chosenDesks(destinationId: string, choices: readonly DeskChoice[]) {
    // Checked side by side: two slow shops cost one wait, not two.
    const found = await Promise.all(
      choices.map(async (choice) => ({
        sellerId: choice.sellerId,
        desk: this.desks
          ? await this.desks.find(choice.sellerId, destinationId, choice.deskId)
          : null,
      })),
    );
    return found.map(({ sellerId, desk }) => {
      if (!desk) throw new SafeApplicationError('DELIVERY_UNAVAILABLE');
      return { sellerId, desk };
    });
  }
  @Post()
  @RequirePermission('order.create')
  @RateLimited('authenticated', 'commerce.quote.create')
  async create(@Req() req: OrderRequest, @Body() body: unknown) {
    const owner = customer(req);
    const input = CreateCheckoutQuoteInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      CheckoutQuoteSchema.parse(
        await this.orders.createQuote(
          owner,
          input.data.expectedCartVersion,
          input.data.destinationId,
          input.data.deliveryContact,
          input.data.acceptPreorder === true,
          input.data.couponCodes ?? [],
          input.data.deliveryMode ?? 'HOME',
          input.data.courierChoices ?? [],
          input.data.onlyOfferIds ?? [],
          await this.chosenDesks(input.data.destinationId, input.data.deskChoices ?? []),
        ),
      ),
    );
  }
  @Get(':quoteId')
  @RequirePermission('order.create')
  @RateLimited('authenticated', 'commerce.quote.read')
  async get(@Req() req: OrderRequest, @Param('quoteId') quoteId: string) {
    const quote = await this.orders.getQuote(customer(req), id(quoteId));
    if (!quote) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return CheckoutQuoteSchema.parse(quote);
  }
  @Post(':quoteId/place')
  @HttpCode(200)
  @RequirePermission('order.create')
  @RateLimited('authenticated', 'commerce.order.place')
  async place(
    @Req() req: OrderRequest,
    @Param('quoteId') quoteId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
  ) {
    const owner = customer(req);
    const quote = id(quoteId);
    // Server-issued quote ID is the stable retry key. A new key cannot duplicate one quote.
    if (
      key !== quote ||
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 0
    )
      throw new SafeApplicationError('VALIDATION_FAILED');
    // Guests may order before confirming their email: an unconfirmed address keeps the
    // new-account limit of one open order (cod-risk), and sellers see it on the order.
    // Retries of an already-placed quote return the existing order without re-checking limits
    // or sending the order emails again.
    const placed =
      this.policy?.environment === 'live' && (await this.orders.hasOrderForQuote(owner, quote));
    if (this.policy?.environment === 'live' && this.risk !== null) {
      const pending = await this.orders.getQuote(owner, quote);
      if (pending !== null && !placed) {
        const decision = await this.risk.evaluate(owner, pending.deliveryContact?.phone ?? null);
        if (decision === 'BLOCKED') throw new SafeApplicationError('COD_BLOCKED');
        if (decision === 'PHONE_NOT_VERIFIED') throw new SafeApplicationError('PHONE_NOT_VERIFIED');
        if (decision === 'LIMIT_REACHED') throw new SafeApplicationError('COD_LIMIT_REACHED');
      }
    }
    const quoted = placed ? null : await this.orders.getQuote(owner, quote);
    const order = await mapped(async () =>
      CustomerOrderSchema.parse(await this.orders.place(owner, quote, req.correlationId)),
    );
    // Addresses on the account (owner, 2026-12-18); never a reason to fail the order.
    if (quoted !== null && this.database !== null)
      await rememberAddress(this.database.pool, owner, quoted).catch(() => undefined);
    return order;
  }
}
@Controller('api/v1/orders')
export class CustomerOrdersController {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
    @Optional()
    @Inject(ORDER_CONFIRMATION)
    private readonly confirmations: OrderConfirmationService | null = null,
    @Optional()
    @Inject(SharedDatabasePool)
    private readonly database: SharedDatabasePool | null = null,
  ) {}
  /** The client confirms the order (or says it is not theirs) from their account (2026-12-12). */
  @Post(':orderId/confirmation')
  @HttpCode(200)
  @RequirePermission('order.confirm_delivery')
  @RateLimited('authenticated', 'commerce.order.confirmation')
  async confirmOrder(
    @Req() req: OrderRequest,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
  ) {
    const owner = customer(req);
    const input = AnswerOrderConfirmationInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      CustomerOrderSchema.parse(
        await this.orders.answerConfirmation({
          orderId: id(orderId),
          customerId: owner,
          answer: input.data.answer,
        }),
      ),
    );
  }
  @Post('seller-orders/:sellerOrderId/confirm-delivery')
  @HttpCode(200)
  @RequirePermission('order.confirm_delivery')
  @RateLimited('authenticated', 'commerce.order.confirm_delivery')
  async confirmDelivery(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const owner = customer(req);
    const input = CloseSellerOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.confirmDelivery({
          sellerOrderId: id(sellerOrderId),
          customerId: owner,
          expectedVersion: input.data.expectedVersion,
          correlationId: req.correlationId,
        }),
      ),
    );
  }
  @Get()
  @RequirePermission('order.read')
  @RateLimited('authenticated', 'commerce.orders.read')
  async list(@Req() req: OrderRequest, @Query('limit') limit?: string) {
    const count = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(count) || count < 1 || count > 50)
      throw new SafeApplicationError('VALIDATION_FAILED');
    // Orders placed without signing in with the account's verified e-mail or mobile (owner,
    // 2026-12-18), e.g. once the mobile was verified after connecting.
    await this.database?.pool
      .query('SELECT commerce.adopt_guest_orders($1)', [customer(req)])
      .catch(() => undefined);
    return {
      items: CustomerOrderSchema.array().parse(
        await this.orders.listCustomerOrders(customer(req), count),
      ),
    };
  }
  @Get(':orderId')
  @RequirePermission('order.read')
  @RateLimited('authenticated', 'commerce.order.read')
  async get(@Req() req: OrderRequest, @Param('orderId') orderId: string) {
    const order = await this.orders.getCustomerOrder(customer(req), id(orderId));
    if (!order) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return CustomerOrderSchema.parse(order);
  }
  /** The buyer's private link to follow the order without signing in (guests without email). */
  @Get(':orderId/follow-link')
  @RequirePermission('order.read')
  @RateLimited('authenticated', 'commerce.order.read')
  async followLink(
    @Req() req: OrderRequest,
    @Param('orderId') orderId: string,
    @Query('lang') lang?: string,
  ) {
    const order = await this.orders.getCustomerOrder(customer(req), id(orderId));
    if (!order) throw new SafeApplicationError('ORDER_NOT_FOUND');
    const locale = lang === 'ar' || lang === 'en' ? lang : 'fr';
    const url =
      this.confirmations === null ? null : await this.confirmations.followLink(order.id, locale);
    return OrderFollowLinkSchema.parse({ url });
  }
  @Post('seller-orders/:sellerOrderId/cancel')
  @HttpCode(200)
  @RequirePermission('order.cancel')
  @RateLimited('authenticated', 'commerce.order.cancel')
  async cancel(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const owner = customer(req);
    const input = CloseSellerOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.closeSellerOrder({
          sellerOrderId: id(sellerOrderId),
          actor: { type: 'customer', id: owner },
          expectedVersion: input.data.expectedVersion,
          reason: 'CUSTOMER_CANCELLED',
          correlationId: req.correlationId,
        }),
      ),
    );
  }
}
@Controller('api/v1/seller/orders')
export class SellerOrdersController {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort,
    @Optional()
    @Inject(COD_RISK)
    private readonly risk: CodRiskService | null = null,
  ) {}
  @Get(':sellerOrderId/customer-signal')
  @RequirePermission('order.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.signal')
  async signal(@Req() req: OrderRequest, @Param('sellerOrderId') sellerOrderId: string) {
    if (this.risk === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const result = await this.risk.customerSignal(seller(req).sellerId, id(sellerOrderId));
    if (result === null) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return result;
  }
  private notify(order: SellerOrder): SellerOrder {
    return order;
  }
  /** The shop records how it confirmed with the client: phone or WhatsApp (2026-12-12/18). */
  @Post(':sellerOrderId/customer-confirmed')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.customer_confirmed')
  async customerConfirmed(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    // Older app versions send {}: a phone confirmation, as their button said.
    const empty =
      body === undefined ||
      body === null ||
      (typeof body === 'object' && Object.keys(body).length === 0);
    const input = ShopConfirmationInputSchema.safeParse(empty ? { channel: 'PHONE' } : body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.confirmForCustomer({
          sellerOrderId: id(sellerOrderId),
          sellerId: actor.sellerId,
          actorId: actor.userId,
          correlationId: req.correlationId,
          channel: input.data.channel,
          ...(input.data.note ? { note: input.data.note } : {}),
        }),
      ),
    );
  }
  /**
   * An order the shop records itself (owner, 2026-12-22): accepted at once with the shop's usual
   * courier, its stock reserved. A pre-order waits for the deposit, as any other.
   */
  @Post()
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.create')
  async create(@Req() req: OrderRequest, @Body() body: unknown) {
    const actor = seller(req);
    const input = CreateShopOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () => {
      const created = await this.orders.createShopOrder({
        sellerId: actor.sellerId,
        actorId: actor.userId,
        order: input.data,
        correlationId: req.correlationId,
      });
      if (created.snapshot.items.some((item) => item.preorder))
        return SellerOrderSchema.parse(created);
      return SellerOrderSchema.parse(
        await this.orders.processSellerOrder({
          sellerOrderId: created.id,
          sellerId: actor.sellerId,
          actorId: actor.userId,
          command: { action: 'ACCEPT', expectedVersion: created.version },
          correlationId: req.correlationId,
        }),
      );
    });
  }
  /** The shop changes an order; the client is told (owner, 2026-12-22). */
  @Post(':sellerOrderId/edit')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.edit')
  async edit(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const input = EditSellerOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.editSellerOrder({
          sellerOrderId: id(sellerOrderId),
          sellerId: actor.sellerId,
          actorId: actor.userId,
          edit: input.data,
          correlationId: req.correlationId,
        }),
      ),
    );
  }
  /** « Modifier le suivi » (owner, 2026-12-24), while the order is shipped. */
  @Post(':sellerOrderId/tracking')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.process')
  async tracking(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const change = ChangeShipmentInputSchema.safeParse(body);
    if (!change.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.changeShipment({
          sellerOrderId: id(sellerOrderId),
          sellerId: actor.sellerId,
          actorId: actor.userId,
          change: change.data,
          correlationId: req.correlationId,
        }),
      ),
    );
  }
  @Post(':sellerOrderId/transition')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.process')
  async process(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const command = ProcessSellerOrderInputSchema.safeParse(body);
    if (!command.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () =>
      this.notify(
        SellerOrderSchema.parse(
          await this.orders.processSellerOrder({
            sellerOrderId: id(sellerOrderId),
            sellerId: actor.sellerId,
            actorId: actor.userId,
            command: command.data,
            correlationId: req.correlationId,
          }),
        ),
      ),
    );
  }
  @Get()
  @RequirePermission('order.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_orders.read')
  async list(
    @Req() req: OrderRequest,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    // Optional filters: ?status=ACCEPTED,PREPARING (open orders are never cut off) & limit ≤ 500;
    // ?before=<order id> continues after the last order of the previous page (older orders).
    const statuses =
      status === undefined
        ? null
        : SellerOrderStatusSchema.array().min(1).max(10).safeParse(status.split(','));
    const count = limit === undefined ? 100 : Number(limit);
    const cursor = before === undefined ? null : UuidSchema.safeParse(before);
    if (
      (statuses !== null && !statuses.success) ||
      (cursor !== null && !cursor.success) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 500
    )
      throw new SafeApplicationError('VALIDATION_FAILED');
    return {
      items: SellerOrderSchema.array().parse(
        await this.orders.listSellerOrders(
          seller(req).sellerId,
          statuses?.data ?? null,
          count,
          cursor?.data ?? null,
        ),
      ),
    };
  }
  @Get(':sellerOrderId')
  @RequirePermission('order.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.read')
  async get(@Req() req: OrderRequest, @Param('sellerOrderId') sellerOrderId: string) {
    const order = await this.orders.getSellerOrder(seller(req).sellerId, id(sellerOrderId));
    if (!order) throw new SafeApplicationError('ORDER_NOT_FOUND');
    return SellerOrderSchema.parse(order);
  }
  @Post(':sellerOrderId/reject')
  @HttpCode(200)
  @RequirePermission('order.reject', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_order.reject')
  async reject(
    @Req() req: OrderRequest,
    @Param('sellerOrderId') sellerOrderId: string,
    @Body() body: unknown,
  ) {
    const actor = seller(req);
    const input = RejectSellerOrderInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    // « Client à risque » only for a client with 2+ failed deliveries in 90 days (2026-12-20).
    if (input.data.reasonCode === 'RISKY_CUSTOMER') {
      const signal = await this.risk?.customerSignal(actor.sellerId, id(sellerOrderId));
      if (!signal) throw new SafeApplicationError('ORDER_NOT_FOUND');
      if (signal.recentFailedDeliveries < RISKY_FAILED_DELIVERIES)
        throw new SafeApplicationError('VALIDATION_FAILED', {
          fields: [{ path: 'reasonCode', reason: 'NOT_RISKY' }],
        });
    }
    return mapped(async () =>
      SellerOrderSchema.parse(
        await this.orders.closeSellerOrder({
          sellerOrderId: id(sellerOrderId),
          actor: { type: 'seller_user', id: actor.userId },
          scopeId: actor.sellerId,
          expectedVersion: input.data.expectedVersion,
          reason: 'SELLER_REJECTED',
          rejectionReason: input.data.reasonCode,
          correlationId: req.correlationId,
        }),
      ),
    ).then((order) => this.notify(order));
  }
}

/**
 * Pre-orders (owner, 2026-12-20): the shop's list to accept (with the deposit, through the usual
 * transition), then its import list, moved forward a stage at a time.
 */
@Controller('api/v1/seller/preorders')
export class SellerPreordersController {
  constructor(@Inject(ORDER_REPOSITORY) private readonly orders: OrderRepositoryPort) {}
  @Get()
  @RequirePermission('order.read', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_preorders.read')
  async list(@Req() req: OrderRequest) {
    return {
      items: SellerOrderSchema.array().parse(
        await this.orders.listSellerPreorders(seller(req).sellerId),
      ),
    };
  }
  @Post('stage')
  @HttpCode(200)
  @RequirePermission('order.process', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'commerce.seller_preorders.stage')
  async stage(@Req() req: OrderRequest, @Body() body: unknown) {
    const actor = seller(req);
    const input = PreorderStageInputSchema.safeParse(body);
    if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
    return mapped(async () => ({
      items: SellerOrderSchema.array().parse(
        await this.orders.setPreorderStage({
          sellerId: actor.sellerId,
          actorId: actor.userId,
          sellerOrderIds: input.data.sellerOrderIds,
          stage: input.data.stage,
          correlationId: req.correlationId,
        }),
      ),
    }));
  }
}

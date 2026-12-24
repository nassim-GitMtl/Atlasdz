import {
  PostgresOrderRepository,
  PostgresOrderNotificationRepository,
  PostgresReviewRepository,
  PostgresSupportRepository,
  PostgresStockAlertRepository,
  PostgresQuestionRepository,
  PostgresReportRepository,
  PostgresOrderNoteRepository,
  PostgresCouponRepository,
  type CheckoutPolicy,
} from '@atlas/commerce';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { PLATFORM_COURIERS, type PlatformCourierService } from '../couriers/platform-couriers.js';
import { SharedDatabasePool } from '../shared-database-pool.js';
export const ORDER_REPOSITORY = Symbol('atlas.order.repository');
export const LOCAL_CHECKOUT_POLICY = Symbol('atlas.local-checkout-policy');
/** Delivery settings while checkout is off (the online test copy only). */
export const DELIVERY_WITHOUT_CHECKOUT = Symbol('atlas.delivery-without-checkout');
export type OrderRepositoryPort = Pick<
  PostgresOrderRepository,
  | 'createQuote'
  | 'getQuote'
  | 'place'
  | 'listCustomerOrders'
  | 'hasOrderForQuote'
  | 'getCustomerOrder'
  | 'listSellerOrders'
  | 'listSellerPreorders'
  | 'setPreorderStage'
  | 'getSellerOrder'
  | 'closeSellerOrder'
  | 'expireDue'
  | 'confirmDueDeliveries'
  | 'processSellerOrder'
  | 'createShopOrder'
  | 'editSellerOrder'
  | 'changeShipment'
  | 'confirmDelivery'
  | 'confirmForCustomer'
  | 'getFreeShipping'
  | 'sellerCarriers'
  | 'setDefaultCarrier'
  | 'setFreeShipping'
  | 'answerConfirmation'
  | 'listDestinations'
  | 'sellerFees'
  | 'deliveryCoverage'
  | 'listSellerRates'
  | 'setSellerRate'
  | 'setAllWilayaRates'
  | 'applySellerRatePlan'
>;
@Injectable()
export class OrderInfrastructure {
  readonly repository: PostgresOrderRepository;
  readonly notifications: PostgresOrderNotificationRepository;
  readonly support: PostgresSupportRepository;
  readonly reviews: PostgresReviewRepository;
  readonly stockAlerts: PostgresStockAlertRepository;
  readonly questions: PostgresQuestionRepository;
  readonly reports: PostgresReportRepository;
  readonly notes: PostgresOrderNoteRepository;
  readonly coupons: PostgresCouponRepository;
  constructor(
    @Inject(SharedDatabasePool) database: SharedDatabasePool,
    @Inject(LOCAL_CHECKOUT_POLICY) policy: CheckoutPolicy | null,
    @Inject(DELIVERY_WITHOUT_CHECKOUT) deliveryWithoutCheckout: boolean,
    // Atlas DZ's couriers (absent without the identity key: courier choices are refused).
    @Optional() @Inject(PLATFORM_COURIERS) couriers: PlatformCourierService | null = null,
  ) {
    const pool = database.pool;
    this.repository = new PostgresOrderRepository(pool, policy, {
      deliveryWithoutCheckout,
      ...(couriers ? { courierPricer: (request) => couriers.price(request) } : {}),
    });
    this.notifications = new PostgresOrderNotificationRepository(pool);
    this.support = new PostgresSupportRepository(pool);
    this.reviews = new PostgresReviewRepository(pool);
    this.stockAlerts = new PostgresStockAlertRepository(pool);
    this.questions = new PostgresQuestionRepository(pool);
    this.reports = new PostgresReportRepository(pool);
    this.notes = new PostgresOrderNoteRepository(pool);
    this.coupons = new PostgresCouponRepository(pool);
  }
}

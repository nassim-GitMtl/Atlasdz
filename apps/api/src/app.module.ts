import { ShopFollowersController, ShopFollowsController } from './commerce/shop-follows.js';
import { CartReminderController } from './commerce/cart-reminders.js';
import { DealsOptInController } from './commerce/deals-optin.js';
import {
  AnnouncementController,
  CustomerInboxController,
} from './notifications/inbox.controller.js';
import { LowStockController } from './commerce/low-stock.js';
import { SellerAccountsController } from './accounts/accounts.js';
import { AdminReturnsController, SellerReturnsController } from './commerce/parcel-returns.js';
import {
  SellerOrderOfficeController,
  ShippingOfficesController,
} from './commerce/shipping-offices.js';
import { SharedWishlistController, WishlistsController } from './commerce/wishlists.js';
import { SellerMessagesController } from './commerce/seller-messages.js';
import { ShopChatController } from './commerce/shop-chat.js';
import {
  AdminTeamTicketsController,
  CustomerContactController,
  SellerTeamTicketsController,
  TEAM_TICKETS,
  teamTicketsFactory,
} from './support/team-tickets.js';
import {
  PUSH_NOTIFIER,
  PushNotifier,
  pushNotifierFromEnv,
  type PushTransport,
} from './notifications/push.js';
import { PublicShopRatingController, ShopRatingController } from './commerce/shop-ratings.js';
import {
  AdminWhatsAppController,
  WhatsAppConsentController,
} from './notifications/whatsapp.controller.js';
import { BILLING, BillingService } from './billing/billing.js';
import { SPEED, SpeedService } from './speed/speed.js';
import { SHOP_PROFILE, ShopProfileService } from './shop-profile/shop-profile.js';
import { OnboardingService, SellerOnboardingController } from './onboarding/onboarding.js';
import { ROLES, RolesService } from './roles/roles.js';
import {
  AccessController,
  AdminRolesController,
  SellerRolesController,
} from './roles/roles.controller.js';
import {
  AdminProfileChangesController,
  SellerProfileController,
} from './shop-profile/shop-profile.controller.js';
import { SpeedController } from './speed/speed.controller.js';
import { MODERATION, ModerationService } from './moderation/moderation.js';
import {
  AccountBlocksController,
  AdminContentReportsController,
  ContentReportsController,
} from './moderation/moderation.controller.js';
import {
  AdminBillingController,
  PromotionsController,
  SellerBillingController,
} from './billing/billing.controller.js';
import { Module, type DynamicModule, type Provider } from '@nestjs/common';
import {
  ORDER_SUPPORT,
  SupportController,
  AdminSupportController,
  OrderMessagesController,
  type SupportRepositoryPort,
} from './commerce/support.controller.js';
import {
  AdminReviewsController,
  CatalogReviewsController,
  CustomerReviewsController,
  ORDER_REVIEWS,
  SellerReviewsController,
  type ReviewRepositoryPort,
} from './commerce/reviews.controller.js';
import {
  ORDER_NOTIFICATIONS,
  OrderNotificationsController,
  type NotificationRepositoryPort,
} from './commerce/notifications.controller.js';
import {
  DeliveryDestinationsController,
  SellerDeliveryController,
  AdminDeliveryController,
} from './commerce/delivery.controller.js';
import type {
  LiveCheckoutPolicy,
  PilotCheckoutPolicy,
  SyntheticCheckoutPolicy,
} from '@atlas/commerce';
import {
  CheckoutController,
  CustomerOrdersController,
  SellerOrdersController,
  SellerPreordersController,
} from './commerce/order.controller.js';
import {
  LOCAL_CHECKOUT_POLICY,
  DELIVERY_WITHOUT_CHECKOUT,
  ORDER_REPOSITORY,
  OrderInfrastructure,
  type OrderRepositoryPort,
} from './commerce/order-infrastructure.js';
import { CartController } from './commerce/cart.controller.js';
import {
  CART_REPOSITORY,
  CartInfrastructure,
  type CartRepositoryPort,
} from './commerce/cart-infrastructure.js';
import {
  AuthenticatePrincipal,
  PermissionAuthorizer,
  PrincipalResolver,
  SessionSelfService,
  type AccessCredentialVerifierPort,
  type IdentityAuthorizationRepositoryPort,
  type SessionSelfServicePort,
} from '@atlas/identity';
import type { RuntimeConfig } from '@atlas/platform';
import { APP_GUARD } from '@nestjs/core';
import type { Logger } from 'pino';

import {
  AuthenticationGuard,
  PermissionAuthorizationGuard,
  PRINCIPAL_AUTHENTICATOR,
  PRINCIPAL_PERMISSION_AUTHORIZER,
} from './auth/index.js';
import { type DatabaseHealthPort, PostgresDatabaseHealth } from './database-health.js';
import { GlobalErrorFilter } from './errors/global-error.filter.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessState } from './health/readiness-state.js';
import { PostgresIdentityInfrastructure } from './identity/postgres-identity-infrastructure.js';
import { SharedDatabasePool } from './shared-database-pool.js';
import {
  CustomerAddressesController,
  CustomerLocationController,
} from './commerce/customer-addresses.js';
import { PushDevicesController } from './notifications/push-devices.controller.js';
import {
  SELLER_COUPONS,
  SellerCouponsController,
  AdminSellerCouponsController,
  type CouponsPort,
} from './commerce/coupons.controller.js';
import {
  ORDER_NOTES,
  SellerOrderNotesController,
  type OrderNotesPort,
} from './commerce/order-notes.controller.js';
import {
  AdminReportsController,
  PRODUCT_REPORTS,
  ProductReportsController,
  type ReportsPort,
} from './commerce/reports.controller.js';
import {
  AdminQuestionsController,
  PRODUCT_QUESTIONS,
  ProductQuestionsController,
  SellerQuestionsController,
  type QuestionsPort,
} from './commerce/questions.controller.js';
import {
  STOCK_ALERTS,
  StockAlertsController,
  type StockAlertsPort,
} from './commerce/stock-alerts.controller.js';
import {
  createMailer,
  MAILER,
  PlaceholderGuardMailer,
  type Mailer,
} from './notifications/mailer.js';
import type { Pool } from 'pg';
import { COURIER_SERVICE, CourierService } from './couriers/courier-service.js';
import { PLATFORM_COURIERS, PlatformCourierService } from './couriers/platform-couriers.js';
import { SHOP_DESKS, ShopDeskService, shopDeskPlace } from './couriers/shop-desks.js';
import {
  AdminCourierAccountsController,
  DeliveryOptionsController,
  SellerPickupController,
} from './couriers/platform-couriers.controller.js';
import { SELLER_LEGAL_REQUIRED, sellerLegalRequiredFromEnv } from './seller-legal.js';
import { IMPORT_SHOP, importShopFromEnv } from './catalog/import-shop.js';
import {
  SellerCourierRatesController,
  SellerCouriersController,
  SellerOrderParcelController,
  ShopDesksController,
} from './couriers/couriers.controller.js';
import {
  DatabaseMediaStore,
  DiskMediaStore,
  MEDIA_SERVICE,
  ProductMediaService,
  type MediaStore,
} from './media/media.js';
import { COD_RISK, CodRiskService, type SmsSender } from './commerce/cod-risk.js';
import { ORDER_CONFIRMATION, OrderConfirmationService } from './commerce/order-confirmation.js';
import { OrderConfirmationController } from './commerce/order-confirmation.controller.js';
import { PhoneVerificationController } from './commerce/phone.controller.js';
import { ACCOUNT_ADMIN, ADMIN_SERVICE, AccountAdminService, AdminService } from './admin/admin.js';
import { AccountAdminController, AdminController } from './admin/admin.controller.js';
import { AdminOrdersController } from './admin/orders-desk.js';
import {
  MediaController,
  SellerLogoController,
  SellerProductGalleryController,
  AdminProductPhotosController,
  SellerSubmissionPhotosController,
  SellerProductImageController,
  SellerProductImageRemoveController,
} from './media/media.controller.js';
import {
  MARKETPLACE_NOTIFIER,
  MarketplaceNotifier,
  type MarketplaceLinks,
} from './notifications/marketplace-notifier.js';
import {
  AdminSellersController,
  SellerSupportController,
  AuthController,
  CustomerAccountController,
  PASSWORD_IDENTITY,
  PasswordChangeController,
  SessionRenewalController,
  SellerAccountController,
  SellerTeamController,
  MarketplaceStaffController,
} from './identity/password/auth.controller.js';
import {
  composeCredentialVerifiers,
  PasswordIdentityRepository,
} from './identity/password/password-identity.js';
import { RejectingCredentialVerifier } from './identity/rejecting-credential-verifier.js';
import { SessionsController } from './identity/sessions.controller.js';
import {
  IDENTITY_AUTHORIZATION_REPOSITORY,
  SESSION_SELF_SERVICE,
  SESSION_SELF_SERVICE_PORT,
} from './identity/tokens.js';
import {
  RATE_LIMITER,
  RateLimitGuard,
  RejectingRateLimiter,
  type RateLimiterPort,
} from './rate-limit/index.js';
import { DATABASE_HEALTH, RUNTIME_CONFIG, STRUCTURED_LOGGER } from './tokens.js';
import {
  LOCAL_SESSION_ISSUER,
  LocalSessionController,
  type LocalSessionIssuer,
} from './identity/local-session.controller.js';
import {
  AdminOffersController,
  ModerationSettingsController,
  CatalogController,
  SellerOffersController,
} from './catalog/catalog.controller.js';
import {
  SellerProductsController,
  AdminProductsController,
} from './catalog/product-submissions.controller.js';
import {
  CATALOG_REPOSITORY,
  CatalogInfrastructure,
  type CatalogRepositoryPort,
} from './catalog/catalog-infrastructure.js';

export interface IdentityRuntimeOverrides {
  readonly credentialVerifier?: AccessCredentialVerifierPort;
  readonly authorizationRepository?: IdentityAuthorizationRepositoryPort;
  readonly sessionSelfServicePort?: SessionSelfServicePort;
}

export interface AppModuleOptions {
  readonly config: RuntimeConfig;
  readonly logger: Logger;
  readonly databaseHealth?: DatabaseHealthPort;
  readonly identity?: IdentityRuntimeOverrides;
  readonly rateLimiter?: RateLimiterPort;
  readonly catalog?: CatalogRepositoryPort;
  readonly cart?: CartRepositoryPort;
  readonly orders?: OrderRepositoryPort;
  readonly notifications?: NotificationRepositoryPort;
  readonly support?: SupportRepositoryPort;
  readonly reviews?: ReviewRepositoryPort;
  readonly stockAlerts?: StockAlertsPort;
  readonly questions?: QuestionsPort;
  readonly reports?: ReportsPort;
  readonly notes?: OrderNotesPort;
  readonly coupons?: CouponsPort;
  /** Sellers' courier accounts and parcels; tests inject one with fake couriers. */
  readonly couriers?: CourierService;
  readonly localCheckoutPolicy?: SyntheticCheckoutPolicy;
  /** Real cash-on-delivery checkout; requires password identity and excludes the fixture policy. */
  readonly liveCheckoutPolicy?: LiveCheckoutPolicy;
  /** Test orders from real accounts on the online test copy (never with the other two). */
  readonly pilotCheckoutPolicy?: PilotCheckoutPolicy;
  /** Seller legal identity and its checks (default: ATLAS_SELLER_LEGAL_REQUIRED). */
  readonly sellerLegalRequired?: boolean;
  /** The shop receiving import requests (default: ATLAS_IMPORT_SHOP; null: none). */
  readonly importShop?: string | null;
  /** Test copy: sellers set delivery rates while checkout stays off (ignored with a policy). */
  readonly deliverySettingsWithoutCheckout?: boolean;
  readonly localSessionIssuer?: LocalSessionIssuer;
  /** `true` builds the PostgreSQL email/password identity on the shared pool. */
  readonly passwordIdentity?: PasswordIdentityRepository | true;
  /** Outgoing mail; defaults to SMTP_URL, or a log-only mailer in LOCAL/TEST. */
  readonly mailer?: Mailer;
  readonly links?: MarketplaceLinks;
  /** SMS gateway for customer phone verification; when absent, phones are not verified. */
  readonly sms?: SmsSender;
  /** Phone notifications sent by request handlers (tests); defaults to PUSH_GATEWAY_URL. */
  readonly pushTransport?: PushTransport;
  /** Directory for seller product photos; enables upload and /media serving. */
  readonly mediaDirectory?: string;
  /** Keep photos in the database instead (no persistent disk, e.g. serverless functions). */
  readonly mediaInDatabase?: boolean;
}

/** Where photos are kept: the database, a disk directory, or nowhere (uploads disabled). */
function mediaStoreFor(
  options: { readonly mediaDirectory?: string; readonly mediaInDatabase?: boolean },
  pool: Pool,
): MediaStore | null {
  if (options.mediaInDatabase === true) return new DatabaseMediaStore(pool);
  return options.mediaDirectory === undefined ? null : new DiskMediaStore(options.mediaDirectory);
}

@Module({})
// NestJS modules are class-based composition metadata by framework contract.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class AppModule {
  public static register(options: AppModuleOptions): DynamicModule {
    if (
      options.localCheckoutPolicy !== undefined &&
      (!['local', 'test'].includes(options.config.nodeEnv) ||
        options.config.host !== '127.0.0.1' ||
        options.localSessionIssuer === undefined ||
        options.localCheckoutPolicy.environment !== options.config.nodeEnv)
    ) {
      throw new Error(
        'Checkout fixtures require explicit loopback LOCAL/TEST identity composition',
      );
    }
    if (
      options.liveCheckoutPolicy !== undefined &&
      (options.localCheckoutPolicy !== undefined || options.passwordIdentity === undefined)
    ) {
      throw new Error('Live checkout requires password identity and no fixture checkout policy');
    }
    if (
      options.pilotCheckoutPolicy !== undefined &&
      (options.localCheckoutPolicy !== undefined ||
        options.liveCheckoutPolicy !== undefined ||
        options.passwordIdentity === undefined ||
        options.pilotCheckoutPolicy.environment !== 'pilot')
    ) {
      throw new Error('Pilot checkout requires password identity and no other checkout policy');
    }
    if (
      options.localSessionIssuer !== undefined &&
      (!['local', 'test'].includes(options.config.nodeEnv) || options.config.host !== '127.0.0.1')
    ) {
      throw new Error('Synthetic session issuer requires explicit loopback LOCAL/TEST composition');
    }
    const databaseProvider =
      options.databaseHealth === undefined
        ? { provide: DATABASE_HEALTH, useClass: PostgresDatabaseHealth }
        : { provide: DATABASE_HEALTH, useValue: options.databaseHealth };
    const usesPostgresIdentity =
      options.identity?.authorizationRepository === undefined ||
      options.identity.sessionSelfServicePort === undefined;
    const identityInfrastructureProviders: Provider[] = usesPostgresIdentity
      ? [PostgresIdentityInfrastructure]
      : [];
    const authorizationRepositoryProvider: Provider =
      options.identity?.authorizationRepository === undefined
        ? {
            provide: IDENTITY_AUTHORIZATION_REPOSITORY,
            inject: [PostgresIdentityInfrastructure],
            useFactory: (infrastructure: PostgresIdentityInfrastructure) =>
              infrastructure.authorization,
          }
        : {
            provide: IDENTITY_AUTHORIZATION_REPOSITORY,
            useValue: options.identity.authorizationRepository,
          };
    const sessionSelfServicePortProvider: Provider =
      options.identity?.sessionSelfServicePort === undefined
        ? {
            provide: SESSION_SELF_SERVICE_PORT,
            inject: [PostgresIdentityInfrastructure],
            useFactory: (infrastructure: PostgresIdentityInfrastructure) => infrastructure.sessions,
          }
        : {
            provide: SESSION_SELF_SERVICE_PORT,
            useValue: options.identity.sessionSelfServicePort,
          };
    const credentialVerifier =
      options.identity?.credentialVerifier ?? new RejectingCredentialVerifier();

    return {
      module: AppModule,
      controllers: [
        HealthController,
        SessionsController,
        CatalogController,
        SellerOffersController,
        AdminOffersController,
        ModerationSettingsController,
        SellerProductsController,
        AdminProductsController,
        CartController,
        CheckoutController,
        CustomerOrdersController,
        SellerOrdersController,
        SellerPreordersController,
        DeliveryDestinationsController,
        SellerDeliveryController,
        AdminDeliveryController,
        OrderNotificationsController,
        StockAlertsController,
        ProductQuestionsController,
        SellerQuestionsController,
        AdminQuestionsController,
        ProductReportsController,
        AdminReportsController,
        SellerOrderNotesController,
        SellerCouponsController,
        AdminSellerCouponsController,
        PushDevicesController,
        SupportController,
        AdminSupportController,
        OrderMessagesController,
        CatalogReviewsController,
        CustomerReviewsController,
        ShopRatingController,
        PublicShopRatingController,
        ShopChatController,
        SellerMessagesController,
        SellerTeamTicketsController,
        AdminTeamTicketsController,
        CustomerContactController,
        WishlistsController,
        SharedWishlistController,
        ShopFollowsController,
        CartReminderController,
        DealsOptInController,
        CustomerInboxController,
        AnnouncementController,
        LowStockController,
        ShippingOfficesController,
        SellerOrderOfficeController,
        SellerReturnsController,
        SellerAccountsController,
        AdminReturnsController,
        ShopFollowersController,
        SellerReviewsController,
        AdminReviewsController,
        ...(options.localSessionIssuer === undefined ? [] : [LocalSessionController]),
        ...(options.passwordIdentity === undefined
          ? []
          : [
              AuthController,
              PasswordChangeController,
              SessionRenewalController,
              SellerAccountController,
              SellerTeamController,
              MarketplaceStaffController,
              AdminSellersController,
              SellerSupportController,
              PhoneVerificationController,
              CustomerAccountController,
              AdminController,
              AccountAdminController,
              AdminOrdersController,
              SellerBillingController,
              AdminBillingController,
              PromotionsController,
              SpeedController,
              SellerProfileController,
              SellerOnboardingController,
              AdminProfileChangesController,
              AdminRolesController,
              SellerRolesController,
              AccessController,
              WhatsAppConsentController,
              CustomerAddressesController,
              CustomerLocationController,
              AdminWhatsAppController,
              ContentReportsController,
              AccountBlocksController,
              AdminContentReportsController,
              // Couriers seal credentials with a key derived from the identity key.
              ...(options.config.identitySecretKey === null && options.couriers === undefined
                ? []
                : [
                    SellerCouriersController,
                    SellerCourierRatesController,
                    SellerOrderParcelController,
                    ShopDesksController,
                  ]),
              // Atlas DZ's own courier accounts: keys sealed with the identity key too.
              ...(options.config.identitySecretKey === null
                ? []
                : [
                    AdminCourierAccountsController,
                    DeliveryOptionsController,
                    SellerPickupController,
                  ]),
              // Buyer confirmation links are signed with a key derived from the identity key.
              ...(options.config.identitySecretKey === null ? [] : [OrderConfirmationController]),
            ]),
        ...(options.mediaDirectory === undefined && options.mediaInDatabase !== true
          ? []
          : [
              SellerProductImageController,
              SellerProductImageRemoveController,
              SellerProductGalleryController,
              AdminProductPhotosController,
              SellerSubmissionPhotosController,
              MediaController,
              SellerLogoController,
            ]),
      ],
      providers: [
        {
          provide: LOCAL_CHECKOUT_POLICY,
          useValue:
            options.localCheckoutPolicy ??
            options.liveCheckoutPolicy ??
            options.pilotCheckoutPolicy ??
            null,
        },
        {
          provide: SELLER_LEGAL_REQUIRED,
          useValue: options.sellerLegalRequired ?? sellerLegalRequiredFromEnv(),
        },
        {
          provide: IMPORT_SHOP,
          useValue: options.importShop === undefined ? importShopFromEnv() : options.importShop,
        },
        {
          provide: DELIVERY_WITHOUT_CHECKOUT,
          useValue: options.deliverySettingsWithoutCheckout === true,
        },
        ...(options.orders === undefined ||
        options.notifications === undefined ||
        options.support === undefined ||
        options.reviews === undefined ||
        options.stockAlerts === undefined ||
        options.questions === undefined ||
        options.reports === undefined ||
        options.notes === undefined ||
        options.coupons === undefined
          ? [OrderInfrastructure]
          : []),
        options.reviews === undefined
          ? {
              provide: ORDER_REVIEWS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.reviews,
            }
          : { provide: ORDER_REVIEWS, useValue: options.reviews },
        options.support === undefined
          ? {
              provide: ORDER_SUPPORT,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.support,
            }
          : { provide: ORDER_SUPPORT, useValue: options.support },
        options.coupons === undefined
          ? {
              provide: SELLER_COUPONS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.coupons,
            }
          : { provide: SELLER_COUPONS, useValue: options.coupons },
        options.notes === undefined
          ? {
              provide: ORDER_NOTES,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.notes,
            }
          : { provide: ORDER_NOTES, useValue: options.notes },
        options.reports === undefined
          ? {
              provide: PRODUCT_REPORTS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.reports,
            }
          : { provide: PRODUCT_REPORTS, useValue: options.reports },
        options.questions === undefined
          ? {
              provide: PRODUCT_QUESTIONS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.questions,
            }
          : { provide: PRODUCT_QUESTIONS, useValue: options.questions },
        options.stockAlerts === undefined
          ? {
              provide: STOCK_ALERTS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.stockAlerts,
            }
          : { provide: STOCK_ALERTS, useValue: options.stockAlerts },
        options.notifications === undefined
          ? {
              provide: ORDER_NOTIFICATIONS,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.notifications,
            }
          : { provide: ORDER_NOTIFICATIONS, useValue: options.notifications },
        options.orders === undefined
          ? {
              provide: ORDER_REPOSITORY,
              inject: [OrderInfrastructure],
              useFactory: (infra: OrderInfrastructure) => infra.repository,
            }
          : { provide: ORDER_REPOSITORY, useValue: options.orders },
        ...(options.cart === undefined ? [CartInfrastructure] : []),
        options.cart === undefined
          ? {
              provide: CART_REPOSITORY,
              inject: [CartInfrastructure],
              useFactory: (infra: CartInfrastructure) => infra.repository,
            }
          : { provide: CART_REPOSITORY, useValue: options.cart },
        ...(options.localSessionIssuer === undefined
          ? []
          : [{ provide: LOCAL_SESSION_ISSUER, useValue: options.localSessionIssuer }]),
        ...(options.catalog === undefined ? [CatalogInfrastructure] : []),
        options.catalog === undefined
          ? {
              provide: CATALOG_REPOSITORY,
              inject: [CatalogInfrastructure],
              useFactory: (infrastructure: CatalogInfrastructure) => infrastructure.repository,
            }
          : { provide: CATALOG_REPOSITORY, useValue: options.catalog },
        { provide: RUNTIME_CONFIG, useValue: options.config },
        { provide: STRUCTURED_LOGGER, useValue: options.logger },
        databaseProvider,
        SharedDatabasePool,
        // Custom roles for the Atlas DZ team and each shop's team.
        {
          provide: ROLES,
          inject: [SharedDatabasePool],
          useFactory: (database: SharedDatabasePool) => new RolesService(database.pool),
        },
        // Shop set-up progress (owner, 2026-12-11).
        OnboardingService,
        // Shop ↔ Atlas team requests (owner, 2026-12-22): photos and email when configured.
        {
          provide: TEAM_TICKETS,
          inject: [
            SharedDatabasePool,
            { token: MEDIA_SERVICE, optional: true },
            { token: MARKETPLACE_NOTIFIER, optional: true },
            { token: STRUCTURED_LOGGER, optional: true },
          ],
          useFactory: teamTicketsFactory,
        },
        // Shop profile changes (logo uploads go there too); photo storage when configured.
        {
          provide: SHOP_PROFILE,
          inject: [SharedDatabasePool, { token: MEDIA_SERVICE, optional: true }],
          useFactory: (database: SharedDatabasePool, media?: ProductMediaService | null) =>
            new ShopProfileService(database.pool, media?.store ?? null),
        },
        ...(options.mediaDirectory === undefined && options.mediaInDatabase !== true
          ? []
          : [
              {
                provide: MEDIA_SERVICE,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) =>
                  // Non-null here: this provider exists only when photos have a store.
                  new ProductMediaService(
                    database.pool,
                    mediaStoreFor(options, database.pool) as MediaStore,
                  ),
              },
            ]),
        ...(options.passwordIdentity === undefined
          ? []
          : [
              options.passwordIdentity === true
                ? {
                    provide: PASSWORD_IDENTITY,
                    inject: [SharedDatabasePool, RUNTIME_CONFIG],
                    useFactory: (database: SharedDatabasePool, config: RuntimeConfig) =>
                      new PasswordIdentityRepository(
                        database.pool,
                        config.identitySecretKey,
                        Date.now,
                        // Authenticator codes for sellers and staff unless switched off.
                        process.env['ATLAS_MFA_REQUIRED'] !== 'false',
                      ),
                  }
                : { provide: PASSWORD_IDENTITY, useValue: options.passwordIdentity },
              {
                provide: ADMIN_SERVICE,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) =>
                  new AdminService(database.pool, mediaStoreFor(options, database.pool)),
              },
              {
                provide: ACCOUNT_ADMIN,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) =>
                  new AccountAdminService(database.pool),
              },
              ...(options.couriers !== undefined
                ? [{ provide: COURIER_SERVICE, useValue: options.couriers }]
                : options.config.identitySecretKey === null
                  ? []
                  : [
                      {
                        provide: COURIER_SERVICE,
                        inject: [SharedDatabasePool],
                        useFactory: (database: SharedDatabasePool) =>
                          new CourierService(
                            database.pool,
                            options.config.identitySecretKey as Buffer,
                          ),
                      },
                    ]),
              // The shop's own Yalidine offices offered at checkout (livraison simple).
              ...(options.config.identitySecretKey === null && options.couriers === undefined
                ? []
                : [
                    {
                      provide: SHOP_DESKS,
                      inject: [COURIER_SERVICE, SharedDatabasePool],
                      useFactory: (couriers: CourierService, database: SharedDatabasePool) =>
                        new ShopDeskService(
                          (sellerId, wilayaCode) => couriers.connectedDesks(sellerId, wilayaCode),
                          (destinationId) => shopDeskPlace(database, destinationId),
                        ),
                    },
                  ]),
              ...(options.config.identitySecretKey === null
                ? []
                : [
                    {
                      provide: PLATFORM_COURIERS,
                      inject: [SharedDatabasePool],
                      useFactory: (database: SharedDatabasePool) =>
                        new PlatformCourierService(
                          database.pool,
                          options.config.identitySecretKey as Buffer,
                        ),
                    },
                  ]),
              {
                provide: BILLING,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) => new BillingService(database.pool),
              },
              {
                provide: SPEED,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) => new SpeedService(database.pool),
              },
              {
                provide: MODERATION,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) => new ModerationService(database.pool),
              },
              {
                provide: COD_RISK,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) =>
                  new CodRiskService(database.pool, options.sms ?? null),
              },
              ...(options.config.identitySecretKey === null
                ? []
                : [
                    {
                      provide: ORDER_CONFIRMATION,
                      inject: [SharedDatabasePool],
                      useFactory: (database: SharedDatabasePool) =>
                        new OrderConfirmationService(
                          database.pool,
                          options.config.identitySecretKey as Buffer,
                          options.sms ?? null,
                          options.links?.customerWebOrigin ?? null,
                          options.logger,
                        ),
                    },
                  ]),
              {
                provide: PUSH_NOTIFIER,
                inject: [SharedDatabasePool],
                useFactory: (database: SharedDatabasePool) =>
                  options.pushTransport
                    ? new PushNotifier(database.pool, options.pushTransport, options.logger)
                    : pushNotifierFromEnv(database.pool, options.logger),
              },
              {
                provide: MAILER,
                useValue: new PlaceholderGuardMailer(
                  options.mailer ?? createMailer(options.config, options.logger),
                ),
              },
              {
                provide: MARKETPLACE_NOTIFIER,
                inject: [PASSWORD_IDENTITY, MAILER, { token: ORDER_CONFIRMATION, optional: true }],
                useFactory: (
                  identity: PasswordIdentityRepository,
                  mailer: Mailer,
                  confirmations: OrderConfirmationService | undefined,
                ) =>
                  new MarketplaceNotifier(
                    identity,
                    mailer,
                    options.logger,
                    {
                      sellerWebOrigin: options.links?.sellerWebOrigin ?? null,
                      customerWebOrigin: options.links?.customerWebOrigin ?? null,
                    },
                    confirmations ?? null,
                  ),
              },
            ]),
        ...identityInfrastructureProviders,
        authorizationRepositoryProvider,
        sessionSelfServicePortProvider,
        {
          provide: PRINCIPAL_AUTHENTICATOR,
          inject: [IDENTITY_AUTHORIZATION_REPOSITORY, { token: PASSWORD_IDENTITY, optional: true }],
          useFactory: (
            repository: IdentityAuthorizationRepositoryPort,
            passwordIdentity: PasswordIdentityRepository | undefined,
          ) =>
            new AuthenticatePrincipal(
              passwordIdentity === undefined
                ? credentialVerifier
                : options.identity?.credentialVerifier === undefined
                  ? passwordIdentity.credentialVerifier
                  : composeCredentialVerifiers(
                      options.identity.credentialVerifier,
                      passwordIdentity.credentialVerifier,
                    ),
              new PrincipalResolver(repository, { now: () => new Date() }),
            ),
        },
        {
          provide: PRINCIPAL_PERMISSION_AUTHORIZER,
          useFactory: () => new PermissionAuthorizer(),
        },
        {
          provide: SESSION_SELF_SERVICE,
          inject: [SESSION_SELF_SERVICE_PORT],
          useFactory: (sessions: SessionSelfServicePort) => new SessionSelfService(sessions),
        },
        {
          provide: RATE_LIMITER,
          useValue: options.rateLimiter ?? new RejectingRateLimiter(),
        },
        { provide: APP_GUARD, useClass: AuthenticationGuard },
        { provide: APP_GUARD, useClass: PermissionAuthorizationGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        ReadinessState,
        GlobalErrorFilter,
      ],
      exports: [ReadinessState],
    };
  }
}

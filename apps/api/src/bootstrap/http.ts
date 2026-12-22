import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type { CourierService } from '../couriers/courier-service.js';
import { createMetricsRegistry, type RuntimeConfig } from '@atlas/platform';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';

import { AppModule, type IdentityRuntimeOverrides } from '../app.module.js';
import type { DatabaseHealthPort } from '../database-health.js';
import { GlobalErrorFilter } from '../errors/global-error.filter.js';
import { correlationMiddleware } from '../middleware/correlation.js';
import { requestObservabilityMiddleware } from '../middleware/request-observability.js';
import type { RateLimiterPort } from '../rate-limit/index.js';
import { NestLogger } from './nest-logger.js';
import type { CatalogRepositoryPort } from '../catalog/catalog-infrastructure.js';
import type { CartRepositoryPort } from '../commerce/cart-infrastructure.js';
import type { OrderRepositoryPort } from '../commerce/order-infrastructure.js';
import type {
  LiveCheckoutPolicy,
  PilotCheckoutPolicy,
  SyntheticCheckoutPolicy,
} from '@atlas/commerce';
import type { LocalSessionIssuer } from '../identity/local-session.controller.js';
import type { PasswordIdentityRepository } from '../identity/password/password-identity.js';
import type { Mailer } from '../notifications/mailer.js';
import type { MarketplaceLinks } from '../notifications/marketplace-notifier.js';
import { MAX_IMAGE_BYTES } from '../media/media.js';
import type { SmsSender } from '../commerce/cod-risk.js';
import type { PushTransport } from '../notifications/push.js';

export interface CreateApiApplicationOptions {
  readonly config: RuntimeConfig;
  readonly logger: Logger;
  readonly databaseHealth?: DatabaseHealthPort;
  readonly identity?: IdentityRuntimeOverrides;
  readonly rateLimiter?: RateLimiterPort;
  readonly catalog?: CatalogRepositoryPort;
  readonly cart?: CartRepositoryPort;
  readonly orders?: OrderRepositoryPort;
  readonly localCheckoutPolicy?: SyntheticCheckoutPolicy;
  readonly liveCheckoutPolicy?: LiveCheckoutPolicy;
  readonly pilotCheckoutPolicy?: PilotCheckoutPolicy;
  readonly sellerLegalRequired?: boolean;
  readonly importShop?: string | null;
  readonly localSessionIssuer?: LocalSessionIssuer;
  readonly passwordIdentity?: PasswordIdentityRepository | true;
  readonly mailer?: Mailer;
  readonly links?: MarketplaceLinks;
  readonly mediaDirectory?: string;
  readonly mediaInDatabase?: boolean;
  readonly couriers?: CourierService;
  readonly deliverySettingsWithoutCheckout?: boolean;
  readonly sms?: SmsSender;
  /** Phone notifications sent by request handlers; defaults to PUSH_GATEWAY_URL. */
  readonly pushTransport?: PushTransport;
  /** Express `trust proxy` value when running behind the release reverse proxy. */
  readonly trustProxy?: string;
}

export async function createApiApplication(
  options: CreateApiApplicationOptions,
): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule.register(options),
    new (await import('@nestjs/platform-express')).ExpressAdapter(),
    {
      bodyParser: false,
      abortOnError: false,
      bufferLogs: false,
      logger: new NestLogger(options.logger),
    },
  );
  if (options.trustProxy !== undefined) {
    (app.getHttpAdapter().getInstance() as express.Express).set('trust proxy', options.trustProxy);
  }
  const metrics = createMetricsRegistry(options.config.serviceName);

  app.use(correlationMiddleware);
  app.use(requestObservabilityMiddleware(options.logger, metrics));
  app.use(
    helmet({
      hsts: false,
      referrerPolicy: { policy: 'no-referrer' },
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    }),
  );
  app.use((_request: express.Request, response: express.Response, next: express.NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    // Also sent by the VPS proxy; set here for hosts without it (e.g. the Vercel test copy).
    response.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    next();
  });
  // Product photo uploads are the only non-JSON bodies the API accepts.
  for (const path of [
    '/api/v1/seller/products/:productId/image',
    '/api/v1/seller/products/:productId/gallery',
    '/api/v1/seller/product-submissions/:submissionId/photos',
    '/api/v1/seller/logo',
    // Staff adding a product's photo from Admin (owner, 2026-12-11).
    '/api/v1/admin/products/:productId/image',
    '/api/v1/admin/products/:productId/gallery',
    // A photo in « Aide Atlas » / « Contactez-nous » (owner, 2026-12-22).
    '/api/v1/seller/team-tickets/:ticketId/photo',
    '/api/v1/admin/team-tickets/:ticketId/photo',
    '/api/v1/contact/:ticketId/photo',
  ]) {
    app.use(
      path,
      express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_IMAGE_BYTES }),
    );
  }
  app.use(express.json({ limit: options.config.requestBodyLimitBytes, strict: true }));
  app.use(cookieParser());
  app.enableCors({
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Accept',
      'Accept-Language',
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      'If-Match',
      'X-Correlation-Id',
    ],
    exposedHeaders: [
      'X-Correlation-Id',
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'Retry-After',
    ],
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      callback(null, origin === undefined || options.config.corsAllowedOrigins.includes(origin));
    },
  });
  // Request bodies, queries and parameters are validated per route with strict zod schemas
  // (unknown fields refused); there are no class-validator DTOs.
  app.useGlobalFilters(app.get(GlobalErrorFilter));

  return app;
}

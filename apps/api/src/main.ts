import { whatsAppFromEnv } from './notifications/whatsapp.js';
import { BILLING, type BillingService } from './billing/billing.js';
import 'reflect-metadata';

import { seedReferenceDeliveryDestinations, type LiveCheckoutPolicy } from '@atlas/commerce';
import { createLogger, loadRuntimeConfig } from '@atlas/platform';
import { Pool } from 'pg';

import { createApiApplication } from './bootstrap/http.js';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from './commerce/order-infrastructure.js';
import { COURIER_SERVICE, type CourierService } from './couriers/courier-service.js';
import { PLATFORM_COURIERS, type PlatformCourierService } from './couriers/platform-couriers.js';
import { ReadinessState } from './health/readiness-state.js';
import { InMemoryRateLimiter } from './rate-limit/in-memory-rate-limiter.js';
import { HttpSmsSender } from './commerce/cod-risk.js';
import { OutboxDispatcher } from './notifications/outbox-dispatcher.js';
import { pushNotifierFromEnv } from './notifications/push.js';
import {
  MARKETPLACE_NOTIFIER,
  type MarketplaceNotifier,
} from './notifications/marketplace-notifier.js';
import { SharedDatabasePool } from './shared-database-pool.js';
import { closeExpiredSupport, PASSWORD_IDENTITY } from './identity/password/auth.controller.js';
import type { PasswordIdentityRepository } from './identity/password/password-identity.js';
import { TEAM_TICKETS, type TeamTickets } from './support/team-tickets.js';

const config = loadRuntimeConfig(process.env);
if (config.identitySecretKey === null) {
  throw new Error('IDENTITY_SECRET_KEY is required (generate with: openssl rand -base64 32)');
}
const logger = createLogger({
  service: config.serviceName,
  environment: config.nodeEnv,
  level: config.logLevel,
});
const trustProxy = process.env['TRUST_PROXY'];
const liveCheckout = process.env['ATLAS_LIVE_CHECKOUT'] === 'true';
let liveCheckoutPolicy: LiveCheckoutPolicy | undefined;
if (liveCheckout) {
  // Idempotent import of the 69-wilaya / 1541-commune reference register used for delivery rates.
  const seedPool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl
      ? { rejectUnauthorized: true, ...(config.databaseCa ? { ca: config.databaseCa } : {}) }
      : false,
    max: 1,
  });
  try {
    await seedReferenceDeliveryDestinations(seedPool, 'live');
  } finally {
    await seedPool.end();
  }
  liveCheckoutPolicy = {
    environment: 'live',
    quoteLifetimeSeconds: 15 * 60,
    acceptanceWindowSeconds: 48 * 60 * 60,
  };
}
const app = await createApiApplication({
  config,
  logger,
  passwordIdentity: true,
  links: {
    sellerWebOrigin: process.env['SELLER_WEB_ORIGIN'] ?? null,
    customerWebOrigin: process.env['CUSTOMER_WEB_ORIGIN'] ?? null,
  },
  mediaDirectory: process.env['MEDIA_DIR'] ?? '/data/media',
  ...(process.env['SMS_GATEWAY_URL']
    ? {
        sms: new HttpSmsSender(
          process.env['SMS_GATEWAY_URL'],
          process.env['SMS_GATEWAY_TOKEN'] ?? null,
        ),
      }
    : {}),
  rateLimiter: new InMemoryRateLimiter(),
  ...(liveCheckoutPolicy === undefined ? {} : { liveCheckoutPolicy }),
  ...(trustProxy === undefined || trustProxy === '' ? {} : { trustProxy }),
});

// Expire orders a seller did not accept in time; releases reserved stock.
let expiryRun: Promise<unknown> | undefined;
const expiryTimer = liveCheckout
  ? setInterval(() => {
      if (expiryRun) return;
      expiryRun = app
        .get<OrderRepositoryPort>(ORDER_REPOSITORY)
        .expireDue()
        .then((count) => {
          if (count > 0) logger.info({ count }, 'expired unaccepted seller orders');
        })
        // Reported deliveries nobody confirmed in 7 days (owner, 2026-12-11).
        .then(() => app.get<OrderRepositoryPort>(ORDER_REPOSITORY).confirmDueDeliveries())
        .then((count) => {
          if (count > 0) logger.info({ count }, 'confirmed reported deliveries');
        })
        .catch(() =>
          logger.warn({ code: 'ORDER_EXPIRY_FAILED' }, 'order expiry failed; will retry'),
        )
        .finally(() => {
          expiryRun = undefined;
        });
    }, 60_000)
  : undefined;
expiryTimer?.unref();
// Courier status of open parcels (each read at most every 30 minutes; shown on the order).
let parcelRun: Promise<unknown> | undefined;
const couriers = app.get<CourierService>(COURIER_SERVICE);
const parcelTimer = setInterval(() => {
  if (parcelRun) return;
  parcelRun = couriers
    .syncStatuses()
    .then(({ read, failed }) => {
      if (failed > 0)
        logger.warn({ code: 'COURIER_STATUS_FAILED', read, failed }, 'courier reads failed');
    })
    .catch(() => logger.warn({ code: 'COURIER_STATUS_FAILED' }, 'courier status sync failed'))
    .finally(() => {
      parcelRun = undefined;
    });
}, 60_000);
parcelTimer.unref();
// Atlas DZ's courier prices: read in short steps (couriers limit how fast they answer).
let priceRun: Promise<unknown> | undefined;
const priceTimer = setInterval(() => {
  if (priceRun) return;
  priceRun = app
    .get<PlatformCourierService>(PLATFORM_COURIERS, { strict: false })
    .step()
    .catch(() => logger.warn({ code: 'COURIER_PRICES_FAILED' }, 'courier price read failed'))
    .finally(() => {
      priceRun = undefined;
    });
}, 60_000);
priceTimer.unref();
// Billing: ends promotions, writes last month's statements, pauses shops with unpaid ones.
let billingRun: Promise<unknown> | undefined;
const billingTimer = setInterval(() => {
  if (billingRun) return;
  billingRun = app
    .get<BillingService>(BILLING)
    .tick()
    .catch(() => logger.warn({ code: 'BILLING_TICK_FAILED' }, 'billing tick failed'))
    .finally(() => {
      billingRun = undefined;
    });
}, 300_000);
billingTimer.unref();
// « Agir comme cette boutique »: sessions past their hour are closed and the shop is told.
let supportRun: Promise<unknown> | undefined;
const supportTimer = setInterval(() => {
  if (supportRun) return;
  let identity: PasswordIdentityRepository;
  try {
    identity = app.get<PasswordIdentityRepository>(PASSWORD_IDENTITY, { strict: false });
  } catch {
    return;
  }
  let tickets: TeamTickets | undefined;
  try {
    tickets = app.get<TeamTickets>(TEAM_TICKETS, { strict: false });
  } catch {
    tickets = undefined;
  }
  supportRun = closeExpiredSupport(identity, tickets)
    .then((count) => {
      if (count > 0) logger.info({ count }, 'closed expired admin support sessions');
    })
    .catch(() => logger.warn({ code: 'SUPPORT_EXPIRY_FAILED' }, 'support expiry failed'))
    .finally(() => {
      supportRun = undefined;
    });
}, 60_000);
supportTimer.unref();
const dispatcher = new OutboxDispatcher(
  app.get(SharedDatabasePool).pool,
  app.get<MarketplaceNotifier>(MARKETPLACE_NOTIFIER),
  logger,
  app.get<OrderRepositoryPort>(ORDER_REPOSITORY),
  pushNotifierFromEnv(app.get(SharedDatabasePool).pool, logger),
  whatsAppFromEnv(app.get(SharedDatabasePool).pool, logger),
);
dispatcher.start();
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    logger.fatal({ signal }, 'second shutdown signal received');
    process.exit(1);
  }

  shuttingDown = true;
  if (expiryTimer) clearInterval(expiryTimer);
  clearInterval(parcelTimer);
  clearInterval(billingTimer);
  await dispatcher.stop();
  app.get(ReadinessState).beginDrain();
  logger.info({ signal }, 'shutdown started');

  const hardDeadline = setTimeout(() => {
    logger.fatal('graceful shutdown deadline exceeded');
    process.exit(1);
  }, 25_000);
  hardDeadline.unref();

  try {
    await expiryRun;
    await parcelRun;
    await app.close();
    logger.info({ signal }, 'shutdown completed');
  } catch {
    logger.fatal({ signal }, 'graceful shutdown failed');
    process.exitCode = 1;
  } finally {
    clearTimeout(hardDeadline);
  }
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void shutdown(signal);
  });
}

await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port, liveCheckout }, 'API listening');

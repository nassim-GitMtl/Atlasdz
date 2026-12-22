import { whatsAppFromEnv } from './notifications/whatsapp.js';
import { BILLING, type BillingService } from './billing/billing.js';
import 'reflect-metadata';

import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { createLogger, loadRuntimeConfig } from '@atlas/platform';

import { createApiApplication } from './bootstrap/http.js';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from './commerce/order-infrastructure.js';
import { COURIER_SERVICE, type CourierService } from './couriers/courier-service.js';
import {
  MARKETPLACE_NOTIFIER,
  type MarketplaceNotifier,
} from './notifications/marketplace-notifier.js';
import { periodicScan } from './notifications/periodic-scan.js';
import { OutboxDispatcher } from './notifications/outbox-dispatcher.js';
import { pushNotifierFromEnv } from './notifications/push.js';
import { InMemoryRateLimiter } from './rate-limit/in-memory-rate-limiter.js';
import { SharedDatabasePool } from './shared-database-pool.js';
import { PLATFORM_COURIERS, type PlatformCourierService } from './couriers/platform-couriers.js';

/**
 * The API as one serverless function (the Vercel test copy). The Nest application is built once
 * per instance and reused; photos are kept in the database (no persistent disk); background work
 * (order emails, seller reminders, expiry of unaccepted orders) runs on POST /internal/tick,
 * which the database's scheduler (pg_cron + pg_net) calls every minute with the CRON_SECRET bearer
 * token. Nothing runs between requests. The VPS keeps using main.ts.
 */
type Handler = (request: IncomingMessage, response: ServerResponse) => void;
interface Ready {
  readonly handle: Handler;
  readonly tick: () => Promise<Record<string, number>>;
}

let ready: Promise<Ready> | undefined;

async function build(): Promise<Ready> {
  const config = loadRuntimeConfig(process.env);
  if (config.identitySecretKey === null) throw new Error('IDENTITY_SECRET_KEY is required');
  const logger = createLogger({
    service: config.serviceName,
    environment: config.nodeEnv,
    level: config.logLevel,
  });
  const trustProxy = process.env['TRUST_PROXY'];
  // Owner decision (2026-12-02): real cash-on-delivery orders on this copy for the trial with
  // friends and colleagues (ATLAS_LIVE_CHECKOUT=true). Otherwise the pilot of test orders.
  const live = process.env['ATLAS_LIVE_CHECKOUT'] === 'true';
  const pilot = !live && process.env['ATLAS_PILOT_CHECKOUT'] === 'true';
  const app = await createApiApplication({
    config,
    logger,
    passwordIdentity: true,
    links: {
      sellerWebOrigin: process.env['SELLER_WEB_ORIGIN'] ?? null,
      customerWebOrigin: process.env['CUSTOMER_WEB_ORIGIN'] ?? null,
    },
    mediaInDatabase: true,
    // Sellers can set delivery rates on this copy. Orders: real cash on delivery when the owner
    // sets ATLAS_LIVE_CHECKOUT=true, a pilot of test orders with ATLAS_PILOT_CHECKOUT=true,
    // otherwise refused. (The launch itself belongs on the server in Algeria: law 18-05.)
    deliverySettingsWithoutCheckout: true,
    ...(live
      ? {
          liveCheckoutPolicy: {
            environment: 'live' as const,
            quoteLifetimeSeconds: 15 * 60,
            acceptanceWindowSeconds: 48 * 60 * 60,
          },
        }
      : {}),
    ...(pilot
      ? {
          pilotCheckoutPolicy: {
            environment: 'pilot' as const,
            quoteLifetimeSeconds: 15 * 60,
            acceptanceWindowSeconds: 24 * 60 * 60,
          },
        }
      : {}),
    rateLimiter: new InMemoryRateLimiter(),
    ...(trustProxy ? { trustProxy } : {}),
  });
  await app.init();
  const orders = app.get<OrderRepositoryPort>(ORDER_REPOSITORY);
  const dispatcher = new OutboxDispatcher(
    app.get(SharedDatabasePool).pool,
    app.get<MarketplaceNotifier>(MARKETPLACE_NOTIFIER),
    logger,
    orders,
    pushNotifierFromEnv(app.get(SharedDatabasePool).pool, logger),
    whatsAppFromEnv(app.get(SharedDatabasePool).pool, logger),
  );
  // Scan for hour-scale reminders less often. Immediate events still drain on every tick.
  const reminders = periodicScan(() => dispatcher.remind(), 5 * 60_000);
  const carts = periodicScan(() => dispatcher.cartReminders(), 5 * 60_000);
  const stock = periodicScan(() => dispatcher.lowStock(), 5 * 60_000);
  // Unanswered orders expire (48 h real, 24 h pilot).
  const couriers = app.get<CourierService>(COURIER_SERVICE);
  return {
    handle: app.getHttpAdapter().getInstance() as Handler,
    tick: async () => ({
      emails: await dispatcher.drain(),
      reminders: await reminders(),
      cartReminders: await carts(),
      lowStock: await stock(),
      staffAlerts: await dispatcher.staffAlerts(),
      expired: live || pilot ? await orders.expireDue() : 0,
      // Reported deliveries nobody confirmed in 7 days (owner, 2026-12-11).
      autoConfirmed: live || pilot ? await orders.confirmDueDeliveries() : 0,
      parcels: (await couriers.syncStatuses()).read,
      // Atlas DZ's courier prices: a few seconds of reading per tick (couriers limit the pace).
      courierPrices: await app
        .get<PlatformCourierService>(PLATFORM_COURIERS, { strict: false })
        .step()
        .then((r) => r.read)
        .catch(() => 0),
      ...(await app.get<BillingService>(BILLING).tick()),
    }),
  };
}

/** The scheduler's token, compared in constant time; at least 32 characters or no tick at all. */
function tickAllowed(request: IncomingMessage): boolean {
  const secret = process.env['CRON_SECRET'] ?? '';
  const given = Buffer.from(request.headers.authorization ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return (
    secret.length >= 32 &&
    request.method === 'POST' &&
    given.length === expected.length &&
    timingSafeEqual(given, expected)
  );
}

const reply = (response: ServerResponse, status: number, body: unknown) => {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json');
  response.setHeader('cache-control', 'no-store');
  response.end(JSON.stringify(body));
};

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  ready ??= build();
  let app: Ready;
  try {
    app = await ready;
  } catch {
    // A failed start (e.g. database unreachable) is retried on the next request.
    ready = undefined;
    reply(response, 503, { code: 'SERVICE_UNAVAILABLE' });
    return;
  }
  if ((request.url ?? '').split('?')[0] === '/internal/tick') {
    // Unknown to anyone without the token: same answer as any missing route.
    if (!tickAllowed(request)) return reply(response, 404, { code: 'RESOURCE_NOT_FOUND' });
    try {
      reply(response, 200, await app.tick());
    } catch {
      reply(response, 500, { code: 'INTERNAL_ERROR' });
    }
    return;
  }
  app.handle(request, response);
}

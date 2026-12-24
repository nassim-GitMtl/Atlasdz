import { WhatsAppNotifier } from '../../src/notifications/whatsapp.js';
import { BILLING, type BillingService } from '../../src/billing/billing.js';
import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import sharp from 'sharp';
import { seedReferenceDeliveryDestinations, type LiveCheckoutPolicy } from '@atlas/commerce';
import { runMigrations } from '@atlas/database';
import { createLogger, loadRuntimeConfig } from '@atlas/platform';
import type { INestApplication } from '@nestjs/common';
import { Client, Pool } from 'pg';
import request from 'supertest';

import { CourierService } from '../../src/couriers/courier-service.js';
import {
  CourierError,
  type CourierAccount,
  type CourierAdapter,
  type CourierParcel,
} from '../../src/couriers/couriers.js';
import { createApiApplication } from '../../src/bootstrap/http.js';
import {
  base32Decode,
  TOTP_PERIOD_SECONDS,
  totpCode,
} from '../../src/identity/password/credential-crypto.js';
import { PasswordIdentityRepository } from '../../src/identity/password/password-identity.js';
import { AuthController } from '../../src/identity/password/auth.controller.js';
import { LogMailer } from '../../src/notifications/mailer.js';
import {
  MARKETPLACE_NOTIFIER,
  type MarketplaceNotifier,
} from '../../src/notifications/marketplace-notifier.js';
import {
  ORDER_REPOSITORY,
  type OrderRepositoryPort,
} from '../../src/commerce/order-infrastructure.js';
import { OutboxDispatcher } from '../../src/notifications/outbox-dispatcher.js';
import { PushNotifier, type PushMessage, type PushResult } from '../../src/notifications/push.js';
import { CustomerInbox } from '../../src/notifications/inbox.js';
import { createLogger as createTestLogger } from '@atlas/platform';

const settle = async (check: () => boolean) => {
  for (let attempt = 0; attempt < 50 && !check(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

const password = 'correct horse battery 42';

describe('LIVE cash-on-delivery marketplace journey', () => {
  // The journey checks the client's confirmation (switched on); one order below runs without it,
  // as on the test copy since 2026-12-20 (ordering is the confirmation).
  const livePolicy: LiveCheckoutPolicy = {
    environment: 'live',
    quoteLifetimeSeconds: 900,
    acceptanceWindowSeconds: 48 * 3600,
    clientConfirmation: true,
  };
  const sourceUrl = process.env['DATABASE_URL'];
  if (sourceUrl === undefined)
    throw new Error('DATABASE_URL is required for API integration tests');
  const databaseName = `atlas_live_checkout_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(sourceUrl);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(sourceUrl);
  testUrl.pathname = `/${databaseName}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  // A fake courier: refuses the api id "refused", records each parcel it is asked to create.
  const courierCalls: { account: CourierAccount; parcel: CourierParcel }[] = [];
  const fakeCourier: CourierAdapter = {
    check: async (account) => {
      if (account.credentials.apiId === 'refused') throw new CourierError('CREDENTIALS_REFUSED');
    },
    create: async (account, parcel) => {
      courierCalls.push({ account, parcel });
      return { tracking: 'yal-TEST1', labelUrl: 'https://yalidine.app/label/yal-TEST1' };
    },
    status: async () => ({ status: 'Sorti en livraison', stage: 'OUT_FOR_DELIVERY', final: false }),
    // Prices in two steps: Alger (three communes listed) and Adrar (not delivered), then Oran.
    rates: async (_account, fromWilaya, pending) =>
      pending === null
        ? {
            fetched: {
              1: { home: null, desk: null, communes: [] },
              16: {
                home: null,
                desk: null,
                communes: [
                  { name: 'Alger Centre', home: 400, desk: 300 },
                  { name: 'Bab Ezzouar', home: 400, desk: 300 },
                  { name: 'Bordj El-Kiffan', home: 500, desk: null },
                ],
              },
            },
            pending: [31],
          }
        : {
            fetched: {
              31: {
                home: null,
                desk: null,
                communes: [{ name: 'Oran', home: 600 + fromWilaya, desk: 400 }],
              },
            },
            pending: [],
          },
    stopDesks: async () => [
      {
        id: '160101',
        name: 'Agence Bab Ezzouar',
        address: 'Cité 5 juillet',
        communeName: 'Bab Ezzouar',
      },
    ],
  };
  let couriers: CourierService;
  let databaseCreated = false;
  let pool: Pool;
  let app: INestApplication;
  let config: ReturnType<typeof loadRuntimeConfig>;
  let identityKey: Buffer;
  let identity: PasswordIdentityRepository;
  let mediaDirectory: string;
  let dispatcher: OutboxDispatcher;
  /** Sends what the API queued (order emails), as the API's background dispatcher does. */
  const flush = async () => {
    while ((await dispatcher.drain()) > 0);
  };
  const mailer = new LogMailer();
  /** Phone notifications handed to the push service; tokens with "gone" are reported removed. */
  const pushes: PushMessage[] = [];
  /** WhatsApp template messages handed to the (fake) Meta transport. */
  const whatsapps: { to: string; template: string; params: readonly string[] }[] = [];
  let failShopWhatsApp = false;
  const pushTransport = {
    send: async (messages: readonly PushMessage[]) => {
      pushes.push(...messages);
      return messages.map((message): PushResult => (message.to.includes('gone') ? 'gone' : 'ok'));
    },
  };
  const texts: { to: string; message: string }[] = [];
  const sms = {
    send: async (to: string, message: string) => {
      texts.push({ to, message });
    },
  };
  const step = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    await runMigrations(testUrl.toString());
    pool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    await seedReferenceDeliveryDestinations(pool, 'live');
    identity = new PasswordIdentityRepository(pool, (identityKey = randomBytes(32)));
    mediaDirectory = await mkdtemp(join(tmpdir(), 'atlas-media-it-'));
    config = loadRuntimeConfig({
      NODE_ENV: 'test',
      SERVICE_NAME: 'atlas-live-checkout-integration',
      HOST: '127.0.0.1',
      PORT: '0',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testUrl.toString(),
      DATABASE_SSL: 'false',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3001',
      // A throwaway key: signs the buyer's order confirmation links in this test.
      IDENTITY_SECRET_KEY: randomBytes(32).toString('base64'),
    });
    app = await createApiApplication({
      config,
      logger: createLogger({ service: config.serviceName, environment: 'test', level: 'silent' }),
      passwordIdentity: identity,
      mediaDirectory,
      mailer,
      sms,
      pushTransport,
      couriers: (couriers = new CourierService(pool, randomBytes(32), () => fakeCourier)),
      links: {
        sellerWebOrigin: 'https://seller.example.dz',
        customerWebOrigin: 'http://localhost:3001',
      },
      liveCheckoutPolicy: livePolicy,
      // This journey checks the seller legal identity tools (switched on); the pilot API below
      // runs with the default (off).
      sellerLegalRequired: true,
      rateLimiter: {
        consume: async () => ({
          allowed: true,
          limit: 1000,
          remaining: 999,
          resetAfterSeconds: 60,
        }),
      },
    });
    await app.init();
    dispatcher = new OutboxDispatcher(
      pool,
      app.get<MarketplaceNotifier>(MARKETPLACE_NOTIFIER),
      createTestLogger({ service: 'outbox-test', environment: 'test', level: 'silent' }),
      app.get<OrderRepositoryPort>(ORDER_REPOSITORY),
      new PushNotifier(
        pool,
        pushTransport,
        createTestLogger({ service: 'push-test', environment: 'test', level: 'silent' }),
      ),
      new WhatsAppNotifier(
        pool,
        async (message) => {
          if (failShopWhatsApp && message.template === 'atlas_new_order')
            throw new Error('Synthetic WhatsApp outage');
          whatsapps.push(message);
          return `wamid.test.${whatsapps.length}`;
        },
        'https://shop.example.dz',
        createTestLogger({ service: 'whatsapp-test', environment: 'test', level: 'silent' }),
      ),
    );
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    if (databaseCreated) await admin.query(`DROP DATABASE "${databaseName}"`);
    if (mediaDirectory) await rm(mediaDirectory, { recursive: true, force: true });
    await admin.end();
  });

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  /** Enroll TOTP and return an MFA session; each call uses a fresh time step (no replay). */
  const secrets = new Map<string, ReturnType<typeof base32Decode>>();
  async function mfaLogin(email: string): Promise<string> {
    let enrollment = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    // A shop owner also has its client account (owner, 2026-12-21): sign in to the shop space.
    const work =
      enrollment.body.status === 'SPACE_REQUIRED'
        ? (enrollment.body.spaces as string[]).find((space) => space !== 'customer')
        : undefined;
    if (work)
      enrollment = await http()
        .post('/api/v1/auth/login')
        .send({ email, password, space: work })
        .expect(200);
    const secret = base32Decode(enrollment.body.secret as string);
    secrets.set(email, secret);
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email, password, totpCode: totpCode(secret, step), ...(work ? { space: work } : {}) })
      .expect(200);
    return login.body.accessToken as string;
  }

  it('runs registration → approvals → COD order → seller delivery → customer confirmation', async () => {
    // Seller onboarding and staff approval.
    // Short sign-up (owner, 2026-12-11): e-mail, password and shop name only. The legal
    // identity (law 18-05) and the presentation come next; staff approve only then.
    const legal = {
      legalName: 'Ahmed Benali',
      registerKind: 'ARTISAN',
      registerNumber: '13/AR-0012345',
      taxId: '197813010012345',
      address: '5 rue de la Paix, Tlemcen',
      phone: '+213550000002',
      email: 'contact@boutique.example.dz',
    };
    const presentation = {
      name: 'Boutique Tlemcen',
      description: {
        fr: 'Artisanat de Tlemcen — produits choisis, emballés avec soin.',
        ar: 'صناعة تقليدية من تلمسان — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
      },
    };
    await http()
      .post('/api/v1/auth/register/seller')
      .send({
        email: 'boutique@example.dz',
        password,
        storeName: 'Boutique Tlemcen',
        phone: '0555 12 34 56',
        legal: { ...legal, taxId: '12AB' },
      })
      .expect(422);
    await http()
      .post('/api/v1/auth/register/seller')
      .send({ email: 'boutique@example.dz', password, storeName: 'Boutique Tlemcen' })
      // A shop phone is required at sign-up (owner, 2026-12-12).
      .expect(422);
    await http()
      .post('/api/v1/auth/register/seller')
      .send({
        email: 'boutique@example.dz',
        password,
        storeName: 'Boutique Tlemcen',
        phone: '021 23 45',
      })
      .expect(422);
    await http()
      .post('/api/v1/auth/register/seller')
      .send({
        email: 'boutique@example.dz',
        password,
        storeName: 'Boutique Tlemcen',
        phone: '0555 12 34 56',
      })
      .expect(201);
    await identity.createStaff('ops@example.dz', password);
    const seller = await mfaLogin('boutique@example.dz');
    const staff = await mfaLogin('ops@example.dz');
    const account = await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200);
    const approve = () =>
      http()
        .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
        .set(bearer(staff))
        .send({ decision: 'APPROVE', checks: { register: true, taxId: true } });
    // Nothing filled in yet: approval waits for the legal identity.
    await approve().expect(422);
    await http()
      .post('/api/v1/seller/account/legal')
      .set(bearer(seller))
      .send({ ...legal, phone: 'x' })
      .expect(422);
    await http().post('/api/v1/seller/account/legal').set(bearer(seller)).send(legal).expect(200);
    assert.deepEqual(
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body.legal,
      legal,
    );
    // Still no presentation: approval refused until it is written.
    await approve().expect(422);
    // A shop waiting for approval saves its presentation directly (not public yet).
    await http()
      .post('/api/v1/seller/profile')
      .set(bearer(seller))
      .send({ name: presentation.name, description: { fr: 'Court', ar: 'قصير' } })
      .expect(422);
    const saved = await http()
      .post('/api/v1/seller/profile')
      .set(bearer(seller))
      .send(presentation)
      .expect(200);
    assert.equal(saved.body.pending, null);
    assert.equal(saved.body.current.description.fr, presentation.description.fr);
    // The seller corrects its address; buyers see the update once the store is approved.
    const corrected = { ...legal, address: '7 boulevard Colonel Lotfi, Tlemcen' };
    await http()
      .post('/api/v1/seller/account/legal')
      .set(bearer(seller))
      .send(corrected)
      .expect(200);
    assert.equal(
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body.legal
        .address,
      corrected.address,
    );
    await approve().expect(200);

    // Product proposal on a real launch category, approved by staff.
    const categories = await http()
      .get('/api/v1/seller/products/categories')
      .set(bearer(seller))
      .expect(200);
    const category = categories.body.items.find(
      (item: { slug: string }) => item.slug === 'artisanat',
    );
    assert.ok(category, 'starter launch category exists');
    const submission = await http()
      .post('/api/v1/seller/products')
      .set(bearer(seller))
      .send({
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Plateau en cuivre', ar: 'صينية نحاسية' },
        description: {
          fr: 'Fait main à Tlemcen. Plateau rond en cuivre martelé, 40 cm, poignées en laiton, à poser au salon.',
          ar: 'مصنوعة يدويًا في تلمسان. صينية دائرية من النحاس المطروق بقطر 40 سم ومقابض نحاسية، للزينة في الصالون.',
        },
        specs: [
          { key: 'brand', value: 'Sans marque' },
          { key: 'model', value: 'Plateau 40 cm' },
          { key: 'material', value: 'Cuivre martelé' },
          { key: 'dimensions', value: '40 cm de diamètre' },
        ],
      })
      .expect(201);
    assert.deepEqual(submission.body.specs, [
      { key: 'brand', value: 'Sans marque' },
      { key: 'model', value: 'Plateau 40 cm' },
      { key: 'material', value: 'Cuivre martelé' },
      { key: 'dimensions', value: '40 cm de diamètre' },
    ]);
    // Characteristics use known keys, once each, on one line of plain text.
    for (const specs of [
      [{ key: 'colour', value: 'Rouge' }],
      [
        { key: 'color', value: 'Rouge' },
        { key: 'color', value: 'Bleu' },
      ],
      [{ key: 'brand', value: 'Atlas\nInjected' }],
      [{ key: 'brand', value: 'x'.repeat(121) }],
    ]) {
      const refused = await http()
        .post('/api/v1/seller/products')
        .set(bearer(seller))
        .send({
          requestId: randomUUID(),
          categoryId: category.id,
          title: { fr: 'Plateau', ar: 'صينية' },
          description: { fr: 'Texte.', ar: 'نص.' },
          specs,
        });
      assert.ok([400, 422].includes(refused.status), `specs ${JSON.stringify(specs)} refused`);
    }
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    // A new product is approved only once its proposal has a photo.
    const approveFirst = () =>
      http()
        .post(`/api/v1/admin/products/${submission.body.id}/review`)
        .set(bearer(staff))
        .send({ decision: 'APPROVED', expectedVersion: submission.body.rowVersion });
    const noPhoto = await approveFirst().expect(422);
    assert.equal(noPhoto.body.code, 'PRODUCT_PHOTO_REQUIRED');
    await http()
      .post(`/api/v1/seller/product-submissions/${submission.body.id}/photos`)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    const reviewed = await approveFirst().expect((response) =>
      assert.ok([200, 201].includes(response.status)),
    );
    const productId = reviewed.body.productId as string;
    // The shop's product list holds its own products only (here: the one it proposed).
    const shopProducts = await http()
      .get('/api/v1/seller/products/catalog')
      .set(bearer(seller))
      .expect(200);
    assert.deepEqual(
      shopProducts.body.items.map((p: { id: string }) => p.id),
      [productId],
    );
    assert.ok(productId);

    // Product photo: magic bytes are checked, then served publicly from /media.
    await http()
      .post(`/api/v1/seller/products/${productId}/image`)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<svg onload=alert(1)>'))
      .expect(415);
    const photo = await http()
      .post(`/api/v1/seller/products/${productId}/image`)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    // Uploads are re-encoded to metadata-free WebP.
    assert.match(photo.body.imageUrl, /^\/media\/[0-9a-f-]{36}\.webp$/);
    const served = await http().get(photo.body.imageUrl).expect(200);
    assert.equal(served.headers['content-type'], 'image/webp');
    assert.equal((served.body as Buffer).subarray(8, 12).toString('latin1'), 'WEBP');
    // A 640 px variant is stored for cards and thumbnails.
    const variant = (url: string) => url.replace('.webp', '-640.webp');
    await http().get(variant(photo.body.imageUrl)).expect(200).expect('content-type', 'image/webp');
    // Phones get a 1080 px copy, made on first request and kept.
    const phone = (url: string) => url.replace('.webp', '-1080.webp');
    for (let i = 0; i < 2; i++)
      await http()
        .get(phone(photo.body.imageUrl))
        .expect(200)
        .expect('content-type', 'image/webp')
        .expect('cache-control', 'public, max-age=31536000, s-maxage=86400, immutable');
    await http().get(`/media/${randomUUID()}-1080.webp`).expect(404);
    // Thumbnails get a 320 px copy, smaller than the 640 px one.
    const thumb = await http()
      .get(photo.body.imageUrl.replace('.webp', '-320.webp'))
      .expect(200)
      .expect('content-type', 'image/webp');
    const small = await http().get(variant(photo.body.imageUrl)).expect(200);
    assert.ok((thumb.body as Buffer).length <= (small.body as Buffer).length);
    // Link previews get a JPEG copy (WhatsApp and Facebook do not all read WebP).
    const shared = await http()
      .get(photo.body.imageUrl.replace('.webp', '-share.jpg'))
      .expect(200)
      .expect('content-type', 'image/jpeg');
    assert.equal((shared.body as Buffer).subarray(0, 2).toString('hex'), 'ffd8');
    await http().get(`/media/${randomUUID()}-share.jpg`).expect(404);
    await http().get(`/media/../etc-share.jpg`).expect(404);

    // Photos on a new proposal: staff see them before approving; approval makes them the
    // product's cover and gallery (same files).
    const proposal = await http()
      .post('/api/v1/seller/products')
      .set(bearer(seller))
      .send({
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Plateau gravé', ar: 'صينية منقوشة' },
        description: {
          fr: 'Avec photos. Fait main à Tlemcen. Plateau rond en cuivre martelé, 40 cm, poignées en laiton, à poser au salon.',
          ar: 'بالصور. مصنوعة يدويًا في تلمسان. صينية دائرية من النحاس المطروق بقطر 40 سم ومقابض نحاسية، للزينة في الصالون.',
        },
        specs: [
          { key: 'brand', value: 'Sans marque' },
          { key: 'model', value: 'Plateau gravé' },
        ],
      });
    assert.ok([200, 201].includes(proposal.status));
    const proposalPhotos = `/api/v1/seller/product-submissions/${proposal.body.id}/photos`;
    const upload = () =>
      http().post(proposalPhotos).set(bearer(seller)).set('Content-Type', 'image/png');
    await http().post(proposalPhotos).set('Content-Type', 'image/png').send(png).expect(401);
    await upload().send(Buffer.from('<svg onload=alert(1)>')).expect(415);
    // At most 2 photos per proposal, each stored under 2 megapixels.
    const cover = await upload().send(png).expect(201);
    const dropped = await upload().send(png).expect(201);
    const third = await upload().send(png).expect(409);
    assert.equal(third.body.code, 'PROPOSAL_PHOTO_LIMIT_REACHED');
    assert.match(cover.body.photo.url, /^\/media\/[0-9a-f-]{36}\.webp$/);
    await http()
      .post(`${proposalPhotos}/${dropped.body.photo.id}/remove`)
      .set(bearer(seller))
      .send({})
      .expect(200);
    const big = await sharp({
      create: { width: 2000, height: 2000, channels: 3, background: '#b5523b' },
    })
      .png()
      .toBuffer();
    const extra = await upload().send(big).expect(201);
    const stored = await sharp(
      (await http().get(extra.body.photo.url).expect(200)).body as Buffer,
    ).metadata();
    assert.ok((stored.width ?? 0) * (stored.height ?? 0) < 2_000_000, `${stored.width}px`);
    assert.equal(stored.width, stored.height);
    await http().get(dropped.body.photo.url).expect(404);
    await http()
      .post(`${proposalPhotos}/${dropped.body.photo.id}/remove`)
      .set(bearer(seller))
      .send({})
      .expect(404);
    const ownSubmissions = async () =>
      (await http().get('/api/v1/seller/products').set(bearer(seller)).expect(200)).body.items;
    const pendingProposal = (await ownSubmissions()).find(
      (item: { id: string }) => item.id === proposal.body.id,
    );
    assert.deepEqual(
      pendingProposal.proposalPhotos.map((photo: { id: string }) => photo.id),
      [cover.body.photo.id, extra.body.photo.id],
    );
    const adopted = await http()
      .post(`/api/v1/admin/products/${proposal.body.id}/review`)
      .set(bearer(staff))
      .send({ decision: 'APPROVED', expectedVersion: proposal.body.rowVersion });
    assert.ok([200, 201].includes(adopted.status));
    const adoptedProduct = (await ownSubmissions()).find(
      (item: { productId: string | null }) => item.productId === adopted.body.productId,
    );
    assert.equal(adoptedProduct.imageUrl, cover.body.photo.url);
    assert.deepEqual(
      adoptedProduct.gallery.map((photo: { url: string }) => photo.url),
      [extra.body.photo.url],
    );
    assert.equal(adoptedProduct.proposalPhotos, undefined);
    await http().get(cover.body.photo.url).expect(200);
    // Once approved, the proposal takes no more photos (the product's own photo tools apply).
    await upload().send(png).expect(404);
    // Photos stored before variants existed are served at full size for the variant name.
    const legacy = randomUUID();
    await writeFile(join(mediaDirectory, `${legacy}.webp`), served.body as Buffer);
    await http().get(`/media/${legacy}-640.webp`).expect(200);
    // Replacing a photo deletes the previous files (no lingering copies after a change).
    const replaced = await http()
      .post(`/api/v1/seller/products/${productId}/image`)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    await http().get(photo.body.imageUrl).expect(404).expect('cache-control', 'no-store');
    await http().get(variant(photo.body.imageUrl)).expect(404);
    await http().get(phone(photo.body.imageUrl)).expect(404);
    await http().get(photo.body.imageUrl.replace('.webp', '-320.webp')).expect(404);
    await http().get(replaced.body.imageUrl).expect(200);
    // Removing a photo deletes both sizes for good.
    await http()
      .post(`/api/v1/seller/products/${productId}/image/remove`)
      .set(bearer(seller))
      .expect(200);
    await http().get(replaced.body.imageUrl).expect(404);
    await http().get(variant(replaced.body.imageUrl)).expect(404);
    await http()
      .post(`/api/v1/seller/products/${productId}/image/remove`)
      .set(bearer(seller))
      .expect(404);
    const photoAgain = await http()
      .post(`/api/v1/seller/products/${productId}/image`)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    await http().get('/media/..%2Fetc%2Fpasswd').expect(404);
    await http()
      .post(`/api/v1/seller/products/${productId}/image`)
      .set(bearer(staff))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(403);

    // Offer, staff approval and a wilaya-scoped delivery rate.
    const offer = await http()
      .post('/api/v1/seller/offers')
      .set(bearer(seller))
      .send({
        productId,
        priceMinor: 450000,
        availableQuantity: 3,
        handlingDays: 2,
        deliveryFeeMinor: 0,
      })
      .expect(201);
    // Staff refuses with a reason; the seller is emailed, sees it, edits and resubmits.
    await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/reject`)
      .set(bearer(staff))
      .send({ reason: 'x' })
      .expect(422);
    await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/reject`)
      .set(bearer(seller))
      .send({ reason: 'Photo et prix incohérents.' })
      .expect(403);
    const refused = await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/reject`)
      .set(bearer(staff))
      .send({ reason: 'Prix incohérent avec la description.' })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    assert.equal(refused.body.status, 'REJECTED');
    assert.equal(refused.body.rejectionReason, 'Prix incohérent avec la description.');
    await flush();
    assert.ok(
      mailer.sent.some(
        (mail) =>
          mail.to === 'boutique@example.dz' &&
          /Offre non validée/.test(mail.subject) &&
          /Prix incohérent/.test(mail.text),
      ),
    );
    const resubmitted = await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .send({
        priceMinor: 450000,
        availableQuantity: 3,
        handlingDays: 2,
        expectedVersion: refused.body.rowVersion,
      })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    assert.equal(resubmitted.body.status, 'PENDING_REVIEW');
    assert.equal(resubmitted.body.rejectionReason, null);
    await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/approve`)
      .set(bearer(staff))
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    await flush();
    assert.ok(
      mailer.sent.some(
        (mail) =>
          mail.to === 'boutique@example.dz' && /Votre offre est en ligne/.test(mail.subject),
      ),
    );
    // Seller promotion: shoppers see the promotional price and the real regular price.
    const productSlug = (await http().get('/api/v1/catalog/products').expect(200)).body.items[0]
      .slug as string;
    const current = await http()
      .get(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .expect(200);
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const base = { priceMinor: 450000, availableQuantity: 3, handlingDays: 2 };
    await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .send({
        ...base,
        expectedVersion: current.body.rowVersion,
        promotion: { priceMinor: 460000, startsAt, endsAt },
      })
      .expect(422);
    const promoted = await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .send({
        ...base,
        expectedVersion: current.body.rowVersion,
        promotion: { priceMinor: 400000, startsAt, endsAt },
      })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    assert.equal(promoted.body.status, 'APPROVED');
    assert.equal(promoted.body.promotion.priceMinor, 400000);
    const onSale = await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);
    assert.equal(onSale.body.offers[0].priceMinor, 400000);
    assert.equal(onSale.body.offers[0].regularPriceMinor, 450000);
    assert.equal(Date.parse(onSale.body.offers[0].promotionEndsAt), Date.parse(endsAt));
    // Flash sales (owner, 2026-12-18): only a promotion ending within 48 hours is listed.
    const notFlash = await http().get('/api/v1/catalog/products?flash=true').expect(200);
    assert.ok(!notFlash.body.items.some((item: { slug: string }) => item.slug === productSlug));
    const flashed = await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .send({
        ...base,
        expectedVersion: promoted.body.rowVersion,
        promotion: {
          priceMinor: 400000,
          startsAt,
          endsAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
        },
      })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    const flashList = await http().get('/api/v1/catalog/products?flash=true').expect(200);
    assert.ok(flashList.body.items.some((item: { slug: string }) => item.slug === productSlug));
    const ended = await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .send({ ...base, expectedVersion: flashed.body.rowVersion, promotion: null })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    assert.equal(ended.body.promotion, null);
    const regular = await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);
    assert.equal(regular.body.offers[0].priceMinor, 450000);
    assert.equal(regular.body.offers[0].regularPriceMinor ?? null, null);
    const destinations = await http()
      .get('/api/v1/delivery/destinations')
      .set(bearer(seller))
      .expect(200);
    assert.equal(destinations.body.items.length, 1541);
    const listed = await http().get('/api/v1/catalog/products').expect(200);
    assert.equal(listed.body.items[0]?.imageUrl, photoAgain.body.imageUrl);
    const searched = await http().get('/api/v1/catalog/products?query=Tlemcen').expect(200);
    assert.equal(searched.body.items.length, 1, 'search matches product descriptions');
    const destination = destinations.body.items[0];
    // Shops start with the default delivery grid (owner, 2026-12-11): change its price.
    const defaultRate = (
      await http().get('/api/v1/seller/delivery').set(bearer(seller)).expect(200)
    ).body.items.find(
      (rate: { destination: { id: string }; version: number }) =>
        rate.destination.id === destination.id,
    );
    const rateBase: number = defaultRate?.version ?? 0;
    await http()
      .post(`/api/v1/seller/delivery/${destination.id}`)
      .set(bearer(seller))
      .send({
        expectedVersion: rateBase,
        enabled: true,
        shippingFeeMinor: 60000,
        codCollector: 'SELLER_COURIER',
      })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    // Shoppers see the fee (or that the seller does not deliver) before checkout, unsigned.
    const sellerId = account.body.sellerId as string;
    const fees = await http()
      .get(`/api/v1/delivery/fees?destinationId=${destination.id}&sellerIds=${sellerId}`)
      .expect(200);
    assert.deepEqual(fees.body.items, [
      { sellerId, available: true, shippingFeeMinor: 60000, deliveryDays: null },
    ]);
    // The seller states a delivery time; an inverted range is refused, omitting it keeps it.
    const rate = async (body: Record<string, unknown>) =>
      http()
        .post(`/api/v1/seller/delivery/${destination.id}`)
        .set(bearer(seller))
        .send({
          enabled: true,
          shippingFeeMinor: 60000,
          codCollector: 'SELLER_COURIER',
          ...body,
        });
    assert.equal(
      (await rate({ expectedVersion: rateBase + 1, deliveryDays: { min: 4, max: 2 } })).status,
      422,
    );
    const timed = await rate({ expectedVersion: rateBase + 1, deliveryDays: { min: 2, max: 4 } });
    assert.ok([200, 201].includes(timed.status));
    assert.deepEqual(timed.body.deliveryDays, { min: 2, max: 4 });
    const kept = await rate({
      expectedVersion: rateBase + 2,
      shippingFeeMinor: 60000,
      enabled: true,
    });
    assert.deepEqual(kept.body.deliveryDays, { min: 2, max: 4 });
    const timedFees = await http()
      .get(`/api/v1/delivery/fees?destinationId=${destination.id}&sellerIds=${sellerId}`)
      .expect(200);
    assert.deepEqual(timedFees.body.items[0].deliveryDays, { min: 2, max: 4 });
    // Illizi (33) is not on the default grid (owner, 2026-12-11): not delivered by default.
    const elsewhere = destinations.body.items.find(
      (item: { id: string; wilaya?: { id: string; code: string } }) =>
        item.id !== destination.id && item.wilaya?.code === '33',
    );
    const none = await http()
      .get(`/api/v1/delivery/fees?destinationId=${elsewhere.id}&sellerIds=${sellerId}`)
      .expect(200);
    assert.deepEqual(none.body.items, [{ sellerId, available: false, shippingFeeMinor: null }]);
    await http().get(`/api/v1/delivery/fees?destinationId=${destination.id}`).expect(422);
    // Browsing can keep only products a seller delivers to the shopper's commune.
    const deliverable = async (id: string) =>
      (await http().get(`/api/v1/catalog/products?deliversTo=${id}`).expect(200)).body.items.map(
        (item: { slug: string }) => item.slug,
      );
    assert.ok((await deliverable(destination.id)).includes(productSlug));
    assert.ok(!(await deliverable(elsewhere.id)).includes(productSlug));
    await http().get('/api/v1/catalog/products?deliversTo=not-a-uuid').expect(422);
    // « Près de chez vous » (owner, 2026-12-19): free shipping to the wilaya, or a local shop.
    const near = async (kind: string) =>
      (
        await http()
          .get(`/api/v1/catalog/products?deliversTo=${destination.id}&near=${kind}`)
          .expect(200)
      ).body.items.map((item: { slug: string }) => item.slug);
    await http().get('/api/v1/catalog/products?near=LOCAL_SHOPS').expect(422);
    await http()
      .get(`/api/v1/catalog/products?deliversTo=${destination.id}&near=ELSEWHERE`)
      .expect(422);
    assert.ok(!(await near('LOCAL_SHOPS')).includes(productSlug));
    assert.ok(!(await near('FREE_SHIPPING')).includes(productSlug));
    await pool.query('UPDATE sellers.sellers SET pickup_commune_id = $1 WHERE id = $2', [
      destination.id,
      sellerId,
    ]);
    assert.ok((await near('LOCAL_SHOPS')).includes(productSlug));
    await pool.query('UPDATE sellers.sellers SET pickup_commune_id = NULL WHERE id = $1', [
      sellerId,
    ]);
    const freeShipping = (minSubtotalMinor: number, enabled = true) =>
      http()
        .post('/api/v1/seller/delivery/free-shipping')
        .set(bearer(seller))
        .send({ enabled, minSubtotalMinor, modes: 'BOTH', wilayaIds: [] })
        .expect(200);
    await freeShipping(0);
    assert.ok((await near('FREE_SHIPPING')).includes(productSlug));
    // Free only from more than this item costs: not « gratuite » for one item.
    await freeShipping(100_000_000);
    assert.ok(!(await near('FREE_SHIPPING')).includes(productSlug));
    await freeShipping(0, false);

    // Customer registers, fills the cart and places a cash-on-delivery order.
    await http()
      .post('/api/v1/auth/register/customer')
      .send({
        email: 'client@example.dz',
        password,
        origin: 'http://localhost:3001',
        acceptedTerms: true,
      })
      .expect(201);
    const customer = (
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'client@example.dz', password })
        .expect(200)
    ).body.accessToken as string;

    // Phone accounts (owner, 2026-12-18): sign up and sign in with a mobile, any usual format.
    const byPhone = { phone: '0661 23 45 67', password, acceptedTerms: true };
    await http().post('/api/v1/auth/register/customer').send(byPhone).expect(201);
    await http().post('/api/v1/auth/register/customer').send(byPhone).expect(409);
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ ...byPhone, phone: '0212345678' })
      .expect(422);
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ ...byPhone, email: 'both@example.dz' })
      .expect(422);
    const phoneSession = (
      await http().post('/api/v1/auth/login').send({ phone: '+213661234567', password }).expect(200)
    ).body.accessToken as string;
    assert.equal(
      (await http().get('/api/v1/account').set(bearer(phoneSession)).expect(200)).body.email,
      '213661234567@phone.atlas-dz.invalid',
    );
    await http()
      .post('/api/v1/auth/login')
      .send({ phone: '0661234567', password: `${password}x` })
      .expect(401);

    // Stay signed in (owner, 2026-12-18): a session a day old or more is swapped for a new one.
    const renew = (token: string) =>
      http().post('/api/v1/auth/session/renew').set(bearer(token)).send({});
    assert.equal((await renew(phoneSession).expect(200)).body.status, 'UNCHANGED');
    const aging = await pool.connect();
    try {
      // Test only: lifetimes are immutable, so age the sign-in with the guards off.
      await aging.query('BEGIN');
      await aging.query('SET LOCAL session_replication_role = replica');
      await aging.query(
        `UPDATE identity.session_families SET created_at = created_at - interval '2 days'
         WHERE id IN (SELECT family_id FROM identity.sessions s
           JOIN identity.password_credentials c ON c.user_id = s.user_id
           WHERE c.email = '213661234567@phone.atlas-dz.invalid')`,
      );
      await aging.query(
        `UPDATE identity.sessions SET issued_at = issued_at - interval '2 days'
         WHERE user_id = (SELECT user_id FROM identity.password_credentials
           WHERE email = '213661234567@phone.atlas-dz.invalid')`,
      );
      await aging.query('COMMIT');
    } finally {
      aging.release();
    }
    const fresh = (await renew(phoneSession).expect(200)).body as {
      status: string;
      accessToken: string;
      expiresAt: string;
    };
    assert.equal(fresh.status, 'RENEWED');
    assert.ok(new Date(fresh.expiresAt).getTime() > Date.now() + 29 * 86_400_000);
    await http().get('/api/v1/account').set(bearer(fresh.accessToken)).expect(200);
    await http().get('/api/v1/account').set(bearer(phoneSession)).expect(401);
    assert.equal((await renew(fresh.accessToken).expect(200)).body.status, 'UNCHANGED');

    // "Tell me when it is back": only for a sold-out product; one email when it is restocked.
    const stockOf = async () =>
      (await http().get(`/api/v1/seller/offers/${offer.body.id}`).set(bearer(seller)).expect(200))
        .body as {
        rowVersion: number;
        availableQuantity: number;
        priceMinor: number;
        handlingDays: number;
      };
    const restock = async (availableQuantity: number) => {
      const now = await stockOf();
      await http()
        .post(`/api/v1/seller/offers/${offer.body.id}`)
        .set(bearer(seller))
        .send({
          priceMinor: now.priceMinor,
          availableQuantity,
          handlingDays: now.handlingDays,
          expectedVersion: now.rowVersion,
        })
        .expect((response) => assert.ok([200, 201].includes(response.status)));
    };
    const alert = `/api/v1/stock-alerts/${productSlug}`;
    await http().post(alert).set(bearer(customer)).expect(409);
    const stockBefore = (await stockOf()).availableQuantity;
    await restock(0);
    await http().post(alert).set(bearer(seller)).expect(403);
    await http().post('/api/v1/stock-alerts/no-such-product').set(bearer(customer)).expect(404);
    await http().post(alert).set(bearer(customer)).expect(201);
    await http().post(alert).set(bearer(customer)).expect(201);
    assert.equal((await http().get(alert).set(bearer(customer)).expect(200)).body.waiting, true);
    // The seller sees how many customers wait (a count only).
    const waitingFor = async () =>
      (await http().get('/api/v1/seller/offers').set(bearer(seller)).expect(200)).body.items.find(
        (item: { id: string }) => item.id === offer.body.id,
      ).waitingCustomers as number;
    assert.equal(await waitingFor(), 1);
    const waitingList = await http().get('/api/v1/stock-alerts').set(bearer(customer)).expect(200);
    assert.deepEqual(
      waitingList.body.items.map((item: { slug: string }) => item.slug),
      [productSlug],
    );
    const backMails = () =>
      mailer.sent.filter(
        (mail) => mail.to === 'client@example.dz' && /De retour en stock/.test(mail.subject),
      );
    // A price change while still sold out sends nothing.
    await flush();
    assert.equal(backMails().length, 0);
    await restock(stockBefore);
    await flush();
    assert.equal(backMails().length, 1);
    assert.match(backMails()[0]?.text ?? '', new RegExp(`/product/${productSlug}\\?lang=fr`));
    assert.equal((await http().get(alert).set(bearer(customer)).expect(200)).body.waiting, false);
    assert.equal(await waitingFor(), 0);
    // Later changes do not repeat the email; a removed alert is gone.
    await restock(stockBefore);
    await flush();
    assert.equal(backMails().length, 1);
    await http().delete(alert).set(bearer(customer)).expect(200);

    // Holiday mode: the seller's offers disappear until the date, then come back on their own.
    const sellerSlug = (await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200))
      .body.offers[0].seller.slug as string;
    const holiday = (until: string | null, token = seller) =>
      http().post('/api/v1/seller/account/holiday').set(bearer(token)).send({ until });
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    await holiday(inDays(2), staff).expect(403);
    await holiday(new Date(Date.now() - 60_000).toISOString()).expect(422);
    await holiday(inDays(61)).expect(422);
    await holiday(inDays(2)).expect(200);
    const away = await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200);
    assert.ok(away.body.holidayUntil);
    await http().get(`/api/v1/catalog/products/${productSlug}`).expect(404);
    const store = await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200);
    assert.ok(store.body.holidayUntil);
    assert.equal(store.body.legal.registerNumber, '13/AR-0012345');
    assert.equal(store.body.legal.address, '7 boulevard Colonel Lotfi, Tlemcen');
    const emptyCart = await http().get('/api/v1/cart').set(bearer(customer)).expect(200);
    const awayCart = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(customer))
      .send({ quantity: 1, expectedVersion: emptyCart.body.version });
    assert.ok([404, 409, 422].includes(awayCart.status), `cart refused (${awayCart.status})`);
    await holiday(null).expect(200);
    await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);
    assert.equal(
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body
        .holidayUntil,
      null,
    );

    // The shop's WhatsApp (owner, 2026-12-11): set by the owner, shown on the shop and offers.
    const whatsapp = (phone: unknown, token = seller) =>
      http().post('/api/v1/seller/account/whatsapp').set(bearer(token)).send({ phone });
    await whatsapp('0555123456', staff).expect(403);
    await whatsapp('021234567').expect(422);
    await whatsapp('+33612345678').expect(422);
    assert.equal((await whatsapp('0555 12 34 56').expect(200)).body.whatsapp, '213555123456');
    assert.equal(
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body.whatsapp,
      '213555123456',
    );
    assert.equal(
      (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.whatsapp,
      '213555123456',
    );
    assert.equal(
      (await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200)).body.offers[0]
        .seller.whatsapp,
      '213555123456',
    );
    await whatsapp(null).expect(200);
    assert.equal(
      (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.whatsapp,
      null,
    );

    // Verified badge: approval recorded the register and NIF check, shown on the store and its
    // offers. A change of declared identity hides it until staff check again; staff can remove it.
    const storeBadge = async () =>
      (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.verifiedAt as
        string | undefined;
    const approvedBadge = await storeBadge();
    assert.ok(approvedBadge, 'approval records the register and NIF check');
    assert.equal(
      (await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200)).body.offers[0]
        .seller.verifiedAt,
      approvedBadge,
    );
    const verifyUrl = `/api/v1/admin/sellers/${account.body.sellerId}/verification`;
    const checked = { checks: { register: true, taxId: true } };
    await http().post(verifyUrl).set(bearer(seller)).send(checked).expect(403);
    await http()
      .post(verifyUrl)
      .set(bearer(staff))
      .send({ checks: { register: true } })
      .expect(422);
    const setLegal = (taxId: string) =>
      http()
        .post('/api/v1/seller/account/legal')
        .set(bearer(seller))
        .send({ ...corrected, taxId })
        .expect(200);
    const ownView = async () =>
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body
        .verification as { verifiedAt: string; current: boolean } | null;
    assert.equal((await ownView())?.current, true);
    await setLegal('197813010099999');
    assert.equal(await storeBadge(), undefined, 'a new NIF needs a new check');
    assert.equal((await ownView())?.current, false, 'the seller sees the badge is hidden');
    const outdated = await http()
      .get(`/api/v1/admin/sellers/${account.body.sellerId}/detail`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(outdated.body.seller.verification.current, false);
    assert.equal(outdated.body.seller.legal.taxId, '197813010099999');
    await http().post(verifyUrl).set(bearer(staff)).send(checked).expect(200);
    assert.ok(await storeBadge());
    await http().post(`${verifyUrl}/remove`).set(bearer(staff)).send({}).expect(422);
    await http()
      .post(`${verifyUrl}/remove`)
      .set(bearer(staff))
      .send({ reason: 'Document à revoir.' })
      .expect(200);
    assert.equal(await storeBadge(), undefined);
    assert.equal(await ownView(), null);
    await http()
      .post(`${verifyUrl}/remove`)
      .set(bearer(staff))
      .send({ reason: 'Document à revoir.' })
      .expect(404);
    await setLegal(legal.taxId);
    await http().post(verifyUrl).set(bearer(staff)).send(checked).expect(200);
    const rechecked = await http()
      .get(`/api/v1/admin/sellers/${account.body.sellerId}/detail`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(rechecked.body.seller.verification.current, true);
    assert.equal(rechecked.body.seller.verification.verifiedBy, 'ops@example.dz');

    // Staff edit everything on a product (owner, 2026-12-11): texts, category, specs.
    {
      const page = `/api/v1/catalog/products/${productSlug}`;
      const before = (await http().get(page).expect(200)).body;
      const productId = productSlug.replace(/^p-/, '');
      const categories = (
        await http().get('/api/v1/admin/categories').set(bearer(staff)).expect(200)
      ).body.items as { id: string; slug: string }[];
      const categoryId = categories.find((c) => c.slug === before.category.slug)?.id;
      assert.ok(categoryId);
      const content = `/api/v1/admin/products/${productId}/content`;
      const edit = {
        titleFr: 'Titre corrigé par l’équipe',
        titleAr: 'عنوان صححه الفريق',
        titleEn: 'Title fixed by the team',
        descriptionFr: before.description.fr,
        descriptionAr: before.description.ar,
        descriptionEn: null,
        categoryId,
        specs: [
          { key: 'brand', value: 'Atlas' },
          { key: 'model', value: 'X1' },
        ],
      };
      await http().post(content).set(bearer(seller)).send(edit).expect(403);
      await http()
        .post(content)
        .set(bearer(staff))
        .send({ ...edit, titleFr: '' })
        .expect(422);
      await http().post(content).set(bearer(staff)).send(edit).expect(200);
      const after = (await http().get(page).expect(200)).body;
      assert.equal(after.title.fr, 'Titre corrigé par l’équipe');
      assert.equal(after.title.en, 'Title fixed by the team');
      assert.deepEqual(
        after.specs?.map((spec: { key: string }) => spec.key),
        ['brand', 'model'],
      );
      // The shop's own copy follows, so its next change starts from the team's text.
      const own = (await http().get('/api/v1/seller/products').set(bearer(seller)).expect(200)).body
        .items as { productId: string | null; title: { fr: string } }[];
      const mine = own.find((item) => item.productId === productId);
      if (mine) assert.equal(mine.title.fr, 'Titre corrigé par l’équipe');
      await http()
        .post(content)
        .set(bearer(staff))
        .send({
          ...edit,
          titleFr: before.title.fr,
          titleAr: before.title.ar,
          titleEn: before.title.en ?? null,
          specs: before.specs ?? [],
        })
        .expect(200);
      assert.equal((await http().get(page).expect(200)).body.title.fr, before.title.fr);
    }

    // Staff edit what the shop edits itself (owner, 2026-12-11), recorded as staff.
    {
      const shopAdmin = `/api/v1/admin/sellers/${account.body.sellerId}`;
      const legalBefore = (
        await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)
      ).body.legal;
      await http()
        .post(`${shopAdmin}/whatsapp`)
        .set(bearer(seller))
        .send({ phone: null })
        .expect(403);
      await http()
        .post(`${shopAdmin}/whatsapp`)
        .set(bearer(staff))
        .send({ phone: '021' })
        .expect(422);
      await http()
        .post(`${shopAdmin}/whatsapp`)
        .set(bearer(staff))
        .send({ phone: '0661 23 45 67' })
        .expect(200);
      const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
      await http().post(`${shopAdmin}/holiday`).set(bearer(staff)).send({ until }).expect(200);
      await http()
        .post(`${shopAdmin}/legal`)
        .set(bearer(staff))
        .send({ ...legal, address: '9 rue de la Gare, Tlemcen' })
        .expect(200);
      // Shop phones (owner, 2026-12-12): the shop's own and staff's edits.
      const own = '/api/v1/seller/account/phones';
      await http().post(own).set(bearer(seller)).send({ phone1: '' }).expect(422);
      await http()
        .post(own)
        .set(bearer(seller))
        .send({ phone1: '0555 12 34 56', phone2: '12' })
        .expect(422);
      assert.deepEqual(
        (
          await http()
            .post(own)
            .set(bearer(seller))
            .send({ phone1: '0555 12 34 56', phone2: '021 23 45 67' })
            .expect(200)
        ).body.phones,
        { phone1: '213555123456', phone2: '21321234567' },
      );
      await http()
        .post(`${shopAdmin}/phones`)
        .set(bearer(staff))
        .send({ phone1: '+213 661 00 00 01', phone2: null })
        .expect(200);
      assert.deepEqual(
        (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body.phones,
        { phone1: '213661000001', phone2: null },
      );
      await http()
        .post(`${shopAdmin}/phones`)
        .set(bearer(staff))
        .send({ phone1: '0555 12 34 56', phone2: null })
        .expect(200);
      const coupon = await http()
        .post(`${shopAdmin}/coupons`)
        .set(bearer(staff))
        .send({ automatic: true, percentOff: 5 })
        .expect(201);
      assert.equal(coupon.body.automatic, true);
      await http()
        .post(`/api/v1/admin/sellers/00000000-0000-4000-8000-000000000000/whatsapp`)
        .set(bearer(staff))
        .send({ phone: null })
        .expect(404);
      const edited = (await http().get(`${shopAdmin}/detail`).set(bearer(staff)).expect(200)).body;
      assert.equal(edited.seller.whatsapp, '213661234567');
      assert.ok(edited.seller.holidayUntil);
      assert.equal(edited.seller.contact.address, '9 rue de la Gare, Tlemcen');
      assert.ok(
        edited.deliveryRates.every((rate: { wilaya?: { code: string } }) =>
          /^[0-9]{2}$/.test(rate.wilaya?.code ?? ''),
        ),
        'every place names its wilaya',
      );
      const audits = await pool.query<{ action: string; actor_type: string }>(
        `SELECT action, actor_type FROM platform.audit_events
         WHERE entity_id = $1 AND action IN ('seller.whatsapp_set', 'seller.holiday_set')
         ORDER BY occurred_at DESC LIMIT 2`,
        [account.body.sellerId],
      );
      assert.ok(audits.rows.every((row) => row.actor_type === 'staff'));
      // Put the shop back as it was for the rest of the journey.
      await http()
        .post(`${shopAdmin}/holiday`)
        .set(bearer(staff))
        .send({ until: null })
        .expect(200);
      await http()
        .post(`${shopAdmin}/whatsapp`)
        .set(bearer(staff))
        .send({ phone: null })
        .expect(200);
      await http().post(`${shopAdmin}/legal`).set(bearer(staff)).send(legalBefore).expect(200);
      await http()
        .post(`/api/v1/admin/coupons/${coupon.body.id}/delete`)
        .set(bearer(staff))
        .expect(200);
    }

    // Two staff levels: the operator's account is an administrator; it invites a staff member
    // (one-time link) who does the approval work but cannot suspend, close, delete or manage
    // staff. Removing the member ends its access at once.
    const staffApi = '/api/v1/admin/staff';
    const adminMe = (await http().get(`${staffApi}/me`).set(bearer(staff)).expect(200)).body;
    assert.equal(adminMe.administrator, true);
    assert.ok(adminMe.permissions.includes('staff.manage'));
    {
      // The team's work feed: what waits, newest first, only what the role can see.
      const inbox = (await http().get('/api/v1/admin/inbox').set(bearer(staff)).expect(200)).body;
      assert.ok(Array.isArray(inbox.items) && inbox.total >= inbox.items.length);
      const sorted = [...inbox.items].sort((a: { at: string }, b: { at: string }) =>
        b.at.localeCompare(a.at),
      );
      assert.deepEqual(inbox.items, sorted);
      const approvals = (
        await http().get('/api/v1/admin/inbox?group=APPROVAL').set(bearer(staff)).expect(200)
      ).body;
      assert.ok(
        approvals.items.every((item: { type: string }) =>
          ['SELLER', 'PROFILE', 'PRODUCT', 'OFFER'].includes(item.type),
        ),
      );
      await http().get('/api/v1/admin/inbox?group=ALL').set(bearer(staff)).expect(422);
      await http().get('/api/v1/admin/inbox').set(bearer(seller)).expect(403);
    }
    await http().get(staffApi).set(bearer(seller)).expect(403);
    const staffInvite = await http()
      .post(`${staffApi}/invite`)
      .set(bearer(staff))
      .send({ email: 'moderateur@example.dz', locale: 'fr' })
      .expect(201);
    assert.match(staffInvite.body.setPasswordToken, /^[A-Za-z0-9_-]{43}$/);
    await http()
      .post(`${staffApi}/invite`)
      .set(bearer(staff))
      .send({ email: 'moderateur@example.dz', locale: 'fr' })
      .expect(409);
    await http()
      .post('/api/v1/auth/password/reset')
      .send({ token: staffInvite.body.setPasswordToken, password })
      .expect(200);
    const moderator = await mfaLogin('moderateur@example.dz');
    const moderatorMe = (await http().get(`${staffApi}/me`).set(bearer(moderator)).expect(200))
      .body;
    assert.equal(moderatorMe.administrator, false);
    // The menu shows what the default staff role allows, and nothing of the administrator's.
    assert.ok(moderatorMe.permissions.includes('admin.sellers.view'));
    assert.ok(!moderatorMe.permissions.includes('billing.manage'));
    const sellerAdmin = `/api/v1/admin/sellers/${account.body.sellerId}`;
    // Approval work: seller list and detail, verified badge, reports.
    await http().get('/api/v1/admin/sellers/all').set(bearer(moderator)).expect(200);
    await http().get(`${sellerAdmin}/detail`).set(bearer(moderator)).expect(200);
    await http().post(verifyUrl).set(bearer(moderator)).send(checked).expect(200);
    await http().get('/api/v1/admin/reports').set(bearer(moderator)).expect(200);
    // Administrator only: staff, suspending or closing accounts, deleting, categories, audit.
    await http().get(staffApi).set(bearer(moderator)).expect(403);
    await http()
      .post(`${staffApi}/invite`)
      .set(bearer(moderator))
      .send({ email: 'autre@example.dz', locale: 'fr' })
      .expect(403);
    await http()
      .post(`${sellerAdmin}/status`)
      .set(bearer(moderator))
      .send({ status: 'SUSPENDED', reason: 'Test.' })
      .expect(403);
    await http()
      .post(`${sellerAdmin}/close`)
      .set(bearer(moderator))
      .send({ reason: 'Test.' })
      .expect(403);
    await http().get('/api/v1/admin/audit').set(bearer(moderator)).expect(403);
    await http().get('/api/v1/admin/customers').set(bearer(moderator)).expect(403);
    await http()
      .post(`/api/v1/admin/reports/${randomUUID()}/resolve`)
      .set(bearer(moderator))
      .send({ action: 'REMOVE_PRODUCT' })
      .expect(403);
    {
      // Custom roles: the administrator gives the moderator a « Comptabilité » role; access
      // follows on the next request, and the default role brings the approval work back.
      const rolesApi = '/api/v1/admin/roles';
      await http().get(rolesApi).set(bearer(moderator)).expect(403);
      const accounting = await http()
        .post(rolesApi)
        .set(bearer(staff))
        .send({ name: 'Comptabilité', grants: { revenue: 'VIEW', audit: 'VIEW' } })
        .expect(201);
      await http()
        .post(rolesApi)
        .set(bearer(staff))
        .send({ name: 'comptabilité', grants: { audit: 'VIEW' } })
        .expect(422);
      await http()
        .post(`${rolesApi}/members/${staffInvite.body.userId}`)
        .set(bearer(staff))
        .send({ roleId: accounting.body.id })
        .expect(200);
      await http().get('/api/v1/admin/audit').set(bearer(moderator)).expect(200);
      await http().get('/api/v1/admin/billing').set(bearer(moderator)).expect(200);
      // Nothing of the approval or support work shows in an accounting role's feed.
      assert.deepEqual(
        (await http().get('/api/v1/admin/inbox').set(bearer(moderator)).expect(200)).body,
        { items: [], total: 0 },
      );
      await http().get('/api/v1/admin/sellers/all').set(bearer(moderator)).expect(403);
      await http()
        .post(`/api/v1/admin/billing/settings`)
        .set(bearer(moderator))
        .send({})
        .expect(403);
      const listed = (await http().get(rolesApi).set(bearer(staff)).expect(200)).body;
      const base = listed.items.find((role: { kind: string }) => role.kind === 'DEFAULT');
      assert.equal(
        listed.items.find((role: { id: string }) => role.id === accounting.body.id).members,
        1,
      );
      await http()
        .post(`${rolesApi}/members/${staffInvite.body.userId}`)
        .set(bearer(staff))
        .send({ roleId: base.id })
        .expect(200);
      await http().get('/api/v1/admin/sellers/all').set(bearer(moderator)).expect(200);
      await http().get('/api/v1/admin/audit').set(bearer(moderator)).expect(403);
      await http().post(`${rolesApi}/${accounting.body.id}/remove`).set(bearer(staff)).expect(200);
    }
    const marketplaceTeam = (await http().get(staffApi).set(bearer(staff)).expect(200)).body
      .items as {
      userId: string;
      email: string;
      role: string;
      active: boolean;
    }[];
    assert.deepEqual(
      marketplaceTeam.map((member) => [member.email, member.role, member.active]),
      [
        ['ops@example.dz', 'ADMIN', true],
        ['moderateur@example.dz', 'STAFF', true],
      ],
    );
    const adminId = marketplaceTeam[0]?.userId;
    await http().post(`${staffApi}/${adminId}/remove`).set(bearer(staff)).expect(404);
    await http()
      .post(`${staffApi}/${staffInvite.body.userId}/remove`)
      .set(bearer(staff))
      .expect(200);
    await http().get(`${staffApi}/me`).set(bearer(moderator)).expect(401);
    assert.equal((await http().get(staffApi).set(bearer(staff)).expect(200)).body.items.length, 1);

    // One account, several spaces: a shop account made administrator by the operator command
    // (with its own password), then opening its own shop. Each sign-in names its space and a
    // session only carries that space's powers; the shop opens a customer space for any account.
    const everyone = 'tout@example.dz';
    const wrongPassword = `${password} autre`;
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: everyone, password, acceptedTerms: true })
      .expect(201);
    const signIn = (space?: string, code?: string) =>
      http()
        .post('/api/v1/auth/login')
        .send({
          email: everyone,
          password,
          ...(space ? { space } : {}),
          ...(code ? { totpCode: code } : {}),
        });
    assert.equal((await signIn().expect(200)).body.status, 'AUTHENTICATED');
    assert.equal(await identity.grantAdministrator(everyone, wrongPassword), 'WRONG_PASSWORD');
    assert.equal(await identity.grantAdministrator(everyone, password), 'GRANTED');
    assert.equal(await identity.grantAdministrator(everyone, password), 'ALREADY');
    assert.deepEqual((await signIn().expect(200)).body, {
      status: 'SPACE_REQUIRED',
      spaces: ['customer', 'staff'],
    });
    await signIn('courier').expect(422);
    const shopping = await signIn('customer').expect(200);
    assert.equal(shopping.body.actorType, 'customer');
    await http().get(`${staffApi}/me`).set(bearer(shopping.body.accessToken)).expect(403);
    const enrolment = await signIn('staff').expect(200);
    assert.equal(enrolment.body.status, 'MFA_ENROLLMENT_REQUIRED');
    const everyoneSecret = base32Decode(enrolment.body.secret as string);
    const administration = await signIn('staff', totpCode(everyoneSecret, step)).expect(200);
    assert.equal(
      (await http().get(`${staffApi}/me`).set(bearer(administration.body.accessToken)).expect(200))
        .body.administrator,
      true,
    );
    assert.deepEqual((await signIn('seller_user').expect(200)).body, {
      status: 'SPACE_UNAVAILABLE',
      spaces: ['customer', 'staff'],
    });
    // Opening a shop with the same address needs that account's password; one shop per account.
    const ownShop = {
      password,
      legal,
      email: everyone,
      storeName: 'Tout Atlas',
      phone: '0661 23 45 67',
    };
    await http()
      .post('/api/v1/auth/register/seller')
      .send({ ...ownShop, password: wrongPassword })
      .expect(409);
    await http().post('/api/v1/auth/register/seller').send(ownShop).expect(201);
    await http().post('/api/v1/auth/register/seller').send(ownShop).expect(409);
    assert.deepEqual((await signIn().expect(200)).body.spaces, [
      'customer',
      'staff',
      'seller_user',
    ]);
    const shopSpace = await signIn('seller_user', totpCode(everyoneSecret, step + 1)).expect(200);
    assert.equal(shopSpace.body.actorType, 'seller_user');
    await http().get(`${staffApi}/me`).set(bearer(shopSpace.body.accessToken)).expect(403);
    await http().get('/api/v1/seller/account').set(bearer(shopSpace.body.accessToken)).expect(200);
    // The shop opens a customer space on first use, even for an administrator-only account.
    await identity.createStaff('solo@example.dz', password);
    const soloShopping = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'solo@example.dz', password, space: 'customer' })
      .expect(200);
    assert.equal(soloShopping.body.actorType, 'customer');
    assert.deepEqual(
      (
        await http()
          .post('/api/v1/auth/login')
          .send({ email: 'solo@example.dz', password })
          .expect(200)
      ).body,
      { status: 'SPACE_REQUIRED', spaces: ['staff', 'customer'] },
    );

    // Store logo: re-encoded square WebP, shown on the store, replaced and removed by the seller.
    await http()
      .post('/api/v1/seller/logo')
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<svg onload=alert(1)>'))
      .expect(415);
    await http()
      .post('/api/v1/seller/logo')
      .set(bearer(customer))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(403);
    {
      // Profile changes wait for staff: a new logo is stored but not public until approved.
      const before = (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body;
      const logo = await http()
        .post('/api/v1/seller/logo')
        .set(bearer(seller))
        .set('Content-Type', 'image/png')
        .send(png)
        .expect(201);
      assert.match(logo.body.logoUrl, /^\/media\/[0-9a-f-]{36}\.webp$/);
      assert.equal(logo.body.pending, true);
      assert.equal(
        (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.logoUrl ??
          null,
        before.logoUrl ?? null,
      );
      const newer = await http()
        .post('/api/v1/seller/logo')
        .set(bearer(seller))
        .set('Content-Type', 'image/png')
        .send(png)
        .expect(201);
      await http().get(logo.body.logoUrl).expect(404);
      await http()
        .post('/api/v1/seller/profile')
        .set(bearer(seller))
        .send({ name: 'x', description: { fr: 'a', ar: 'b' } })
        .expect(422);
      const proposed = await http()
        .post('/api/v1/seller/profile')
        .set(bearer(seller))
        .send({
          name: 'Boutique renommée',
          description: {
            fr: 'Nouvelle description — produits choisis, emballés avec soin.',
            ar: 'وصف جديد — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
            en: 'New description',
          },
        })
        .expect(200);
      assert.equal(proposed.body.pending.name, 'Boutique renommée');
      assert.equal(proposed.body.pending.logoUrl, newer.body.logoUrl);
      assert.equal(proposed.body.current.name, before.name);
      assert.equal(
        (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.name,
        before.name,
      );
      await http().get('/api/v1/admin/profile-changes').set(bearer(seller)).expect(403);
      const queue = await http()
        .get('/api/v1/admin/profile-changes')
        .set(bearer(staff))
        .expect(200);
      const change = queue.body.items.find(
        (item: { sellerSlug: string }) => item.sellerSlug === sellerSlug,
      );
      assert.ok(change);
      await http()
        .post(`/api/v1/admin/profile-changes/${change.id}/approve`)
        .set(bearer(staff))
        .send({})
        .expect(200);
      const published = (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200))
        .body;
      assert.equal(published.name, 'Boutique renommée');
      assert.equal(published.description.en, 'New description');
      assert.equal(published.logoUrl, newer.body.logoUrl);
      // A refused change leaves the shop page as it is; the shop sees why.
      await http()
        .post('/api/v1/seller/profile')
        .set(bearer(seller))
        .send({
          name: 'Nom refusé',
          description: {
            fr: 'Texte — produits choisis, emballés avec soin.',
            ar: 'نص — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
          },
        })
        .expect(200);
      const second = (
        await http().get('/api/v1/admin/profile-changes').set(bearer(staff)).expect(200)
      ).body.items.find((item: { sellerSlug: string }) => item.sellerSlug === sellerSlug);
      await http()
        .post(`/api/v1/admin/profile-changes/${second.id}/refuse`)
        .set(bearer(staff))
        .send({ reason: 'Nom trompeur' })
        .expect(200);
      const afterRefusal = await http()
        .get('/api/v1/seller/profile')
        .set(bearer(seller))
        .expect(200);
      assert.equal(afterRefusal.body.last.status, 'REFUSED');
      assert.equal(afterRefusal.body.last.reason, 'Nom trompeur');
      assert.equal(afterRefusal.body.current.name, 'Boutique renommée');
      // Removing the logo is a change too.
      await http().post('/api/v1/seller/logo/remove').set(bearer(seller)).send({}).expect(200);
      const third = (
        await http().get('/api/v1/admin/profile-changes').set(bearer(staff)).expect(200)
      ).body.items.find((item: { sellerSlug: string }) => item.sellerSlug === sellerSlug);
      assert.equal(third.logoAction, 'REMOVE');
      await http()
        .post(`/api/v1/admin/profile-changes/${third.id}/approve`)
        .set(bearer(staff))
        .send({})
        .expect(200);
      await http().get(newer.body.logoUrl).expect(404);
      assert.equal(
        (await http().get(`/api/v1/catalog/sellers/${sellerSlug}`).expect(200)).body.logoUrl ??
          null,
        null,
      );
      // The rest of the journey uses the original name: it is put back the same way.
      await http()
        .post('/api/v1/seller/profile')
        .set(bearer(seller))
        .send({ name: before.name, description: before.description })
        .expect(200);
      const restore = (
        await http().get('/api/v1/admin/profile-changes').set(bearer(staff)).expect(200)
      ).body.items.find((item: { sellerSlug: string }) => item.sellerSlug === sellerSlug);
      await http()
        .post(`/api/v1/admin/profile-changes/${restore.id}/approve`)
        .set(bearer(staff))
        .send({})
        .expect(200);
    }

    // Questions before buying: asked anonymously, answered by the seller, hidden by staff.
    const questions = `/api/v1/catalog/products/${productSlug}/questions`;
    assert.deepEqual((await http().get(questions).expect(200)).body.items, []);
    await http()
      .post(questions)
      .set(bearer(seller))
      .send({ body: 'Disponible en rouge ?' })
      .expect(403);
    await http().post(questions).set(bearer(customer)).send({ body: 'ok' }).expect(422);
    const asked = await http()
      .post(questions)
      .set(bearer(customer))
      .send({ body: 'Est-il disponible en rouge ?' })
      .expect(201);
    const publicQuestions = (await http().get(questions).expect(200)).body.items;
    assert.equal(publicQuestions.length, 1);
    assert.deepEqual(Object.keys(publicQuestions[0]).sort(), [
      'answers',
      'body',
      'createdAt',
      'id',
    ]);
    const inbox = await http().get('/api/v1/seller/questions').set(bearer(seller)).expect(200);
    assert.equal(inbox.body.items[0].id, asked.body.id);
    assert.equal(inbox.body.items[0].answer, null);
    assert.equal(inbox.body.items[0].closed, undefined);
    // « Fermer » without answering (owner, 2026-12-24); answering later is still possible.
    const closeQuestion = (threadId: string) =>
      http()
        .post('/api/v1/seller/messages/close')
        .set(bearer(seller))
        .send({ kind: 'QUESTION', threadId });
    await closeQuestion(randomUUID()).expect(404);
    await closeQuestion(asked.body.id).expect(200);
    const afterClose = await http().get('/api/v1/seller/questions').set(bearer(seller)).expect(200);
    assert.equal(afterClose.body.items[0].closed, true);
    await http()
      .post(`/api/v1/seller/questions/${asked.body.id}/answer`)
      .set(bearer(seller))
      .send({ body: 'Seulement en cuivre naturel.' })
      .expect(200);
    const answered = (await http().get(questions).expect(200)).body.items[0];
    assert.equal(answered.answers[0].body, 'Seulement en cuivre naturel.');
    assert.equal(answered.answers[0].sellerName, 'Boutique Tlemcen');
    await http()
      .post(`/api/v1/admin/questions/${asked.body.id}/hide`)
      .set(bearer(seller))
      .expect(403);
    await http()
      .post(`/api/v1/admin/questions/${asked.body.id}/hide`)
      .set(bearer(staff))
      .expect(200);
    assert.deepEqual((await http().get(questions).expect(200)).body.items, []);
    await http()
      .post(`/api/v1/seller/questions/${asked.body.id}/answer`)
      .set(bearer(seller))
      .send({ body: 'Encore une réponse.' })
      .expect(404);

    // Reporting a listing: customers only, one open report each, staff dismiss or act.
    const reports = `/api/v1/catalog/products/${productSlug}/reports`;
    await http().post(reports).set(bearer(seller)).send({ reason: 'COUNTERFEIT' }).expect(403);
    await http().post(reports).set(bearer(customer)).send({ reason: 'FAKE' }).expect(422);
    await http()
      .post('/api/v1/catalog/products/introuvable-xyz/reports')
      .set(bearer(customer))
      .send({ reason: 'OTHER' })
      .expect(404);
    await http()
      .post(reports)
      .set(bearer(customer))
      .send({ reason: 'MISLEADING', details: 'La photo ne correspond pas.' })
      .expect(201);
    await http().post(reports).set(bearer(customer)).send({ reason: 'COUNTERFEIT' }).expect(201);
    await http().get('/api/v1/admin/reports').set(bearer(seller)).expect(403);
    const reported = (await http().get('/api/v1/admin/reports').set(bearer(staff)).expect(200)).body
      .items;
    assert.equal(reported.length, 1);
    assert.equal(reported[0].productId, productId);
    assert.equal(reported[0].count, 1);
    assert.deepEqual(reported[0].reasons, { COUNTERFEIT: 1 });
    await http()
      .post(`/api/v1/admin/reports/${productId}/resolve`)
      .set(bearer(staff))
      .send({ action: 'DISMISS' })
      .expect(200);
    assert.deepEqual(
      (await http().get('/api/v1/admin/reports').set(bearer(staff)).expect(200)).body.items,
      [],
    );
    await http()
      .post(`/api/v1/admin/reports/${productId}/resolve`)
      .set(bearer(staff))
      .send({ action: 'DISMISS' })
      .expect(404);
    await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);

    const cart = await http().get('/api/v1/cart').set(bearer(customer)).expect(200);
    const filled = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(customer))
      .send({ quantity: 2, expectedVersion: cart.body.version })
      .expect(200);
    // Seller discount codes: the seller creates one; a quote applies it to that seller's items.
    await http()
      .post('/api/v1/seller/coupons')
      .set(bearer(customer))
      .send({ code: 'MERCI10', percentOff: 10 })
      .expect(403);
    await http()
      .post('/api/v1/seller/coupons')
      .set(bearer(seller))
      .send({ code: 'x', percentOff: 10 })
      .expect(422);
    const coupon = await http()
      .post('/api/v1/seller/coupons')
      .set(bearer(seller))
      .send({ code: 'merci10', percentOff: 10, minSubtotalMinor: 100000 })
      .expect(201);
    assert.equal(coupon.body.code, 'MERCI10');
    await http()
      .post('/api/v1/seller/coupons')
      .set(bearer(seller))
      .send({ code: 'MERCI10', percentOff: 5 })
      .expect(409);
    const couponQuote = (code: string) =>
      http()
        .post('/api/v1/checkout/quotes')
        .set(bearer(customer))
        .send({
          expectedCartVersion: filled.body.version,
          destinationId: destination.id,
          deliveryContact: {
            recipientName: 'Amina B.',
            phone: '+213555000000',
            addressLine: '12 rue des Oliviers',
            city: 'Tlemcen',
          },
          couponCodes: [code],
        });
    const refusedCode = await couponQuote('INCONNU1').expect(422);
    assert.equal(refusedCode.body.code, 'COUPON_INVALID');
    const discounted = await couponQuote('merci10').expect(201);
    assert.deepEqual(discounted.body.sellers[0].discount, {
      code: 'MERCI10',
      percentOff: 10,
      amountMinor: 90000,
    });
    assert.equal(discounted.body.totalMinor, 2 * 450000 - 90000 + 60000);
    await http()
      .post(`/api/v1/seller/coupons/${coupon.body.id}/disable`)
      .set(bearer(seller))
      .expect(200);
    await couponQuote('MERCI10').expect(422);
    const couponList = await http().get('/api/v1/seller/coupons').set(bearer(seller)).expect(200);
    assert.deepEqual(
      couponList.body.items.map((item: { code: string; active: boolean; usedCount: number }) => [
        item.code,
        item.active,
        item.usedCount,
      ]),
      [['MERCI10', false, 0]],
    );
    {
      // A code worth a fixed amount in dinars (owner, 2026-12-18); never an automatic one.
      await http()
        .post('/api/v1/seller/coupons')
        .set(bearer(seller))
        .send({ code: 'MOINS500', percentOff: 10, amountOffMinor: 50000 })
        .expect(422);
      await http()
        .post('/api/v1/seller/coupons')
        .set(bearer(seller))
        .send({ automatic: true, amountOffMinor: 50000 })
        .expect(422);
      const fixed = await http()
        .post('/api/v1/seller/coupons')
        .set(bearer(seller))
        .send({ code: 'MOINS500', amountOffMinor: 50000 })
        .expect(201);
      assert.equal(fixed.body.percentOff, null);
      assert.equal(fixed.body.amountOffMinor, 50000);
      const fixedQuote = await couponQuote('MOINS500').expect(201);
      assert.equal(fixedQuote.body.sellers[0].discount.code, 'MOINS500');
      assert.equal(fixedQuote.body.sellers[0].discount.percentOff, null);
      assert.equal(fixedQuote.body.sellers[0].discount.amountMinor, 50000);
      await http()
        .post(`/api/v1/seller/coupons/${fixed.body.id}/disable`)
        .set(bearer(seller))
        .expect(200);
    }

    // Free shipping « dès X DA » (owner, 2026-12-12): 0 once the shop's items reach it.
    {
      const freeUrl = '/api/v1/seller/delivery/free-shipping';
      const plainQuote = () =>
        http()
          .post('/api/v1/checkout/quotes')
          .set(bearer(customer))
          .send({
            expectedCartVersion: filled.body.version,
            destinationId: destination.id,
            deliveryContact: {
              recipientName: 'Amina B.',
              phone: '+213555000000',
              addressLine: '12 rue des Oliviers',
              city: 'Tlemcen',
            },
          })
          .expect(201);
      assert.equal((await http().get(freeUrl).set(bearer(seller)).expect(200)).body.enabled, false);
      await http()
        .post(freeUrl)
        .set(bearer(seller))
        .send({ enabled: true, minSubtotalMinor: -1, modes: 'BOTH', wilayaIds: [] })
        .expect(422);
      await http()
        .post(freeUrl)
        .set(bearer(seller))
        .send({ enabled: true, minSubtotalMinor: 500000, modes: 'BOTH', wilayaIds: [] })
        .expect(200);
      const free = await plainQuote();
      assert.equal(free.body.sellers[0].shippingFeeMinor, 0);
      assert.equal(free.body.sellers[0].freeShipping, true);
      assert.equal(free.body.totalMinor, 2 * 450000);
      const fees = await http()
        .get(
          `/api/v1/delivery/fees?destinationId=${destination.id}&sellerIds=${offer.body.sellerId}`,
        )
        .expect(200);
      assert.deepEqual(fees.body.items[0].freeShipping, {
        minSubtotalMinor: 500000,
        modes: 'BOTH',
      });
      const product = await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);
      assert.deepEqual(product.body.offers[0].freeShipping, {
        minSubtotalMinor: 500000,
        modes: 'BOTH',
        someWilayas: false,
      });
      // Not reached, or office only: the shop's usual price.
      await http()
        .post(freeUrl)
        .set(bearer(seller))
        .send({ enabled: true, minSubtotalMinor: 1000000, modes: 'BOTH', wilayaIds: [] })
        .expect(200);
      assert.equal((await plainQuote()).body.sellers[0].shippingFeeMinor, 60000);
      await http()
        .post(freeUrl)
        .set(bearer(seller))
        .send({ enabled: true, minSubtotalMinor: 0, modes: 'DESK', wilayaIds: [] })
        .expect(200);
      assert.equal((await plainQuote()).body.sellers[0].shippingFeeMinor, 60000);
      await http()
        .post(freeUrl)
        .set(bearer(seller))
        .send({ enabled: false, minSubtotalMinor: 0, modes: 'BOTH', wilayaIds: [] })
        .expect(200);
    }

    // The courier note is optional and single-line.
    await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(customer))
      .send({
        expectedCartVersion: filled.body.version,
        destinationId: destination.id,
        deliveryContact: {
          recipientName: 'Amina B.',
          phone: '+213555000000',
          addressLine: '12 rue des Oliviers',
          city: 'Tlemcen',
          note: 'Sonner\ndeux fois',
        },
      })
      .expect(422);
    // Stop desk is offered only where the seller set a stop desk fee for the wilaya.
    const noStopDesk = await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(customer))
      .send({
        expectedCartVersion: filled.body.version,
        destinationId: destination.id,
        deliveryContact: {
          recipientName: 'Amina B.',
          phone: '+213555000000',
          addressLine: '12 rue des Oliviers',
          city: 'Tlemcen',
        },
        deliveryMode: 'STOP_DESK',
      })
      .expect(409);
    assert.equal(noStopDesk.body.code, 'DELIVERY_UNAVAILABLE');
    // Atlas DZ's couriers: the customer picks one per shop's parcel, priced from the shop's
    // pickup wilaya plus the Atlas DZ fee; the office must be one of the courier's.
    {
      const sellerId = offer.body.sellerId as string;
      const commune = await pool.query<{ code: string; wilaya_code: string }>(
        `SELECT c.code, w.code AS wilaya_code FROM locations.communes c
           JOIN locations.wilayas w ON w.id = c.wilaya_id WHERE c.id = $1`,
        [destination.id],
      );
      const row = commune.rows[0];
      assert.ok(row);
      const wilaya = Number(/^ons2021-(\d{2})\d{2}/.exec(row.code)?.[1] ?? row.wilaya_code);
      await pool.query('UPDATE sellers.sellers SET pickup_commune_id = $1 WHERE id = $2', [
        destination.id,
        sellerId,
      ]);
      const owner = await pool.query<{ id: string }>(
        'SELECT user_id AS id FROM identity.password_credentials LIMIT 1',
      );
      const account = await pool.query<{ id: string }>(
        // The shop's own courier (shops collect cash on delivery, 2026-12-10).
        `INSERT INTO platform.courier_accounts
           (provider, name, credentials, enabled, status, synced_at, connected_by, seller_id,
            source_connected_at)
         VALUES ('yalidine', 'Yalidine', $1, true, 'OK', clock_timestamp(), $2, $3,
           clock_timestamp()) RETURNING id`,
        [Buffer.alloc(40, 1), owner.rows[0]?.id, sellerId],
      );
      const accountId = account.rows[0]?.id;
      await pool.query(
        `INSERT INTO platform.courier_rates
           (account_id, from_wilaya, to_wilaya, commune_id, home_minor, desk_minor)
         VALUES ($1, $2, $2, $3, 65000, 40000)`,
        [accountId, wilaya, destination.id],
      );
      await pool.query(
        `INSERT INTO platform.courier_desks (account_id, desk_key, to_wilaya, commune_id, name, address)
         VALUES ($1, '77', $2, $3, 'Bureau test', '1 rue')`,
        [accountId, wilaya, destination.id],
      );
      await pool.query(
        'UPDATE platform.delivery_fee_settings SET fee_minor = 5000, fee_bps = 0, round_to_minor = 1000',
      );
      const options = await http()
        .get(
          `/api/v1/catalog/delivery/options?destinationId=${destination.id}&sellerIds=${sellerId}`,
        )
        .expect(200);
      assert.deepEqual(
        options.body.sellers[sellerId].map((o: { mode: string; priceMinor: number }) => [
          o.mode,
          o.priceMinor,
        ]),
        [
          ['DESK', 45000],
          ['HOME', 70000],
        ],
      );
      const contact = { recipientName: 'Amina B.', phone: '+213555000000' };
      const ask = (choice: object) =>
        http()
          .post('/api/v1/checkout/quotes')
          .set(bearer(customer))
          .send({
            expectedCartVersion: filled.body.version,
            destinationId: destination.id,
            deliveryContact: contact,
            courierChoices: [{ sellerId, accountId, ...choice }],
          });
      // Another courier's office, or a mode the courier does not offer, is refused.
      await ask({ mode: 'DESK', deskId: '99' }).expect(409);
      const byCourier = await ask({ mode: 'DESK', deskId: '77' }).expect(201);
      const parcel = byCourier.body.sellers[0];
      assert.equal(parcel.shippingFeeMinor, 45000);
      assert.deepEqual(parcel.courier, {
        accountId,
        name: 'Yalidine',
        mode: 'DESK',
        desk: { id: '77', name: 'Bureau test', address: '1 rue' },
        courierMinor: 40000,
        feeMinor: 5000,
      });
      assert.equal(parcel.deliveryRate.mode, 'STOP_DESK');
      await pool.query(
        'UPDATE platform.delivery_fee_settings SET fee_minor = 0, round_to_minor = 1000',
      );
      await pool.query('DELETE FROM platform.courier_accounts WHERE id = $1', [accountId]);
      await pool.query('UPDATE sellers.sellers SET pickup_commune_id = NULL WHERE id = $1', [
        sellerId,
      ]);
    }
    const quote = await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(customer))
      .send({
        expectedCartVersion: filled.body.version,
        destinationId: destination.id,
        deliveryContact: {
          recipientName: 'Amina B.',
          phone: '+213555000000',
          addressLine: '12 rue des Oliviers',
          city: 'Tlemcen',
          note: 'En face de la pharmacie, 2e étage',
        },
      })
      .expect(201);
    assert.equal(quote.body.deliveryContact.note, 'En face de la pharmacie, 2e étage');
    assert.equal(quote.body.dataClass, 'live');
    assert.equal(quote.body.paymentArrangement, 'CASH_ON_DELIVERY');
    assert.equal(quote.body.totalMinor, 2 * 450000 + 60000);
    // An unconfirmed email no longer blocks ordering (guest checkout); it keeps the
    // new-account limit instead. Confirming still works through the emailed link.
    await settle(() => mailer.sent.some((mail) => mail.to === 'client@example.dz'));
    const verifyLink = /verify-email\?token=([A-Za-z0-9_-]{43})/.exec(
      mailer.sent.find((mail) => mail.to === 'client@example.dz')?.text ?? '',
    );
    assert.ok(verifyLink);
    await http()
      .post('/api/v1/auth/email/verify')
      .send({ token: 'x'.repeat(43) })
      .expect(422);
    await http().post('/api/v1/auth/email/verify').send({ token: verifyLink[1] }).expect(200);
    await http().post('/api/v1/auth/email/verify').send({ token: verifyLink[1] }).expect(422);
    // With an SMS gateway configured, the customer must confirm a phone number first.
    const needsPhone = await http()
      .post(`/api/v1/checkout/quotes/${quote.body.id}/place`)
      .set(bearer(customer))
      .set('Idempotency-Key', quote.body.id)
      .send({})
      .expect(403);
    assert.equal(needsPhone.body.code, 'PHONE_NOT_VERIFIED');
    await http()
      .post('/api/v1/account/phone/start')
      .set(bearer(customer))
      .send({ phone: '0555 00 00 00' })
      .expect(202);
    assert.equal(texts.at(-1)?.to, '+213555000000');
    const smsCode = /([0-9]{6})/.exec(texts.at(-1)?.message ?? '')?.[1] ?? '';
    await http()
      .post('/api/v1/account/phone/confirm')
      .set(bearer(customer))
      .send({ phone: '+213555000000', code: smsCode === '000000' ? '111111' : '000000' })
      .expect(422);
    await http()
      .post('/api/v1/account/phone/confirm')
      .set(bearer(customer))
      .send({ phone: '+213555000000', code: smsCode })
      .expect(200);
    // SMS bombing: one number gets at most 5 codes a day, whichever accounts ask for them.
    const victim = '+213555999999';
    const codeTo = (token: string, status: number) =>
      http()
        .post('/api/v1/account/phone/start')
        .set(bearer(token))
        .send({ phone: victim })
        .expect(status);
    const anotherCustomer = async (email: string) => {
      await http()
        .post('/api/v1/auth/register/customer')
        .send({ email, password, acceptedTerms: true })
        .expect(201);
      return (await http().post('/api/v1/auth/login').send({ email, password }).expect(200)).body
        .accessToken as string;
    };
    await codeTo(customer, 202);
    await codeTo(customer, 202);
    const second = await anotherCustomer('second@example.dz');
    for (let i = 0; i < 3; i += 1) await codeTo(second, 202);
    await codeTo(await anotherCustomer('third@example.dz'), 429);
    assert.equal(texts.filter((text) => text.to === victim).length, 5);
    // Phones register for notifications after sign-in (a seller phone, a stale one, the buyer's).
    const registerPhone = (token: string, as: string, locale = 'fr', status = 204) =>
      http()
        .put('/api/v1/push-devices')
        .set(bearer(as))
        .send({ token, platform: 'android', locale })
        .expect(status);
    await registerPhone('ExponentPushToken[seller-phone-1]', seller);
    await registerPhone('ExponentPushToken[seller-gone-01]', seller);
    await registerPhone('ExponentPushToken[buyer-phone-01]', customer, 'ar');
    await registerPhone('not-a-push-token', customer, 'fr', 422);
    await http().put('/api/v1/push-devices').send({}).expect(401);
    const order = await http()
      .post(`/api/v1/checkout/quotes/${quote.body.id}/place`)
      .set(bearer(customer))
      .set('Idempotency-Key', quote.body.id)
      .send({})
      .expect(200);
    assert.equal(order.body.paymentState, 'CASH_ON_DELIVERY');
    {
      // Addresses on the account (owner, 2026-12-18): the order's details come back first.
      const saved = (
        await http().get('/api/v1/account/addresses').set(bearer(customer)).expect(200)
      ).body.items as { id: string; destinationId: string; deliveryMode: string }[];
      assert.equal(saved[0]?.destinationId, quote.body.destination.id);
      assert.ok(['HOME', 'STOP_DESK'].includes(saved[0]?.deliveryMode ?? ''));
      await http().get('/api/v1/account/addresses').set(bearer(seller)).expect(403);
      await http().delete('/api/v1/account/addresses/not-an-id').set(bearer(customer)).expect(422);
      // The commune on the account: the last order's until one is picked, then the picked one.
      const location = () =>
        http().get('/api/v1/account/location').set(bearer(customer)).expect(200);
      assert.equal((await location()).body.commune?.id, quote.body.destination.id);
      const other = await pool.query<{ id: string }>(
        `SELECT id FROM locations.communes WHERE is_active AND id <> $1 LIMIT 1`,
        [quote.body.destination.id],
      );
      const picked = other.rows[0]?.id ?? quote.body.destination.id;
      await http()
        .post('/api/v1/account/location')
        .set(bearer(customer))
        .send({ communeId: picked })
        .expect(200, { status: 'SAVED' });
      assert.equal((await location()).body.commune?.id, picked);
      await http()
        .post('/api/v1/account/location')
        .set(bearer(customer))
        .send({ communeId: '00000000-0000-4000-8000-000000000000' })
        .expect(422);
      await http().post('/api/v1/account/location').set(bearer(customer)).send({}).expect(422);
      await http().get('/api/v1/account/location').set(bearer(seller)).expect(403);
    }
    const sellerOrder = order.body.sellerOrders[0];
    assert.equal(sellerOrder.dataClass, 'live');
    {
      // An email and WhatsApp outage must not block push or the buyer's email. Persisted
      // progress makes the retry send only the failed channels, with real PostgreSQL dedup.
      const notifier = app.get<MarketplaceNotifier>(MARKETPLACE_NOTIFIER);
      const send = notifier.newSellerOrder.bind(notifier);
      let failSellerEmail = true;
      const emailMock = mock.method(
        notifier,
        'newSellerOrder',
        async (value: Parameters<MarketplaceNotifier['newSellerOrder']>[0]) => {
          if (failSellerEmail) throw new Error('Synthetic SMTP outage');
          await send(value);
        },
      );
      failShopWhatsApp = true;
      try {
        await flush();
        const queued = await pool.query<{ event_id: string; progress: Record<string, boolean> }>(
          `SELECT event_id, notification_progress AS progress FROM platform.outbox_events
           WHERE event_type = 'seller_order.routed' AND payload->>'sellerOrderId' = $1`,
          [sellerOrder.id],
        );
        const event = queued.rows[0];
        assert.ok(event);
        assert.equal(event.progress.sellerPush, true);
        assert.equal(event.progress.customerEmail, true);
        assert.equal(event.progress.sellerEmail, undefined);
        assert.equal(event.progress.sellerWhatsApp, undefined);
        const failed = await pool.query(
          `SELECT status FROM platform.whatsapp_messages WHERE dedup_key = $1`,
          [`shop-order:${sellerOrder.id}`],
        );
        assert.equal(failed.rows[0]?.status, 'FAILED');
        const pushed = pushes.filter((p) => p.to === 'ExponentPushToken[seller-phone-1]').length;
        failSellerEmail = false;
        failShopWhatsApp = false;
        await pool.query(
          'UPDATE platform.outbox_events SET available_at = now() WHERE event_id = $1',
          [event.event_id],
        );
        await flush();
        assert.equal(
          pushes.filter((p) => p.to === 'ExponentPushToken[seller-phone-1]').length,
          pushed,
        );
        const delivered = await pool.query(
          `SELECT status FROM platform.whatsapp_messages WHERE dedup_key = $1`,
          [`shop-order:${sellerOrder.id}`],
        );
        assert.equal(delivered.rows[0]?.status, 'SENT');
        await flush();
      } finally {
        failShopWhatsApp = false;
        emailMock.mock.restore();
      }
      const ref = sellerOrder.id.slice(0, 8).toUpperCase();
      const shopPings = whatsapps.filter(
        (m) => m.template === 'atlas_new_order' && m.params[0] === ref,
      );
      assert.equal(shopPings.length, 1);
      assert.match(shopPings[0]?.to ?? '', /^\+213[5-7][0-9]{8}$/);
      assert.match(shopPings[0]?.params[1] ?? '', / DA$/);
    }
    const sellerView = await http()
      .get(`/api/v1/seller/orders/${sellerOrder.id}`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(sellerView.body.deliveryContact.note, 'En face de la pharmacie, 2e étage');
    // The inbox can ask for some statuses only (every open order, never cut off by older ones).
    const openOrders = await http()
      .get('/api/v1/seller/orders?status=AWAITING_SELLER,ACCEPTED,PREPARING&limit=500')
      .set(bearer(seller))
      .expect(200);
    assert.ok(openOrders.body.items.some((item: { id: string }) => item.id === sellerOrder.id));
    assert.ok(
      openOrders.body.items.every((item: { status: string }) =>
        ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING'].includes(item.status),
      ),
    );
    const delivered = await http()
      .get('/api/v1/seller/orders?status=DELIVERED')
      .set(bearer(seller))
      .expect(200);
    assert.ok(!delivered.body.items.some((item: { id: string }) => item.id === sellerOrder.id));
    await http().get('/api/v1/seller/orders?status=BOGUS').set(bearer(seller)).expect(422);
    await http().get('/api/v1/seller/orders?limit=501').set(bearer(seller)).expect(422);
    // Older pages continue after the last order seen; a malformed cursor is refused.
    const older = await http()
      .get(`/api/v1/seller/orders?before=${sellerOrder.id}`)
      .set(bearer(seller))
      .expect(200);
    assert.ok(!older.body.items.some((item: { id: string }) => item.id === sellerOrder.id));
    await http().get('/api/v1/seller/orders?before=latest').set(bearer(seller)).expect(422);
    {
      // Notifications: the Seller Center asks for each order's summary and filters; older
      // clients get the plain items; « Tout marquer comme lu » clears the unread count.
      const plain = await http().get('/api/v1/notifications').set(bearer(seller)).expect(200);
      assert.ok(plain.body.items.every((item: object) => !('detail' in item)));
      const fresh = await http()
        .get('/api/v1/notifications?detail=1&unread=1&kind=NEW')
        .set(bearer(seller))
        .expect(200);
      const news = fresh.body.items.find(
        (item: { sellerOrderId: string }) => item.sellerOrderId === sellerOrder.id,
      );
      assert.equal(news.status, 'AWAITING_SELLER');
      assert.ok(news.detail.itemCount >= 1);
      assert.ok(news.detail.totalMinor > 0);
      assert.ok(news.detail.firstItem.fr.length > 0);
      assert.ok(
        fresh.body.items.every((item: { status: string }) => item.status === 'AWAITING_SELLER'),
      );
      await http().get('/api/v1/notifications?kind=OTHER').set(bearer(seller)).expect(422);
      await http().post('/api/v1/notifications/read-all').set(bearer(staff)).expect(403);
      const marked = await http()
        .post('/api/v1/notifications/read-all')
        .set(bearer(seller))
        .expect(200);
      assert.ok(marked.body.marked >= 1);
      const after = await http()
        .get('/api/v1/notifications?unread=1')
        .set(bearer(seller))
        .expect(200);
      assert.equal(after.body.unreadCount, 0);
      assert.equal(after.body.items.length, 0);
    }
    {
      // Order messages: the shop writes first, the customer answers in a word, each inbox shows
      // the news until read; a resend with the same request id adds nothing.
      const thread = `/api/v1/messages/orders/${sellerOrder.id}`;
      // The customer agrees to WhatsApp updates; the shop's message is sent there, once.
      assert.equal(
        (await http().get('/api/v1/account/whatsapp').set(bearer(customer)).expect(200)).body
          .optedIn,
        false,
      );
      await http()
        .post('/api/v1/account/whatsapp')
        .set(bearer(customer))
        .send({ optedIn: true })
        .expect(200);
      await http()
        .post('/api/v1/account/whatsapp')
        .set(bearer(seller))
        .send({ optedIn: true })
        .expect(403);
      await flush();
      whatsapps.length = 0;
      const first = { requestId: randomUUID(), body: 'Bonjour, livraison demain matin ?' };
      const opened = await http().post(thread).set(bearer(seller)).send(first).expect(200);
      assert.equal(opened.body.case.status, 'WAITING_CUSTOMER');
      await http().post(thread).set(bearer(seller)).send(first).expect(200);
      const customerInbox = (await http().get('/api/v1/messages').set(bearer(customer)).expect(200))
        .body;
      const mine = customerInbox.items.find(
        (item: { case: { sellerOrderId: string } }) => item.case.sellerOrderId === sellerOrder.id,
      );
      assert.equal(mine.unread, true);
      assert.equal(mine.last.attribution, 'SELLER');
      const answered = await http()
        .post(thread)
        .set(bearer(customer))
        .send({ requestId: randomUUID(), body: 'OK' })
        .expect(200);
      assert.deepEqual(
        answered.body.messages.map((m: { body: string }) => m.body),
        ['Bonjour, livraison demain matin ?', 'OK'],
      );
      const shopInbox = (await http().get('/api/v1/messages').set(bearer(seller)).expect(200)).body;
      assert.ok(shopInbox.unread >= 1);
      await http()
        .post(`/api/v1/messages/${opened.body.case.id}/read`)
        .set(bearer(seller))
        .expect(200);
      await flush();
      await flush();
      // Each side's phones hear of the other's message (owner, 2026-12-21), never its text.
      const ref = sellerOrder.id.slice(0, 8);
      const aboutThread = (to: string) =>
        pushes.filter((p) => p.to === to && p.data.path === `/messages/${sellerOrder.id}`);
      const toBuyer = aboutThread('ExponentPushToken[buyer-phone-01]');
      assert.equal(toBuyer.length, 1, 'one push for the shop message, the resend adds none');
      assert.match(toBuyer[0]?.title ?? '', /^ردّ عليك /);
      assert.equal(toBuyer[0]?.body, `بخصوص طلبك #${ref}.`);
      const toShop = aboutThread('ExponentPushToken[seller-phone-1]');
      assert.equal(toShop.length, 1);
      assert.equal(toShop[0]?.title, `Nouveau message · commande #${ref}`);
      assert.match(toShop[0]?.body ?? '', / vous a écrit\. Touchez pour répondre\.$/);
      assert.ok(!pushes.some((p) => /livraison demain/.test(p.body) || p.body === 'OK'));
      const shopMessages = whatsapps.filter((m) => m.template === 'atlas_shop_message');
      assert.equal(shopMessages.length, 1, 'one WhatsApp for the shop message, none for the reply');
      assert.match(shopMessages[0]?.to ?? '', /^\+2135[0-9]{8}$|^\+213[67][0-9]{8}$/);
      assert.equal(shopMessages[0]?.params[2], 'Bonjour, livraison demain matin ?');
      const logged = await pool.query<{ status: string }>(
        `SELECT status FROM platform.whatsapp_messages WHERE seller_order_id = $1
           AND template = 'atlas_shop_message'`,
        [sellerOrder.id],
      );
      assert.deepEqual(
        logged.rows.map((r) => r.status),
        ['SENT'],
      );
      const log = (await http().get('/api/v1/admin/whatsapp').set(bearer(staff)).expect(200)).body;
      assert.ok(log.items.some((m: { toPhone: string }) => m.toPhone.includes('•')));
      const after = (await http().get('/api/v1/messages').set(bearer(seller)).expect(200)).body;
      assert.equal(
        after.items.find((item: { case: { id: string } }) => item.case.id === opened.body.case.id)
          .unread,
        false,
      );
      await http()
        .post(thread)
        .set(bearer(staff))
        .send({ requestId: randomUUID(), body: 'Bonjour' })
        .expect(403);
      await http()
        .post(thread)
        .set(bearer(customer))
        .send({ requestId: randomUUID(), body: '   ' })
        .expect(422);
    }
    {
      // Chat before an order: the shop's phones, then the client's (owner, 2026-12-21).
      const chat = (
        await http()
          .post(`/api/v1/shop-chat/shops/${sellerSlug}`)
          .set(bearer(customer))
          .send({ body: 'Vous avez la taille M ?' })
          .expect(200)
      ).body as { id: string };
      const chatPath = `/messages/chat?thread=${chat.id}`;
      const aboutChat = (to: string) =>
        pushes.filter((p) => p.to === to && p.data.path === chatPath);
      assert.deepEqual(
        aboutChat('ExponentPushToken[seller-phone-1]').map((p) => [p.title, p.body]),
        [
          [
            'Nouveau message d’un client',
            'Une question avant de commander. Touchez pour répondre.',
          ],
        ],
      );
      assert.equal(aboutChat('ExponentPushToken[buyer-phone-01]').length, 0);
      await http()
        .post(`/api/v1/shop-chat/${chat.id}`)
        .set(bearer(seller))
        .send({ body: 'Oui, en M.' })
        .expect(200);
      assert.deepEqual(
        aboutChat('ExponentPushToken[buyer-phone-01]').map((p) => p.body),
        ['اضغط لقراءة الرد.'],
      );
      // « À répondre » (owner, 2026-12-23): waiting until the shop answers or closes it.
      const waiting = async () =>
        (await http().get('/api/v1/seller/messages/waiting').set(bearer(seller)).expect(200))
          .body as {
          count: number;
          items: {
            kind: string;
            threadId: string;
            name: string | null;
            body: string;
            at: string;
          }[];
        };
      const mine = async () =>
        (await waiting()).items.find((i) => i.kind === 'SHOP' && i.threadId === chat.id);
      assert.equal(await mine(), undefined);
      const ask = (text: string) =>
        http()
          .post(`/api/v1/shop-chat/${chat.id}`)
          .set(bearer(customer))
          .send({ body: text })
          .expect(200);
      await ask('Et en bleu ?');
      const asked = await mine();
      assert.equal(asked?.body, 'Et en bleu ?');
      // Reading is not answering: it still waits.
      await http().get(`/api/v1/shop-chat/${chat.id}`).set(bearer(seller)).expect(200);
      assert.ok(await mine());
      const close = (at: string | undefined) =>
        http()
          .post('/api/v1/seller/messages/close')
          .set(bearer(seller))
          .send({ kind: 'SHOP', threadId: chat.id, at });
      // A message that arrived while the shop was closing an older one is not hidden.
      await ask('Vous êtes là ?');
      await close(asked?.at).expect(200);
      assert.equal((await mine())?.body, 'Vous êtes là ?');
      // The time as the pages show it (milliseconds) closes it too.
      await close(new Date((await mine())?.at ?? '').toISOString()).expect(200);
      assert.equal(await mine(), undefined);
      // The customer writes again: it opens again by itself.
      await ask('Merci !');
      assert.equal((await mine())?.body, 'Merci !');
      const before = (await waiting()).count;
      await close((await mine())?.at).expect(200);
      assert.equal((await waiting()).count, before - 1);
      // Only the shop's own conversations; never a customer.
      await http()
        .post('/api/v1/seller/messages/close')
        .set(bearer(seller))
        .send({ kind: 'ORDER', threadId: chat.id })
        .expect(404);
      await http().get('/api/v1/seller/messages/waiting').set(bearer(customer)).expect(403);
      // An order's conversation follows the same rule, with the customer's short name.
      const orderChat = `/api/v1/messages/orders/${sellerOrder.id}`;
      await http()
        .post(orderChat)
        .set(bearer(customer))
        .send({ requestId: randomUUID(), body: 'Livré quand ?' })
        .expect(200);
      const order = (await waiting()).items.find((i) => i.kind === 'ORDER');
      assert.equal(order?.body, 'Livré quand ?');
      assert.match(order?.name ?? '', /\S/);
      await http()
        .post(orderChat)
        .set(bearer(seller))
        .send({ requestId: randomUUID(), body: 'Demain.' })
        .expect(200);
      assert.equal(
        (await waiting()).items.some((i) => i.kind === 'ORDER' && i.threadId === order?.threadId),
        false,
      );
      // An answered conversation closes too (owner, 2026-12-24); a new message opens it again.
      const closed = async () =>
        ((await waiting()) as unknown as { closed: string[] }).closed.includes(
          order?.threadId ?? '',
        );
      assert.equal(await closed(), false);
      await http()
        .post('/api/v1/seller/messages/close')
        .set(bearer(seller))
        .send({ kind: 'ORDER', threadId: order?.threadId })
        .expect(200);
      assert.equal(await closed(), true);
      await http()
        .post(orderChat)
        .set(bearer(customer))
        .send({ requestId: randomUUID(), body: 'Merci, à demain.' })
        .expect(200);
      assert.equal(await closed(), false);
      await http()
        .post(orderChat)
        .set(bearer(seller))
        .send({ requestId: randomUUID(), body: 'À demain.' })
        .expect(200);
    }
    // Private team notes on the order: call outcomes and free text, never shown to the customer.
    const notes = `/api/v1/seller/orders/${sellerOrder.id}/notes`;
    assert.deepEqual((await http().get(notes).set(bearer(seller)).expect(200)).body.items, []);
    await http().post(notes).set(bearer(seller)).send({ kind: 'NOTE' }).expect(422);
    await http().post(notes).set(bearer(customer)).send({ kind: 'CALL_NO_ANSWER' }).expect(403);
    await http().post(notes).set(bearer(seller)).send({ kind: 'CALL_NO_ANSWER' }).expect(201);
    const confirmedCall = await http()
      .post(notes)
      .set(bearer(seller))
      .send({ kind: 'CALL_CONFIRMED', body: 'Livraison après 17 h' })
      .expect(201);
    assert.equal(confirmedCall.body.author, 'boutique@example.dz');
    const noteList = (await http().get(notes).set(bearer(seller)).expect(200)).body.items;
    assert.deepEqual(
      noteList.map((note: { kind: string; body: string | null }) => [note.kind, note.body]),
      [
        ['CALL_NO_ANSWER', null],
        ['CALL_CONFIRMED', 'Livraison après 17 h'],
      ],
    );
    const customerView = await http()
      .get(`/api/v1/orders/${order.body.id}`)
      .set(bearer(customer))
      .expect(200);
    assert.ok(!JSON.stringify(customerView.body).includes('Livraison après 17 h'));
    await http()
      .get('/api/v1/seller/orders/00000000-0000-4000-8000-000000000000/notes')
      .set(bearer(seller))
      .expect(404);

    // Team: the owner invites a member who handles orders but cannot change offers or the team.
    await http()
      .post('/api/v1/seller/team/invite')
      .set(bearer(customer))
      .send({ email: 'equipe@example.dz' })
      .expect(403);
    const sentBeforeInvite = mailer.sent.length;
    const invited = await http()
      .post('/api/v1/seller/team/invite')
      .set(bearer(seller))
      .send({ email: 'equipe@example.dz', locale: 'fr' })
      .expect(201);
    await http()
      .post('/api/v1/seller/team/invite')
      .set(bearer(seller))
      .send({ email: 'equipe@example.dz' })
      .expect(409);
    await settle(() => mailer.sent.length > sentBeforeInvite);
    const invitation = mailer.sent.find((mail) => mail.to === 'equipe@example.dz');
    assert.match(invitation?.subject ?? '', /Boutique Tlemcen/);
    const inviteToken = /reset-password\?token=([A-Za-z0-9_-]{43})&lang=fr&welcome=1/.exec(
      invitation?.text ?? '',
    )?.[1];
    assert.ok(inviteToken, 'invitation link');
    await http()
      .post('/api/v1/auth/password/reset')
      .send({ token: inviteToken, password })
      .expect(200);
    const member = await mfaLogin('equipe@example.dz');
    const memberAccount = await http()
      .get('/api/v1/seller/account')
      .set(bearer(member))
      .expect(200);
    assert.equal(memberAccount.body.role, 'STAFF');
    assert.equal(memberAccount.body.sellerId, sellerId);
    assert.equal(
      (await http().get('/api/v1/seller/account').set(bearer(seller)).expect(200)).body.role,
      'OWNER',
    );
    await http().get(`/api/v1/seller/orders/${sellerOrder.id}`).set(bearer(member)).expect(200);
    await http()
      .post(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(member))
      .send({})
      .expect(403);
    await http().get('/api/v1/seller/team').set(bearer(member)).expect(403);
    const team = await http().get('/api/v1/seller/team').set(bearer(seller)).expect(200);
    assert.deepEqual(
      team.body.items.map((item: { email: string; role: string; pending: boolean }) => [
        item.email,
        item.role,
        item.pending,
      ]),
      [
        ['boutique@example.dz', 'OWNER', false],
        ['equipe@example.dz', 'STAFF', false],
      ],
    );
    await http()
      .post(`/api/v1/seller/team/${invited.body.userId}/remove`)
      .set(bearer(seller))
      .expect(200);
    await http().get('/api/v1/seller/account').set(bearer(member)).expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'equipe@example.dz', password })
      .expect(401);
    await http()
      .post(`/api/v1/seller/team/${invited.body.userId}/remove`)
      .set(bearer(seller))
      .expect(404);
    // The removed member's account is erased: the same address can be invited again.
    const reinvited = await http()
      .post('/api/v1/seller/team/invite')
      .set(bearer(seller))
      .send({ email: 'equipe@example.dz', locale: 'fr' })
      .expect(201);
    assert.notEqual(reinvited.body.userId, invited.body.userId);
    const teamAfter = await http().get('/api/v1/seller/team').set(bearer(seller)).expect(200);
    assert.deepEqual(
      teamAfter.body.items.map((item: { email: string; pending: boolean }) => [
        item.email,
        item.pending,
      ]),
      [
        ['boutique@example.dz', false],
        ['equipe@example.dz', true],
      ],
    );
    await http()
      .post(`/api/v1/seller/team/${reinvited.body.userId}/remove`)
      .set(bearer(seller))
      .expect(200);
    // The order keeps the seller's legal identity and stated delivery time (printed summary).
    assert.equal(sellerOrder.snapshot.sellerLegal.registerNumber, '13/AR-0012345');
    assert.equal(sellerOrder.snapshot.sellerLegal.address, '7 boulevard Colonel Lotfi, Tlemcen');
    assert.deepEqual(sellerOrder.snapshot.deliveryRate.deliveryDays, { min: 2, max: 4 });

    // The seller is emailed through the retrying outbox, then reminded once while it waits.
    await flush();
    assert.ok(
      mailer.sent.some(
        (mail) => mail.to === 'boutique@example.dz' && /Nouvelle commande/.test(mail.subject),
      ),
    );
    // The seller's phone gets it too and opens the order; a phone that is gone is forgotten.
    const sellerPush = pushes.find((push) => push.to === 'ExponentPushToken[seller-phone-1]');
    assert.equal(sellerPush?.title, 'Nouvelle commande');
    assert.match(sellerPush?.body ?? '', /^Commande de .+ DA à accepter avant le /);
    assert.deepEqual(sellerPush?.data, { path: `/seller/order/${sellerOrder.id}` });
    // (The buyer's phone heard only of the shop's message above, not of the order.)
    assert.ok(
      !pushes.some(
        (push) =>
          push.to === 'ExponentPushToken[buyer-phone-01]' &&
          !push.data.path.startsWith('/messages/'),
      ),
    );
    const phones = async () =>
      (
        await pool.query<{ token: string }>(
          'SELECT token FROM identity.push_devices ORDER BY token',
        )
      ).rows.map((row) => row.token);
    assert.deepEqual(await phones(), [
      'ExponentPushToken[buyer-phone-01]',
      'ExponentPushToken[seller-phone-1]',
    ]);
    const pushedBefore = pushes.length;
    assert.equal(await dispatcher.remind(0), 1);
    assert.equal(await dispatcher.remind(0), 0);
    {
      // By phone too, then once a day; the team is told once, on the second day (2026-12-24).
      const asked = () =>
        pushes.slice(pushedBefore).filter((p) => p.title === 'Un client attend votre réponse');
      assert.deepEqual(
        asked().map((p) => p.to),
        ['ExponentPushToken[seller-phone-1]'],
      );
      const toTeam = () => mailer.sent.filter((m) => /À appeler : /.test(m.subject));
      assert.equal(toTeam().length, 0);
      const nextDay = () =>
        pool.query(
          "UPDATE commerce.seller_order_reminders SET sent_at = sent_at - interval '21 hours'",
        );
      await nextDay();
      assert.equal(await dispatcher.remind(0), 1);
      await settle(() => toTeam().length > 0);
      const told = toTeam().length;
      assert.match(toTeam()[0]?.text ?? '', /\/admin\/orders\//);
      assert.equal(asked().length, 2);
      await pool.query(
        "UPDATE commerce.seller_order_reminders SET sent_at = clock_timestamp() + interval '1 day'",
      );
      assert.equal(await dispatcher.remind(0, -48), 1);
      assert.equal(toTeam().length, told);
    }

    // « Changer d'espace »: client ⇄ shop without signing out; the shop asks for the code
    // unless this sign-in already gave it; the old sign-in ends.
    const switchTo = (token: string, body: object, status = 200) =>
      http().post('/api/v1/auth/session/switch').set(bearer(token)).send(body).expect(status);
    const shopper = (
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'boutique@example.dz', password, space: 'customer' })
        .expect(200)
    ).body.accessToken as string;
    assert.equal((await switchTo(shopper, { space: 'seller_user' })).body.status, 'MFA_REQUIRED');
    const shopSecret = secrets.get('boutique@example.dz');
    assert.ok(shopSecret);
    const toShop = await switchTo(shopper, {
      space: 'seller_user',
      totpCode: totpCode(shopSecret, step + 1),
    });
    assert.equal(toShop.body.status, 'AUTHENTICATED');
    await http().get('/api/v1/seller/account').set(bearer(shopper)).expect(401);
    await http().get('/api/v1/seller/account').set(bearer(toShop.body.accessToken)).expect(200);
    const toClient = await switchTo(toShop.body.accessToken, { space: 'customer' });
    assert.equal(toClient.body.status, 'AUTHENTICATED');
    // Back to the shop: this sign-in already gave the code.
    const backToShop = await switchTo(toClient.body.accessToken, { space: 'seller_user' });
    assert.equal(backToShop.body.status, 'AUTHENTICATED');
    await switchTo(backToShop.body.accessToken, { space: 'staff' }, 403);

    // The team's phones hear once about what started waiting (shop, products…), in one line.
    await registerPhone('ExponentPushToken[staff-phone-01]', staff);
    assert.ok((await dispatcher.staffAlerts()) > 0);
    const staffPush = pushes.find((push) => push.to === 'ExponentPushToken[staff-phone-01]');
    assert.equal(staffPush?.title, 'Atlas DZ · à traiter');
    assert.match(staffPush?.body ?? '', /^\d+ [^\d·]+( · \d+ [^\d·]+)*$/);
    assert.deepEqual(staffPush?.data, { path: '/admin-home' });
    assert.ok(
      !pushes.some(
        (push) =>
          push.to === 'ExponentPushToken[seller-phone-1]' && push.data.path === '/admin-home',
      ),
    );
    assert.equal(await dispatcher.staffAlerts(), 0);
    await http()
      .post('/api/v1/push-devices/remove')
      .set(bearer(staff))
      .send({ token: 'ExponentPushToken[staff-phone-01]' })
      .expect(204);

    // Orders desk: staff find any order by reference, buyer email or phone, open it (the view
    // is audited); sellers cannot; work lists filter it.
    const desk = (query: string) =>
      http().get(`/api/v1/admin/orders${query}`).set(bearer(staff)).expect(200);
    const onDesk = (body: { items: { sellerOrderId: string }[] }) =>
      body.items.some((item) => item.sellerOrderId === sellerOrder.id);
    await http().get('/api/v1/admin/orders').set(bearer(seller)).expect(403);
    assert.ok(onDesk((await desk('')).body));
    assert.ok(onDesk((await desk(`?q=${(sellerOrder.id as string).slice(0, 8)}`)).body));
    assert.ok(onDesk((await desk('?q=CLIENT@example.dz')).body));
    const contactPhone = sellerView.body.deliveryContact.phone as string;
    assert.ok(onDesk((await desk(`?q=0${contactPhone.slice(-9)}`)).body));
    assert.ok(onDesk((await desk('?view=open')).body));
    assert.ok(!onDesk((await desk('?view=closed')).body));
    await http().get('/api/v1/admin/orders?view=nope').set(bearer(staff)).expect(422);
    await http().get('/api/v1/admin/orders?q=ab').set(bearer(staff)).expect(422);
    const row = (await desk(`?q=${sellerOrder.id}`)).body.items[0];
    assert.equal(row.buyer.email, 'client@example.dz');
    assert.equal(row.live, true);
    assert.equal(row.status, 'AWAITING_SELLER');
    const opened = await desk(`/${sellerOrder.id}`);
    assert.equal(opened.body.order.id, sellerOrder.id);
    assert.equal(opened.body.buyerEmail, 'client@example.dz');
    assert.equal(opened.body.seller.id, account.body.sellerId);
    assert.equal(opened.body.order.deliveryContact.phone, contactPhone);
    await http().get(`/api/v1/admin/orders/${randomUUID()}`).set(bearer(staff)).expect(404);
    assert.equal(
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM platform.audit_events
           WHERE action = 'admin.order_viewed' AND entity_id = $1`,
          [sellerOrder.id],
        )
      ).rows[0]?.n,
      1,
    );
    // To-do dashboard: queue counts for the menu (any staff), daily trends of real orders.
    await http().get('/api/v1/admin/dashboard/queues').set(bearer(seller)).expect(403);
    const queues = (
      await http().get('/api/v1/admin/dashboard/queues').set(bearer(staff)).expect(200)
    ).body;
    assert.deepEqual(Object.keys(queues).sort(), [
      'escalations',
      'lateOrders',
      'offers',
      'products',
      'profiles',
      'reports',
      'sellers',
    ]);
    const week = (
      await http().get('/api/v1/admin/dashboard/trends?days=7').set(bearer(staff)).expect(200)
    ).body.days as { day: string; orders: number }[];
    assert.equal(week.length, 7);
    assert.ok(week.reduce((sum, day) => sum + day.orders, 0) >= 1, 'today counts the new order');
    assert.equal(
      (await http().get('/api/v1/admin/dashboard/trends').set(bearer(staff)).expect(200)).body.days
        .length,
      30,
    );
    await http().get('/api/v1/admin/dashboard/trends?days=5').set(bearer(staff)).expect(422);
    const todo = (await http().get('/api/v1/admin/dashboard').set(bearer(staff)).expect(200)).body;
    assert.equal(typeof todo.lateOrders, 'number');
    assert.equal(typeof todo.openEscalations, 'number');
    // Seller performance: 90 days of real orders per shop; no flag without enough data.
    await http().get('/api/v1/admin/sellers/performance').set(bearer(seller)).expect(403);
    const performance = (
      await http()
        .get(`/api/v1/admin/sellers/performance?sellerId=${account.body.sellerId}`)
        .set(bearer(staff))
        .expect(200)
    ).body;
    assert.equal(performance.days, 90);
    assert.equal(performance.items.length, 1);
    assert.equal(performance.items[0].received >= 1, true);
    assert.equal(performance.items[0].acceptanceRate, null, 'too few decided orders to judge');
    assert.deepEqual(performance.items[0].flags, []);
    await http()
      .get('/api/v1/admin/sellers/performance?sellerId=nope')
      .set(bearer(staff))
      .expect(422);
    assert.equal(
      mailer.sent.filter(
        (mail) =>
          mail.to === 'boutique@example.dz' && /Rappel : commande à accepter/.test(mail.subject),
      ).length,
      3,
    );

    // Cart reminders (owner, 2026-12-18): one e-mail and one push for a cart that waited,
    // never when turned off, and not again for the same cart.
    const cartBefore = await http().get('/api/v1/cart').set(bearer(customer)).expect(200);
    await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(customer))
      .send({ quantity: 1, expectedVersion: cartBefore.body.version })
      .expect(200);
    const reminders = (enabled: boolean) =>
      http()
        .post('/api/v1/account/cart-reminders')
        .set(bearer(customer))
        .send({ enabled })
        .expect(200);
    await reminders(false);
    assert.deepEqual(
      (await http().get('/api/v1/account/cart-reminders').set(bearer(customer)).expect(200)).body,
      { enabled: false },
    );
    await http()
      .post('/api/v1/account/cart-reminders')
      .set(bearer(customer))
      .send({ enabled: 'no' })
      .expect(422);
    const mailsWhileOff = mailer.sent.length;
    await dispatcher.cartReminders(0);
    assert.ok(!mailer.sent.slice(mailsWhileOff).some((mail) => mail.to === 'client@example.dz'));
    await reminders(true);
    const mailsBeforeCart = mailer.sent.length;
    const pushesBeforeCart = pushes.length;
    assert.ok((await dispatcher.cartReminders(0)) >= 1);
    assert.equal(await dispatcher.cartReminders(0), 0);
    assert.ok(
      mailer.sent
        .slice(mailsBeforeCart)
        .some((mail) => mail.to === 'client@example.dz' && mail.text.includes('/cart')),
    );
    assert.deepEqual(
      pushes
        .slice(pushesBeforeCart)
        .filter((push) => push.to === 'ExponentPushToken[buyer-phone-01]')
        .map((push) => push.data),
      [{ path: '/cart' }],
    );
    // Later checks read the buyer’s next order notification first.
    pushes.splice(pushesBeforeCart);
    // Once a day after that (owner, 2026-12-24): a notification, without a second e-mail.
    // (The cart itself is of today: this buyer has ordered since any earlier date.)
    const age = (hours: number) =>
      pool.query(
        `UPDATE commerce.carts SET reminded_at = clock_timestamp() - make_interval(hours => $1)
         WHERE customer_id = (SELECT user_id FROM identity.password_credentials
           WHERE email = 'client@example.dz')`,
        [hours],
      );
    const daily = async () => {
      const [mails, before] = [mailer.sent.length, pushes.length];
      await dispatcher.cartReminders(0);
      return {
        mails: mailer.sent.slice(mails).filter((mail) => mail.to === 'client@example.dz').length,
        pushes: pushes
          .splice(before)
          .filter((push) => push.to === 'ExponentPushToken[buyer-phone-01]').length,
      };
    };
    await age(24);
    assert.deepEqual(await daily(), { mails: 0, pushes: 1 });
    assert.deepEqual(await daily(), { mails: 0, pushes: 0 });
    await age(20);
    assert.deepEqual(await daily(), { mails: 0, pushes: 0 });

    // Deals list (owner, 2026-12-20): on by default; a DEALS announcement reaches every client
    // who has not turned it off (inbox + e-mail with how to stop); ALL still reaches everyone.
    const deals = () => http().get('/api/v1/account/deals').set(bearer(customer)).expect(200);
    assert.deepEqual((await deals()).body, { enabled: true });
    await http()
      .post('/api/v1/account/deals')
      .set(bearer(customer))
      .send({ enabled: true, source: 'EMAIL' })
      .expect(422);
    await http()
      .post('/api/v1/account/deals')
      .set(bearer(customer))
      .send({ enabled: true, extra: 1 })
      .expect(422);
    const words = (fr: string) => ({ fr, ar: fr, en: fr });
    const announce = (audience: 'ALL' | 'DEALS') =>
      http()
        .post('/api/v1/admin/announcements')
        .set(bearer(staff))
        .send({
          title: words(`Bon plan ${audience}`),
          body: words('Promo'),
          path: '/flash',
          audience,
        });
    const inboxTitles = async () =>
      (await http().get('/api/v1/inbox').set(bearer(customer)).expect(200)).body.items.map(
        (item: { title: { fr: string } }) => item.title.fr,
      );
    const mailsBeforeDeals = mailer.sent.length;
    const dealsSent = (await announce('DEALS').expect(201)).body;
    assert.ok(dealsSent.recipients >= 1);
    assert.ok((await inboxTitles()).includes('Bon plan DEALS'));
    const dealsMail = mailer.sent
      .slice(mailsBeforeDeals)
      .find((mail) => mail.to === 'client@example.dz');
    assert.ok(dealsMail?.text.includes('/flash') && dealsMail.text.includes('/account'));
    await http()
      .post('/api/v1/account/deals')
      .set(bearer(customer))
      .send({ enabled: false })
      .expect(200);
    assert.deepEqual((await deals()).body, { enabled: false });
    await pool.query("DELETE FROM commerce.customer_inbox WHERE kind = 'ANNOUNCEMENT'");
    const mailsAfterOptOut = mailer.sent.length;
    await announce('DEALS').expect(201);
    assert.ok(!(await inboxTitles()).includes('Bon plan DEALS'));
    assert.ok(!mailer.sent.slice(mailsAfterOptOut).some((mail) => mail.to === 'client@example.dz'));
    await http()
      .post('/api/v1/account/deals')
      .set(bearer(customer))
      .send({ enabled: true, source: 'ACCOUNT' })
      .expect(200);
    assert.deepEqual((await deals()).body, { enabled: true });
    await announce('ALL').expect(201);
    assert.ok((await inboxTitles()).includes('Bon plan ALL'));
    await announce('SOME' as 'ALL').expect(422);
    // The inbox checks below expect the cart reminder next to the new product.
    await pool.query("DELETE FROM commerce.customer_inbox WHERE kind = 'ANNOUNCEMENT'");

    // Followed shops on the phone (owner, 2026-12-18): a new product reaches each follower's
    // phone, opening it, at most once a day per shop.
    await http().put(`/api/v1/follows/${sellerSlug}`).set(bearer(customer)).expect(200);
    const followerPush = new PushNotifier(
      pool,
      pushTransport,
      createTestLogger({ service: 'push-test', environment: 'test', level: 'silent' }),
    );
    const followerInbox = new CustomerInbox(
      pool,
      createTestLogger({ service: 'inbox-test', environment: 'test', level: 'silent' }),
    );
    const pushesBeforeNew = pushes.length;
    await followerPush.newFromFollowedShop(await followerInbox.newFromFollowedShop(offer.body.id));
    assert.equal(await followerInbox.newFromFollowedShop(offer.body.id), null);
    const newProduct = pushes
      .slice(pushesBeforeNew)
      .filter((push) => push.to === 'ExponentPushToken[buyer-phone-01]');
    assert.equal(newProduct.length, 1);
    assert.deepEqual(newProduct[0]?.data, { path: `/product/${productSlug}` });
    pushes.splice(pushesBeforeNew);
    await http().delete(`/api/v1/follows/${sellerSlug}`).set(bearer(customer)).expect(200);

    // The in-app notifications (owner, 2026-12-18): the cart reminder and the new product are in
    // the client's inbox, newest first, unread until opened.
    const clientInbox = await http().get('/api/v1/inbox').set(bearer(customer)).expect(200);
    const kinds = (clientInbox.body.items as { kind: string; path: string }[]).map((item) => [
      item.kind,
      item.path,
    ]);
    assert.deepEqual(kinds.slice(0, 2), [
      ['NEW_FROM_SHOP', `/product/${productSlug}`],
      ['CART', '/cart'],
    ]);
    assert.ok(clientInbox.body.unreadCount >= 2);
    // The shop's answer about the order, written by the database as it was sent.
    assert.ok(kinds.some(([kind, path]) => kind === 'MESSAGE' && path?.startsWith('/messages/')));
    assert.equal(clientInbox.body.items[0].title.fr.startsWith('Nouveauté chez'), true);
    await http()
      .post('/api/v1/inbox/read')
      .set(bearer(customer))
      .send({ id: clientInbox.body.items[0].id })
      .expect(200);
    await http().post('/api/v1/inbox/read-all').set(bearer(customer)).send({}).expect(200);
    assert.equal(
      (await http().get('/api/v1/inbox').set(bearer(customer)).expect(200)).body.unreadCount,
      0,
    );
    await http().get('/api/v1/inbox').set(bearer(seller)).expect(403);

    // Low-stock alerts (owner, 2026-12-18): the shop's offer at or below its threshold (5 by
    // default) is e-mailed once; 0 turns them off.
    assert.deepEqual(
      (await http().get('/api/v1/seller/low-stock').set(bearer(seller)).expect(200)).body,
      { threshold: 5 },
    );
    const mailsBeforeLow = mailer.sent.length;
    assert.ok((await dispatcher.lowStock()) >= 1);
    assert.equal(await dispatcher.lowStock(), 0);
    assert.ok(
      mailer.sent
        .slice(mailsBeforeLow)
        .some((mail) => mail.to === 'boutique@example.dz' && /Stock bas/.test(mail.subject)),
    );
    await http()
      .post('/api/v1/seller/low-stock')
      .set(bearer(seller))
      .send({ threshold: 1000 })
      .expect(422);
    await http().get('/api/v1/seller/low-stock').set(bearer(customer)).expect(403);
    await http()
      .post('/api/v1/seller/low-stock')
      .set(bearer(seller))
      .send({ threshold: 0 })
      .expect(200);
    assert.equal(
      (await http().get('/api/v1/seller/low-stock').set(bearer(seller)).expect(200)).body.threshold,
      0,
    );
    await http()
      .post('/api/v1/seller/low-stock')
      .set(bearer(seller))
      .send({ threshold: 5 })
      .expect(200);

    // No limit on orders in progress (owner, 2026-12-17): a brand-new account orders again.
    const cart2 = await http().get('/api/v1/cart').set(bearer(customer)).expect(200);
    const refilled = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(customer))
      .send({ quantity: 1, expectedVersion: cart2.body.version })
      .expect(200);
    const contact2 = {
      recipientName: 'Amina B.',
      phone: '0555000000',
      addressLine: '12 rue des Oliviers',
      city: 'Tlemcen',
    };
    // « Acheter » (owner, 2026-12-17): only offers that are in the cart can be bought alone.
    await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(customer))
      .send({
        expectedCartVersion: refilled.body.version,
        destinationId: destination.id,
        deliveryContact: contact2,
        onlyOfferIds: [randomUUID()],
      })
      .expect(409);
    const quote2 = await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(customer))
      .send({
        expectedCartVersion: refilled.body.version,
        destinationId: destination.id,
        deliveryContact: contact2,
        onlyOfferIds: [offer.body.id],
      })
      .expect(201);
    assert.deepEqual(quote2.body.onlyOfferIds, [offer.body.id]);
    const secondOrder = await http()
      .post(`/api/v1/checkout/quotes/${quote2.body.id}/place`)
      .set(bearer(customer))
      .set('Idempotency-Key', quote2.body.id)
      .send({})
      .expect(200);
    assert.notEqual(secondOrder.body.id, order.body.id);
    // The client changes their mind: cancelled before acceptance, its stock comes back.
    const secondPart = secondOrder.body.sellerOrders[0];
    await http()
      .post(`/api/v1/orders/seller-orders/${secondPart.id}/cancel`)
      .set(bearer(customer))
      .send({ expectedVersion: secondPart.version })
      .expect(200);
    // A light caller can ask only for the newest order.
    const newest = await http().get('/api/v1/orders?limit=1').set(bearer(customer)).expect(200);
    assert.equal(newest.body.items.length, 1);
    await http().get('/api/v1/orders?limit=0').set(bearer(customer)).expect(422);
    await http().get('/api/v1/orders?limit=51').set(bearer(customer)).expect(422);
    // Retrying the already-placed first quote still returns the same order.
    await http()
      .post(`/api/v1/checkout/quotes/${quote.body.id}/place`)
      .set(bearer(customer))
      .set('Idempotency-Key', quote.body.id)
      .send({})
      .expect(200);

    const signal = await http()
      .get(`/api/v1/seller/orders/${sellerOrder.id}/customer-signal`)
      .set(bearer(seller))
      .expect(200);
    assert.deepEqual(signal.body, {
      phoneVerified: true,
      emailVerified: true,
      deliveryPhoneVerified: true,
      deliveredOrders: 0,
      failedDeliveries: 0,
      recentFailedDeliveries: 0,
      cancelledOrders: 1, // the second order, cancelled by the client above
      accountAgeDays: 0,
      // The dispatcher already sent the order email and texted the confirmation link.
      buyerConfirmation: { answer: null, answeredAt: null, smsSent: true },
    });
    assert.equal(sellerOrder.delivery, 'SELLER_DELIVERY');

    // Seller fulfils: a test shipment method is refused on a live order.
    const transition = (body: Record<string, unknown>, status = 200) =>
      http()
        .post(`/api/v1/seller/orders/${sellerOrder.id}/transition`)
        .set(bearer(seller))
        .send(body)
        .expect(status);
    // No « Accepter » before the client confirmed (owner, 2026-12-12): 48 h to confirm.
    const early = await transition({ action: 'ACCEPT', expectedVersion: 1 }, 409);
    assert.equal(early.body.code, 'CUSTOMER_CONFIRMATION_REQUIRED');
    const waiting = (
      await http().get(`/api/v1/seller/orders/${sellerOrder.id}`).set(bearer(seller)).expect(200)
    ).body;
    // The client reaches the shop by phone from their order (owner, 2026-12-12).
    assert.deepEqual(waiting.sellerPhones, ['213555123456']);
    assert.deepEqual(waiting.customerConfirmation, {
      confirmedAt: null,
      by: null,
      disowned: false,
      shopConfirmedAt: null,
      shopChannel: null,
    });
    assert.equal(
      Date.parse(waiting.acceptanceDeadline) - Date.parse(waiting.createdAt),
      48 * 3_600_000,
    );
    const shopConfirms = `/api/v1/seller/orders/${sellerOrder.id}/customer-confirmed`;
    await http().post(shopConfirms).set(bearer(customer)).send({}).expect(403);
    await http()
      .post(shopConfirms)
      .set(bearer(seller))
      .send({ channel: 'SMS' })
      .expect((res) => assert.equal(res.body.code, 'VALIDATION_FAILED'));
    // Only the shop's own check opens « Accepter » (owner, 2026-12-18): by WhatsApp here.
    const confirmedByShop = (
      await http()
        .post(shopConfirms)
        .set(bearer(seller))
        .send({ channel: 'WHATSAPP', note: 'Client joint, adresse vérifiée' })
        .expect(200)
    ).body;
    assert.equal(confirmedByShop.customerConfirmation.by, 'SELLER');
    assert.equal(confirmedByShop.customerConfirmation.shopChannel, 'WHATSAPP');
    assert.ok(confirmedByShop.customerConfirmation.shopConfirmedAt);
    const notesAfter = (
      await http()
        .get(`/api/v1/seller/orders/${sellerOrder.id}/notes`)
        .set(bearer(seller))
        .expect(200)
    ).body.items as { kind: string; body: string | null }[];
    assert.ok(
      notesAfter.some(
        (n) => n.kind === 'WHATSAPP_CONFIRMED' && n.body === 'Client joint, adresse vérifiée',
      ),
    );
    assert.ok(confirmedByShop.customerConfirmation.confirmedAt);
    // The shop's usual window now runs from the confirmation.
    assert.ok(
      Date.parse(confirmedByShop.acceptanceDeadline) >
        Date.parse(confirmedByShop.customerConfirmation.confirmedAt),
    );
    // The shop picks the courier at acceptance and keeps it as default (owner, 2026-12-12).
    const carriersUrl = '/api/v1/seller/delivery/carriers';
    const offered = (await http().get(carriersUrl).set(bearer(seller)).expect(200)).body;
    assert.ok(offered.options.some((o: { choice: { kind: string } }) => o.choice.kind === 'SHOP'));
    assert.equal(offered.default, null);
    await transition(
      { action: 'ACCEPT', expectedVersion: 1, carrier: { kind: 'OWN', provider: 'yalidine' } },
      409,
    );
    await transition({
      action: 'ACCEPT',
      expectedVersion: 1,
      carrier: { kind: 'OTHER', name: 'ZR Express' },
      rememberDefault: true,
    });
    const accepted = (
      await http().get(`/api/v1/seller/orders/${sellerOrder.id}`).set(bearer(seller)).expect(200)
    ).body;
    assert.deepEqual(accepted.carrier, {
      choice: { kind: 'OTHER', name: 'ZR Express' },
      label: 'ZR Express',
    });
    assert.deepEqual((await http().get(carriersUrl).set(bearer(seller)).expect(200)).body.default, {
      kind: 'OTHER',
      name: 'ZR Express',
    });
    await http()
      .post(`${carriersUrl}/default`)
      .set(bearer(seller))
      .send({ carrier: { kind: 'SHOP' } })
      .expect(200);
    // The buyer's phone hears it in the buyer's language and opens the order.
    await flush();
    const buyerPush = pushes.find(
      (push) =>
        push.to === 'ExponentPushToken[buyer-phone-01]' && push.data.path.startsWith('/order/'),
    );
    assert.equal(buyerPush?.title, 'طلبك');
    assert.match(buyerPush?.body ?? '', /قبل طلبك/);
    assert.deepEqual(buyerPush?.data, { path: `/order/${order.body.id}` });
    // Only its owner can remove a phone (signing out removes it in the app).
    const removePhone = (token: string, as: string) =>
      http().post('/api/v1/push-devices/remove').set(bearer(as)).send({ token }).expect(204);
    await removePhone('ExponentPushToken[buyer-phone-01]', seller);
    assert.equal((await phones()).length, 2);
    await removePhone('ExponentPushToken[buyer-phone-01]', customer);
    assert.deepEqual(await phones(), ['ExponentPushToken[seller-phone-1]']);
    await transition({ action: 'PREPARE', expectedVersion: 2 });

    // Courier: the owner connects their own account (checked with the courier, stored sealed);
    // the parcel is created once from the order and only this seller sees it.
    const parcelPath = `/api/v1/seller/orders/${sellerOrder.id}/parcel`;
    assert.equal((await http().get(parcelPath).set(bearer(seller)).expect(200)).body.parcel, null);
    const notConnected = await http()
      .post(parcelPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine' })
      .expect(422);
    assert.equal(notConnected.body.details.fields[0].reason, 'COURIER_NOT_CONNECTED');
    const wrongKeys = await http()
      .post('/api/v1/seller/couriers')
      .set(bearer(seller))
      .send({ provider: 'yalidine', apiId: 'refused', token: 'wrong-token', fromWilayaCode: '16' })
      .expect(422);
    assert.equal(wrongKeys.body.details.fields[0].reason, 'COURIER_REFUSED');
    const connected = await http()
      .post('/api/v1/seller/couriers')
      .set(bearer(seller))
      .send({
        provider: 'yalidine',
        apiId: 'id-123',
        token: 'secret-token-1',
        fromWilayaCode: '16',
      })
      .expect(200);
    assert.equal(connected.body.provider, 'yalidine');
    assert.ok(connected.body.fromWilayaName);
    assert.equal(JSON.stringify(connected.body).includes('secret-token-1'), false);
    const sealed = await pool.query<{ clear: boolean }>(
      `SELECT position('secret-token-1'::bytea IN credentials) > 0 AS clear
       FROM sellers.courier_accounts WHERE provider = 'yalidine'`,
    );
    assert.equal(sealed.rows[0]?.clear, false);
    await http().post(parcelPath).set(bearer(customer)).send({ provider: 'yalidine' }).expect(403);
    // Stop desk: the customer agreed to collect at a Yalidine office of their wilaya.
    const desks = await http()
      .get(`${parcelPath}/stop-desks?provider=yalidine`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(desks.body.items[0].name, 'Agence Bab Ezzouar');
    await http()
      .get(`${parcelPath}/stop-desks?provider=yalidine`)
      .set(bearer(customer))
      .expect(403);
    const unknownDesk = await http()
      .post(parcelPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine', stopDeskId: '999999' })
      .expect(422);
    assert.equal(unknownDesk.body.details.fields[0].reason, 'STOP_DESK_UNAVAILABLE');
    assert.equal(courierCalls.length, 0);
    const created = await http()
      .post(parcelPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine', stopDeskId: '160101' })
      .expect(200);
    assert.equal(created.body.tracking, 'yal-TEST1');
    assert.deepEqual(created.body.stopDesk, {
      name: 'Agence Bab Ezzouar',
      address: 'Cité 5 juillet',
    });
    const again = await http()
      .post(parcelPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine' })
      .expect(200);
    assert.equal(again.body.tracking, 'yal-TEST1');
    assert.equal(courierCalls.length, 1);
    const sent = courierCalls[0];
    assert.equal(sent?.account.credentials.token, 'secret-token-1');
    assert.equal(sent?.parcel.recipientName, sellerOrder.deliveryContact.recipientName);
    assert.deepEqual(sent?.parcel.stopDesk, { id: '160101', communeName: 'Bab Ezzouar' });
    assert.equal(sent?.parcel.amountDzd, Math.round(sellerOrder.snapshot.totalMinor / 100));
    assert.equal(
      sent?.parcel.wilayaCode,
      sellerOrder.snapshot.deliveryRate.destination.wilaya.code,
    );
    assert.equal(
      (await http().get(parcelPath).set(bearer(seller)).expect(200)).body.parcel.tracking,
      'yal-TEST1',
    );
    // The scheduled tick reads the courier status once, then not again before the interval.
    const unread = await http().get(`/api/v1/orders/${sellerOrder.orderId}`).set(bearer(customer));
    assert.equal(unread.body.sellerOrders[0].courierStatus, undefined);
    assert.deepEqual(await couriers.syncStatuses(), { read: 1, failed: 0 });
    assert.deepEqual(await couriers.syncStatuses(), { read: 0, failed: 0 });
    const readParcel = (await http().get(parcelPath).set(bearer(seller)).expect(200)).body.parcel;
    assert.equal(readParcel.stage, 'OUT_FOR_DELIVERY');
    assert.equal(readParcel.status, 'Sorti en livraison');
    const buyerView = await http()
      .get(`/api/v1/orders/${sellerOrder.orderId}`)
      .set(bearer(customer))
      .expect(200);
    assert.equal(buyerView.body.sellerOrders[0].courierStatus.stage, 'OUT_FOR_DELIVERY');
    assert.equal(buyerView.body.sellerOrders[0].courierStatus.provider, 'yalidine');
    assert.equal(buyerView.body.sellerOrders[0].courierPickup.name, 'Agence Bab Ezzouar');

    // Buyer confirmation: the order email carries a signed link, also texted to the delivery phone.
    await flush();
    await settle(() =>
      mailer.sent.some(
        (mail) => mail.to === 'client@example.dz' && /Commande enregistrée/.test(mail.subject),
      ),
    );
    const placedMail = mailer.sent.find(
      (mail) => mail.to === 'client@example.dz' && /Commande enregistrée/.test(mail.subject),
    );
    const ref = /\/c\/([0-9a-f-]{36}\.[A-Za-z0-9_-]{22})/.exec(placedMail?.text ?? '')?.[1] ?? '';
    assert.ok(ref.startsWith(`${sellerOrder.orderId}.`), placedMail?.text);
    assert.ok(texts.some((text) => text.to === '+213555000000' && text.message.includes(ref)));
    const confirmPath = `/api/v1/order-confirmations/${ref}`;
    const unanswered = await http().get(confirmPath).expect(200);
    assert.equal(unanswered.body.answer, null);
    // Date, total and sellers only: no address or phone behind the link.
    assert.ok(!/Oliviers|555000000/.test(JSON.stringify(unanswered.body)));
    const tampered = `${ref.slice(0, -1)}${ref.endsWith('A') ? 'B' : 'A'}`;
    await http().get(`/api/v1/order-confirmations/${tampered}`).expect(404);
    await http()
      .post(`/api/v1/order-confirmations/${tampered}`)
      .send({ answer: 'CONFIRMED' })
      .expect(404);
    await http().post(confirmPath).send({ answer: 'MAYBE' }).expect(422);
    assert.equal(
      (await http().post(confirmPath).send({ answer: 'CONFIRMED' }).expect(200)).body.answer,
      'CONFIRMED',
    );
    // The first answer is final.
    assert.equal(
      (await http().post(confirmPath).send({ answer: 'DISOWNED' }).expect(200)).body.answer,
      'CONFIRMED',
    );
    const confirmedSignal = await http()
      .get(`/api/v1/seller/orders/${sellerOrder.id}/customer-signal`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(confirmedSignal.body.buyerConfirmation.answer, 'CONFIRMED');
    assert.equal(confirmedSignal.body.buyerConfirmation.smsSent, true);
    // From their account the client answers the same way; the first answer stays.
    const fromAccount = `/api/v1/orders/${sellerOrder.orderId}/confirmation`;
    await http().post(fromAccount).set(bearer(seller)).send({ answer: 'CONFIRMED' }).expect(403);
    await http().post(fromAccount).set(bearer(customer)).send({ answer: 'MAYBE' }).expect(422);
    const keptAnswer = (
      await http().post(fromAccount).set(bearer(customer)).send({ answer: 'DISOWNED' }).expect(200)
    ).body;
    assert.equal(keptAnswer.sellerOrders[0].customerConfirmation.disowned, false);
    assert.equal(keptAnswer.sellerOrders[0].customerConfirmation.by, 'CUSTOMER');
    // Another flush never texts the link twice.
    const textsBefore = texts.length;
    await flush();
    assert.equal(texts.length, textsBefore);
    await transition(
      {
        action: 'SHIP',
        expectedVersion: 3,
        shipment: {
          method: 'SELLER_ARRANGED_TEST',
          carrier: 'Yalidine',
          trackingReference: 'YAL123',
        },
      },
      409,
    );
    await transition({
      action: 'SHIP',
      expectedVersion: 3,
      shipment: { method: 'SELLER_ARRANGED', carrier: 'Yalidine', trackingReference: 'YAL123' },
    });
    {
      // « Modifier le suivi » (owner, 2026-12-24): while shipped, by the shop, kept in the history.
      await flush();
      const path = `/api/v1/seller/orders/${sellerOrder.id}/tracking`;
      const change = (trackingReference: string, expectedVersion = 4, method = 'SELLER_ARRANGED') =>
        http()
          .post(path)
          .set(bearer(seller))
          .send({
            expectedVersion,
            shipment: { method, carrier: 'ZR Express', trackingReference },
          });
      await http().post(path).set(bearer(customer)).send({}).expect(403);
      await change('').expect(422);
      await change('ZR-9', 3).expect(409);
      await change('ZR-9', 4, 'SELLER_ARRANGED_TEST').expect(409);
      const changed = (await change('ZR-9').expect(200)).body;
      assert.deepEqual(
        [changed.status, changed.version, changed.shipment.carrier],
        ['SHIPPED', 5, 'ZR Express'],
      );
      assert.equal(changed.shipment.trackingReference, 'ZR-9');
      assert.equal(changed.history.at(-1).reason, 'TRACKING_CHANGED');
      // Sent twice: nothing more happens.
      assert.equal((await change('ZR-9').expect(200)).body.version, 5);
      await flush();
      await settle(() =>
        mailer.sent.some((m) => m.to === 'client@example.dz' && /le suivi.*ZR-9/s.test(m.text)),
      );
    }
    await transition({ action: 'REPORT_DELIVERY', expectedVersion: 5 });
    // Reported delivered: the tracking no longer changes.
    await http()
      .post(`/api/v1/seller/orders/${sellerOrder.id}/tracking`)
      .set(bearer(seller))
      .send({
        expectedVersion: 6,
        shipment: { method: 'SELLER_ARRANGED', carrier: 'EMS', trackingReference: 'E-1' },
      })
      .expect(409);
    const confirmed = await http()
      .post(`/api/v1/orders/seller-orders/${sellerOrder.id}/confirm-delivery`)
      .set(bearer(customer))
      .send({ expectedVersion: 6 })
      .expect(200);
    assert.equal(confirmed.body.status, 'DELIVERED');
    {
      // Shops collect cash on delivery (2026-12-10): when the customer chose a courier, the
      // Atlas DZ fee inside its price comes back on the shop's bill, as its own line. Test-only:
      // the delivered order is given a courier choice (its record is otherwise unchangeable).
      await pool.query('ALTER TABLE commerce.seller_orders DISABLE TRIGGER USER');
      await pool.query(
        `UPDATE commerce.seller_orders SET snapshot = snapshot || jsonb_build_object('courier',
           jsonb_build_object('accountId', gen_random_uuid(), 'name', 'Yalidine', 'mode', 'HOME',
             'desk', null, 'courierMinor', 40000, 'feeMinor', 5000))
         WHERE id = $1`,
        [sellerOrder.id],
      );
      await pool.query('ALTER TABLE commerce.seller_orders ENABLE TRIGGER USER');
      const bill = (await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200))
        .body;
      const fees = bill.current.lines.find((line: { kind: string }) => line.kind === 'COURIER_FEE');
      assert.deepEqual([fees?.days, fees?.amountMinor], [1, 5000]);
      assert.equal(bill.current.courierFeesMinor, 5000);
      assert.ok(bill.current.totalMinor >= 5000);
    }
    await flush();
    await settle(
      () =>
        mailer.sent.filter((mail) => mail.to === 'client@example.dz').length >= 5 &&
        mailer.sent.some(
          (mail) => mail.to === 'boutique@example.dz' && /Nouvelle commande/.test(mail.subject),
        ),
    );
    const customerMail = mailer.sent.filter((mail) => mail.to === 'client@example.dz');
    assert.ok(customerMail.some((mail) => /Commande enregistrée/.test(mail.subject)));
    assert.ok(customerMail.some((mail) => /expédié.*\n.*YAL123/s.test(mail.text)));
    assert.ok(customerMail.some((mail) => /Confirmez la réception/.test(mail.text)));
    assert.ok(
      mailer.sent.some(
        (mail) =>
          mail.to === 'boutique@example.dz' &&
          mail.text.includes(`https://seller.example.dz/orders/${sellerOrder.id}`),
      ),
    );

    // Staff tools: dashboard, categories, suspension and photo takedown.
    const dashboard = await http().get('/api/v1/admin/dashboard').set(bearer(staff)).expect(200);
    // Two orders today: the first and the second one (no limit on orders in progress).
    assert.equal(dashboard.body.orders24h, 2);
    assert.equal(dashboard.body.deliveredValue30dMinor, 2 * 450000 + 60000);
    assert.equal(dashboard.body.activeSellers, 1);
    assert.equal(dashboard.body.sellersOnHoliday, 0);
    assert.equal(typeof dashboard.body.waitingStockAlerts, 'number');
    await http().get('/api/v1/admin/dashboard').set(bearer(seller)).expect(403);
    await http()
      .post('/api/v1/admin/categories')
      .set(bearer(staff))
      .send({ slug: 'jardin', titleFr: 'Jardin', titleAr: 'الحديقة' })
      .expect(201);
    await http()
      .post('/api/v1/admin/categories')
      .set(bearer(staff))
      .send({ slug: 'jardin', titleFr: 'Jardin', titleAr: 'الحديقة' })
      .expect(409);
    const allCategories = await http()
      .get('/api/v1/admin/categories')
      .set(bearer(staff))
      .expect(200);
    const garden = allCategories.body.items.find((c: { slug: string }) => c.slug === 'jardin');
    await http()
      .post(`/api/v1/admin/categories/${garden.id}`)
      .set(bearer(staff))
      .send({
        titleFr: 'Jardin',
        titleAr: 'الحديقة',
        status: 'INACTIVE',
        restrictionClass: 'STANDARD',
      })
      .expect(200);
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/status`)
      .set(bearer(staff))
      .send({ status: 'SUSPENDED' })
      .expect(422);
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/status`)
      .set(bearer(staff))
      .send({ status: 'SUSPENDED', reason: 'Plaintes clients' })
      .expect(200);
    assert.equal((await http().get('/api/v1/catalog/products').expect(200)).body.items.length, 0);
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/status`)
      .set(bearer(staff))
      .send({ status: 'APPROVED' })
      .expect(200);
    assert.equal((await http().get('/api/v1/catalog/products').expect(200)).body.items.length, 1);
    await http()
      .post(`/api/v1/admin/products/${productId}/photo/remove`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(
      (await http().get('/api/v1/catalog/products').expect(200)).body.items[0].imageUrl,
      '/assets/product-placeholder.svg',
    );
    // A takedown makes the photo unavailable, not just unlinked.
    await http().get(photoAgain.body.imageUrl).expect(404);
    await http().get(variant(photoAgain.body.imageUrl)).expect(404);

    // Extra photos: the submitting seller adds up to 7 after the cover, oldest firstPhoto.
    const gallery = (path = '') => `/api/v1/seller/products/${productId}/gallery${path}`;
    const addPhoto = (token: string) =>
      http().post(gallery()).set(bearer(token)).set('Content-Type', 'image/png').send(png);
    await http()
      .post(gallery())
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<svg onload=alert(1)>'))
      .expect(415);
    await addPhoto(staff).expect(403);
    const firstPhoto = (await addPhoto(seller).expect(201)).body.photo as {
      id: string;
      url: string;
    };
    assert.match(firstPhoto.url, /^\/media\/[0-9a-f-]{36}\.webp$/);
    await http().get(firstPhoto.url).expect(200).expect('content-type', 'image/webp');
    const secondPhoto = (await addPhoto(seller).expect(201)).body.photo as {
      id: string;
      url: string;
    };
    // Fill the gallery directly (files are not needed to test the limit).
    for (let index = 0; index < 5; index += 1) {
      await pool.query(
        `INSERT INTO catalog.product_media
           (product_id, seller_id, uploaded_by, content_type, byte_size, sha256, in_gallery)
         SELECT product_id, seller_id, uploaded_by, content_type, byte_size, sha256, true
         FROM catalog.product_media WHERE id = $1`,
        [firstPhoto.id],
      );
    }
    const full = await addPhoto(seller).expect(409);
    assert.equal(full.body.code, 'PHOTO_LIMIT_REACHED');
    const page = async () =>
      (await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200)).body as {
        imageUrl: string;
        gallery: string[];
        specs?: { key: string; value: string }[];
      };
    assert.equal((await page()).gallery.length, 7);
    // Approved characteristics are shown on the product page.
    assert.deepEqual((await page()).specs, [
      { key: 'brand', value: 'Sans marque' },
      { key: 'model', value: 'Plateau 40 cm' },
      { key: 'material', value: 'Cuivre martelé' },
      { key: 'dimensions', value: '40 cm de diamètre' },
    ]);
    assert.deepEqual((await page()).gallery.slice(0, 2), [firstPhoto.url, secondPhoto.url]);
    const ownProducts = await http().get('/api/v1/seller/products').set(bearer(seller)).expect(200);
    const own = ownProducts.body.items.find(
      (item: { productId: string | null }) => item.productId === productId,
    );
    assert.equal(own.gallery.length, 7);
    assert.equal(own.imageUrl, '/assets/product-placeholder.svg');
    // Making an extra photo the cover; a previous uploaded cover moves into the gallery.
    await http()
      .post(gallery(`/${firstPhoto.id}/cover`))
      .set(bearer(staff))
      .expect(403);
    await http()
      .post(gallery(`/${firstPhoto.id}/cover`))
      .set(bearer(seller))
      .expect(200);
    assert.equal((await page()).imageUrl, firstPhoto.url);
    assert.equal((await page()).gallery.length, 6);
    await http()
      .post(gallery(`/${secondPhoto.id}/cover`))
      .set(bearer(seller))
      .expect(200);
    const swapped = await page();
    assert.equal(swapped.imageUrl, secondPhoto.url);
    assert.ok(
      swapped.gallery.includes(firstPhoto.url) && !swapped.gallery.includes(secondPhoto.url),
    );
    // Removing an extra photo deletes its files; a secondPhoto attempt finds nothing.
    await http()
      .post(gallery(`/${firstPhoto.id}/remove`))
      .set(bearer(seller))
      .expect(200);
    await http().get(firstPhoto.url).expect(404);
    await http()
      .post(gallery(`/${firstPhoto.id}/remove`))
      .set(bearer(seller))
      .expect(404);
    assert.equal((await page()).gallery.length, 5);
    // Staff take down any extra photo.
    const remainingId = /([0-9a-f-]{36})/.exec((await page()).gallery[0] ?? '')?.[1] ?? '';
    await http()
      .post(`/api/v1/admin/products/${productId}/gallery/${remainingId}/remove`)
      .set(bearer(seller))
      .expect(403);
    await http()
      .post(`/api/v1/admin/products/${productId}/gallery/${remainingId}/remove`)
      .set(bearer(staff))
      .expect(200);
    await http()
      .post(`/api/v1/admin/products/${productId}/gallery/${remainingId}/remove`)
      .set(bearer(staff))
      .expect(404);
    assert.equal((await page()).gallery.length, 4);
    await addPhoto(seller).expect(201);
    assert.equal((await page()).gallery.length, 5);

    // A reviewed revision replaces the characteristics; until approval the old ones stay.
    const revision = await http()
      .post('/api/v1/seller/products')
      .set(bearer(seller))
      .send({
        requestId: randomUUID(),
        revisionOfSubmissionId: submission.body.id,
        categoryId: category.id,
        title: { fr: 'Plateau en cuivre', ar: 'صينية نحاسية', en: 'Copper tray' },
        description: {
          fr: 'Fait main à Tlemcen. Plateau rond en cuivre martelé, 40 cm, poignées en laiton, à poser au salon.',
          ar: 'مصنوعة يدويًا في تلمسان. صينية دائرية من النحاس المطروق بقطر 40 سم ومقابض نحاسية، للزينة في الصالون.',
          en: 'Handmade in Tlemcen.',
        },
        specs: [
          { key: 'brand', value: 'Sans marque' },
          { key: 'model', value: 'Plateau 40 cm' },
          { key: 'origin', value: 'Algérie' },
        ],
      })
      .expect(201);
    assert.deepEqual(revision.body.previous.specs, [
      { key: 'brand', value: 'Sans marque' },
      { key: 'model', value: 'Plateau 40 cm' },
      { key: 'material', value: 'Cuivre martelé' },
      { key: 'dimensions', value: '40 cm de diamètre' },
    ]);
    assert.equal((await page()).specs?.length, 4);
    await http()
      .post(`/api/v1/admin/products/${revision.body.id}/review`)
      .set(bearer(staff))
      .send({ decision: 'APPROVED', expectedVersion: revision.body.rowVersion })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    assert.deepEqual((await page()).specs, [
      { key: 'brand', value: 'Sans marque' },
      { key: 'model', value: 'Plateau 40 cm' },
      { key: 'origin', value: 'Algérie' },
    ]);
    // Optional English texts are published with the approved revision, and searchable.
    const english = (await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200)).body;
    assert.equal(english.title.en, 'Copper tray');
    assert.equal(english.description.en, 'Handmade in Tlemcen.');
    const byEnglish = await http().get('/api/v1/catalog/products?query=copper').expect(200);
    assert.ok(byEnglish.body.items.some((item: { slug: string }) => item.slug === productSlug));

    // Outbox dispatcher: an EXPIRED live seller order emails the customer; all events drain.
    await pool.query(
      `INSERT INTO platform.outbox_events(event_id,event_type,event_version,producer,aggregate_type,
         aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id,occurred_at)
       VALUES($1,'seller_order.closed',1,'atlas-api','seller_order',$2,99,$3,'service',NULL,$4,clock_timestamp())`,
      [
        randomUUID(),
        sellerOrder.id,
        JSON.stringify({
          orderId: order.body.id,
          sellerOrderId: sellerOrder.id,
          sellerId: account.body.sellerId,
          status: 'EXPIRED',
          dataClass: 'live',
        }),
        randomUUID(),
      ],
    );
    await flush();
    assert.ok(
      mailer.sent.some(
        (mail) => mail.to === 'client@example.dz' && /pas répondu à temps/.test(mail.text),
      ),
    );
    const pendingEvents = await pool.query<{ count: string }>(
      "SELECT count(*) FROM platform.outbox_events WHERE delivery_state <> 'PUBLISHED'",
    );
    assert.equal(pendingEvents.rows[0]?.count, '0');

    const stock = await pool.query<{ available_quantity: number }>(
      'SELECT available_quantity FROM offers.offers WHERE id = $1',
      [offer.body.id],
    );
    assert.equal(stock.rows[0]?.available_quantity, 1);

    // Pilot (the online test copy): with the same accounts and shop, a second API in pilot mode
    // takes orders from any registered customer, but only as TEST orders (no payment, no
    // delivery), which live checkout never mixes with real ones.
    // Authenticator codes switched off there (ATLAS_MFA_REQUIRED=false on the test copy).
    const passwordOnly = new PasswordIdentityRepository(pool, identityKey, Date.now, false);
    const pilotApp = await createApiApplication({
      config,
      logger: createLogger({ service: config.serviceName, environment: 'test', level: 'silent' }),
      passwordIdentity: passwordOnly,
      mediaDirectory,
      mailer,
      sms,
      links: {
        sellerWebOrigin: 'https://seller.example.dz',
        customerWebOrigin: 'http://localhost:3001',
      },
      pilotCheckoutPolicy: {
        environment: 'pilot',
        quoteLifetimeSeconds: 900,
        acceptanceWindowSeconds: 24 * 3600,
      },
      rateLimiter: {
        consume: async () => ({
          allowed: true,
          limit: 1000,
          remaining: 999,
          resetAfterSeconds: 60,
        }),
      },
    });
    await pilotApp.init();
    try {
      const pilot = () => request(pilotApp.getHttpServer());
      const pilotCart = await pilot().get('/api/v1/cart').set(bearer(customer)).expect(200);
      const pilotFilled = await pilot()
        .put(`/api/v1/cart/items/${offer.body.id}`)
        .set(bearer(customer))
        .send({ quantity: 1, expectedVersion: pilotCart.body.version })
        .expect(200);
      const pilotQuote = await pilot()
        .post('/api/v1/checkout/quotes')
        .set(bearer(customer))
        .send({
          expectedCartVersion: pilotFilled.body.version,
          destinationId: destination.id,
          // The simple checkout: name and phone only (no street address).
          deliveryContact: { recipientName: 'Essai Pilote', phone: '0555000000' },
        })
        .expect(201);
      assert.equal(pilotQuote.body.dataClass, 'synthetic');
      assert.equal(pilotQuote.body.paymentArrangement, 'TEST_ONLY_NO_PAYMENT');
      assert.equal(pilotQuote.body.delivery, 'LOCAL_TEST_NO_SHIPMENT');
      // The live API never places a test quote.
      await http()
        .post(`/api/v1/checkout/quotes/${pilotQuote.body.id}/place`)
        .set(bearer(customer))
        .set('Idempotency-Key', pilotQuote.body.id)
        .send({})
        .expect((response) =>
          assert.ok([409, 403].includes(response.status), `${response.status}`),
        );
      const pilotOrder = await pilot()
        .post(`/api/v1/checkout/quotes/${pilotQuote.body.id}/place`)
        .set(bearer(customer))
        .set('Idempotency-Key', pilotQuote.body.id)
        .send({})
        .expect((response) =>
          assert.ok([200, 201].includes(response.status), `${response.status}`),
        );
      assert.equal(pilotOrder.body.paymentState, 'NOT_APPLICABLE_TEST');
      // Staff see it as a test order; the seller sees it to practise the steps.
      const desk = await http()
        .get(`/api/v1/admin/orders?q=${pilotOrder.body.id.slice(0, 8)}`)
        .set(bearer(staff))
        .expect(200);
      assert.equal(desk.body.items[0]?.live, false);
      const sellerView = await pilot()
        .get(`/api/v1/seller/orders/${pilotOrder.body.sellerOrders[0].id}`)
        .set(bearer(seller))
        .expect(200);
      assert.equal(sellerView.body.status, 'AWAITING_SELLER');
      // The pilot is closed: the seller refuses it, so the accounts can close below.
      await pilot()
        .post(`/api/v1/seller/orders/${pilotOrder.body.sellerOrders[0].id}/reject`)
        .set(bearer(seller))
        .send({ reasonCode: 'OUT_OF_STOCK', expectedVersion: sellerView.body.version })
        .expect(200);
      // Seller legal identity off (the default): sign-up asks for no register, NIF or address,
      // staff approve without document checks, and no verified badge is recorded.
      await pilot()
        .post('/api/v1/auth/register/seller')
        .send({
          email: 'simple@example.dz',
          // A throwaway test password (built, so scanners do not mistake it for a key).
          password: ['Constantine', 'Pont', 'Suspendu', '9'].join('-'),
          locale: 'fr',
          storeName: 'Boutique Simple',
          phone: '021 23 45 67',
          descriptionFr: 'Une boutique simple — produits choisis, emballés avec soin.',
          descriptionAr: 'متجر بسيط — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
        })
        .expect(201);
      const simple = await pool.query<{ id: string }>(
        `SELECT id FROM sellers.sellers WHERE name = 'Boutique Simple'`,
      );
      const simpleId = simple.rows[0]?.id as string;
      await pilot()
        .post(`/api/v1/admin/sellers/${simpleId}/review`)
        .set(bearer(staff))
        .send({ decision: 'APPROVE' })
        .expect(200);
      const badge = await pool.query(
        'SELECT 1 FROM sellers.legal_verifications WHERE seller_id = $1',
        [simpleId],
      );
      assert.equal(badge.rowCount, 0);
      // Without authenticator codes, the approved seller signs in with the password alone and
      // reaches pages that need the full sign-in level.
      const passwordLogin = await pilot()
        .post('/api/v1/auth/login')
        .send({
          email: 'simple@example.dz',
          password: ['Constantine', 'Pont', 'Suspendu', '9'].join('-'),
          space: 'seller_user',
        })
        .expect(200);
      assert.equal(passwordLogin.body.status, 'AUTHENTICATED');
      // « Vous vendez déjà ce produit ? » (owner, 2026-12-11): another shop's product is sold
      // only when chosen from the catalogue search, and only while it is published.
      const sellIt = (extra: Record<string, unknown>) =>
        pilot()
          .post('/api/v1/seller/offers')
          .set(bearer(passwordLogin.body.accessToken))
          .send({
            productId,
            priceMinor: 420000,
            availableQuantity: 1,
            handlingDays: 2,
            deliveryFeeMinor: 0,
            ...extra,
          });
      await sellIt({}).expect(404);
      await sellIt({ productId: randomUUID(), fromCatalog: true }).expect(404);
      const second = await sellIt({ fromCatalog: true }).expect(201);
      assert.equal(second.body.productId, productId);
      await pilot()
        .get('/api/v1/seller/couriers')
        .set(bearer(passwordLogin.body.accessToken))
        .expect(200);
      // With codes required (the default), the same password asks for the authenticator.
      const withCodes = await http()
        .post('/api/v1/auth/login')
        .send({
          email: 'simple@example.dz',
          password: ['Constantine', 'Pont', 'Suspendu', '9'].join('-'),
          space: 'seller_user',
        })
        .expect(200);
      assert.equal(withCodes.body.status, 'MFA_ENROLLMENT_REQUIRED');
      const simpleStore = await pilot().get('/api/v1/catalog/sellers/boutique-simple').expect(200);
      assert.equal(simpleStore.body.legal ?? null, null);
      // The journey's verified shop shows no legal block or badge while the tools are off.
      const shopSlug = await pool.query<{ slug: string }>(
        'SELECT slug FROM sellers.sellers WHERE id = $1',
        [sellerId],
      );
      const shown = await http()
        .get(`/api/v1/catalog/sellers/${shopSlug.rows[0]?.slug}`)
        .expect(200);
      assert.ok(shown.body.legal, 'legal block shown while the tools are on');
      const hiddenStore = await pilot()
        .get(`/api/v1/catalog/sellers/${shopSlug.rows[0]?.slug}`)
        .expect(200);
      assert.equal(hiddenStore.body.verifiedAt, undefined);
      assert.equal(hiddenStore.body.legal, undefined);
      // Refusing the test order puts the item back in stock.
      const restocked = await pool.query<{ available_quantity: number }>(
        'SELECT available_quantity FROM offers.offers WHERE id = $1',
        [offer.body.id],
      );
      assert.equal(restocked.rows[0]?.available_quantity, 1);
    } finally {
      await pilotApp.close();
    }

    // Guest checkout: no sign-up. The account is created for the email, signed in, and a
    // 7-day link to choose a password is emailed. An address that has an account orders too
    // (owner, 2026-12-18): as a guest whose orders move into that account (checked below).
    const guestEmail = 'invite@example.dz';
    const mailsBeforeClaim = mailer.sent.length;
    const claimGuest = await http()
      .post('/api/v1/auth/register/guest')
      .send({ email: 'client@example.dz', locale: 'fr', origin: 'http://localhost:3001' })
      .expect(201);
    const claimToken = claimGuest.body.accessToken as string;
    await http()
      .post('/api/v1/auth/register/guest')
      .send({ email: guestEmail, origin: 'https://evil.example' })
      .expect(422);
    const guest = await http()
      .post('/api/v1/auth/register/guest')
      .send({ email: guestEmail, locale: 'fr', origin: 'http://localhost:3001' })
      .expect(201);
    assert.equal(guest.body.actorType, 'customer');
    const guestToken = guest.body.accessToken as string;
    const guestCart = await http().get('/api/v1/cart').set(bearer(guestToken)).expect(200);
    const guestFilled = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(guestToken))
      .send({ quantity: 1, expectedVersion: guestCart.body.version })
      .expect(200);
    await http()
      .post('/api/v1/account/phone/start')
      .set(bearer(guestToken))
      .send({ phone: '0555 12 34 56' })
      .expect(202);
    const guestCode = /([0-9]{6})/.exec(texts.at(-1)?.message ?? '')?.[1] ?? '';
    await http()
      .post('/api/v1/account/phone/confirm')
      .set(bearer(guestToken))
      .send({ phone: '+213555123456', code: guestCode })
      .expect(200);
    const guestQuote = await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(guestToken))
      .send({
        expectedCartVersion: guestFilled.body.version,
        destinationId: destination.id,
        deliveryContact: {
          recipientName: 'Yacine K.',
          phone: '+213555123456',
          addressLine: '3 rue de la Paix',
          city: 'Oran',
        },
      })
      .expect(201);
    const guestOrder = await http()
      .post(`/api/v1/checkout/quotes/${guestQuote.body.id}/place`)
      .set(bearer(guestToken))
      .set('Idempotency-Key', guestQuote.body.id)
      .send({})
      .expect(200);
    const guestSignal = await http()
      .get(`/api/v1/seller/orders/${guestOrder.body.sellerOrders[0].id}/customer-signal`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(guestSignal.body.emailVerified, false);
    await settle(() => mailer.sent.some((mail) => mail.to === guestEmail));
    const welcome = mailer.sent.find((mail) => mail.to === guestEmail);
    assert.match(welcome?.subject ?? '', /compte est prêt/);
    assert.doesNotMatch(welcome?.text ?? '', /mot de passe : /);
    const setLink =
      /localhost:3001\/reset-password\?token=([A-Za-z0-9_-]{43})&lang=fr&welcome=1/.exec(
        welcome?.text ?? '',
      );
    assert.ok(setLink);
    await http()
      .post('/api/v1/auth/password/reset')
      .send({ token: setLink[1], password: 'Yacine choisit 2026!' })
      .expect(200);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: guestEmail, password: 'Yacine choisit 2026!' })
      .expect(200);
    const guestVerified = await pool.query<{ ok: boolean }>(
      `SELECT email_verified_at IS NOT NULL AS ok FROM identity.password_credentials
       WHERE email = $1`,
      [guestEmail],
    );
    assert.equal(guestVerified.rows[0]?.ok, true);

    // A guest may also order with a name and a phone only: the account gets a reserved address
    // that never receives mail, and the buyer follows the order through its private link.
    await http()
      .post('/api/v1/auth/register/guest')
      .send({ email: 'quelquun@guest.atlas-dz.invalid' })
      .expect(422);
    const mailsBeforePhoneOnly = mailer.sent.length;
    const phoneOnly = await http()
      .post('/api/v1/auth/register/guest')
      .send({ locale: 'fr', origin: 'http://localhost:3001' })
      .expect(201);
    const phoneOnlyToken = phoneOnly.body.accessToken as string;
    const phoneOnlyAccount = await http()
      .get('/api/v1/account')
      .set(bearer(phoneOnlyToken))
      .expect(200);
    assert.match(phoneOnlyAccount.body.email, /@guest\.atlas-dz\.invalid$/);
    await restock(2);
    const phoneOnlyCart = await http().get('/api/v1/cart').set(bearer(phoneOnlyToken)).expect(200);
    const phoneOnlyFilled = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(phoneOnlyToken))
      .send({ quantity: 1, expectedVersion: phoneOnlyCart.body.version })
      .expect(200);
    await http()
      .post('/api/v1/account/phone/start')
      .set(bearer(phoneOnlyToken))
      .send({ phone: '0555 22 33 44' })
      .expect(202);
    const phoneOnlyCode = /([0-9]{6})/.exec(texts.at(-1)?.message ?? '')?.[1] ?? '';
    await http()
      .post('/api/v1/account/phone/confirm')
      .set(bearer(phoneOnlyToken))
      .send({ phone: '+213555223344', code: phoneOnlyCode })
      .expect(200);
    // This order goes through a live API without the client's confirmation (the default).
    const withoutConfirmation = await createApiApplication({
      config,
      logger: createLogger({ service: config.serviceName, environment: 'test', level: 'silent' }),
      passwordIdentity: identity,
      mediaDirectory,
      mailer,
      sms,
      links: {
        sellerWebOrigin: 'https://seller.example.dz',
        customerWebOrigin: 'http://localhost:3001',
      },
      liveCheckoutPolicy: { ...livePolicy, clientConfirmation: false },
      rateLimiter: {
        consume: async () => ({
          allowed: true,
          limit: 1000,
          remaining: 999,
          resetAfterSeconds: 60,
        }),
      },
    });
    await withoutConfirmation.init();
    const direct = () => request(withoutConfirmation.getHttpServer());
    const phoneOnlyQuote = await direct()
      .post('/api/v1/checkout/quotes')
      .set(bearer(phoneOnlyToken))
      .send({
        expectedCartVersion: phoneOnlyFilled.body.version,
        destinationId: destination.id,
        deliveryContact: { recipientName: 'Karim B.', phone: '+213555223344' },
      })
      .expect(201);
    const phoneOnlyOrder = await direct()
      .post(`/api/v1/checkout/quotes/${phoneOnlyQuote.body.id}/place`)
      .set(bearer(phoneOnlyToken))
      .set('Idempotency-Key', phoneOnlyQuote.body.id)
      .send({})
      .expect(200);
    await withoutConfirmation.close();
    // Without the client's confirmation: nothing to confirm, the shop's usual window.
    const placedWithout = phoneOnlyOrder.body.sellerOrders[0];
    assert.equal(placedWithout.customerConfirmation, undefined);
    assert.equal(
      Date.parse(placedWithout.acceptanceDeadline) - Date.parse(placedWithout.createdAt),
      48 * 3_600_000,
    );
    const follow = await http()
      .get(`/api/v1/orders/${phoneOnlyOrder.body.id}/follow-link?lang=ar`)
      .set(bearer(phoneOnlyToken))
      .expect(200);
    const followRef = /localhost:3001\/c\/([0-9a-f-]{36}\.[A-Za-z0-9_-]{22})\?lang=ar$/.exec(
      follow.body.url ?? '',
    )?.[1];
    assert.ok(followRef?.startsWith(`${phoneOnlyOrder.body.id}.`), follow.body.url);
    // Someone else's order: no link.
    await http()
      .get(`/api/v1/orders/${phoneOnlyOrder.body.id}/follow-link`)
      .set(bearer(customer))
      .expect(404);
    const followed = await http().get(`/api/v1/order-confirmations/${followRef}`).expect(200);
    assert.deepEqual(followed.body.sellerOrders, [
      {
        sellerName: phoneOnlyOrder.body.sellerOrders[0].snapshot.sellerName,
        status: 'AWAITING_SELLER',
      },
    ]);
    await flush();
    assert.ok(
      !mailer.sent.slice(mailsBeforePhoneOnly).some((mail) => mail.to.endsWith('.invalid')),
      'mail sent to a reserved address',
    );
    // No confirmation link texted, and « Accepter » open straight away.
    assert.ok(!texts.some((text) => text.message.includes(followRef ?? '-')));
    await http()
      .post(`/api/v1/seller/orders/${placedWithout.id}/transition`)
      .set(bearer(seller))
      .send({ action: 'ACCEPT', expectedVersion: 1 })
      .expect(200);

    // « Finaliser mon compte » (owner, 2026-12-18): only the guest's own session chooses a
    // password and a mobile to sign in with; that mobile then reaches the same account and its
    // earlier orders, and nobody can sign up with it again.
    assert.equal(phoneOnlyAccount.body.guest, true);
    const finish = (token: string, body: object, status: number) =>
      http().post('/api/v1/account/complete').set(bearer(token)).send(body).expect(status);
    await finish(phoneOnlyToken, { password: 'Karim choisit 2026!', acceptedTerms: true }, 422);
    await finish(
      phoneOnlyToken,
      { phone: '0555 22 33 45', password: 'Karim choisit 2026!', acceptedTerms: true },
      200,
    );
    await finish(
      phoneOnlyToken,
      { phone: '0555 22 33 45', password: 'Karim choisit 2026!', acceptedTerms: true },
      403,
    );
    // Signed in through the repository, as the API does for a mobile (this journey already
    // uses the minute's sign-ins).
    const repoSignIn = async (address: string, secret: string) => {
      const result = await identity.login(
        { email: address, password: secret },
        { correlationId: randomUUID() },
      );
      if (result.status !== 'AUTHENTICATED') throw new Error(`sign-in refused: ${result.status}`);
      return result.accessToken;
    };
    const karim = await repoSignIn(
      await identity.addressForPhone('213555223345'),
      'Karim choisit 2026!',
    );
    const karimOrders = await http().get('/api/v1/orders').set(bearer(karim)).expect(200);
    assert.ok(
      karimOrders.body.items.some((item: { id: string }) => item.id === phoneOnlyOrder.body.id),
    );
    assert.equal(
      (await http().get('/api/v1/account').set(bearer(phoneOnlyToken)).expect(200)).body.guest,
      false,
    );
    // A guest with an e-mail who later signs up with it gets a link to its own account (which
    // keeps its orders) instead of « account exists »; the mobile added then signs in too.
    // (Through the repository: this journey already uses the hour's 20 sign-ups.)
    const laterEmail = 'plus-tard@example.dz';
    const later = await identity.registerGuest(
      { email: laterEmail, locale: 'fr' },
      { correlationId: randomUUID() },
    );
    assert.equal(later.status, 'CREATED');
    if (later.status !== 'CREATED') throw new Error('guest account not created');
    assert.ok(await identity.guestLinkFor(laterEmail));
    assert.equal(await identity.guestLinkFor('client@example.dz'), null);
    assert.equal(await identity.phoneTaken('213555223345'), true);
    await finish(
      later.session.accessToken,
      {
        email: laterEmail,
        phone: '0555 22 33 47',
        password: 'Plus tard 2026 !',
        acceptedTerms: true,
      },
      200,
    );
    assert.equal(await identity.addressForPhone('213555223347'), laterEmail);
    await repoSignIn(laterEmail, 'Plus tard 2026 !');
    assert.equal(await identity.guestLinkFor(laterEmail), null);

    // Ordered without signing in with the e-mail of an existing account: no welcome link to
    // that address, and the order moves into the account (its e-mail verified) when its owner
    // connects; the guest no longer lists it.
    await flush();
    assert.ok(
      !mailer.sent
        .slice(mailsBeforeClaim)
        .some((mail) => mail.to === 'client@example.dz' && /compte est prêt/.test(mail.subject)),
    );
    const claimAccount = await http().get('/api/v1/account').set(bearer(claimToken)).expect(200);
    assert.match(claimAccount.body.email, /@guest\.atlas-dz\.invalid$/);
    await restock(2);
    const claimCart = await http().get('/api/v1/cart').set(bearer(claimToken)).expect(200);
    const claimFilled = await http()
      .put(`/api/v1/cart/items/${offer.body.id}`)
      .set(bearer(claimToken))
      .send({ quantity: 1, expectedVersion: claimCart.body.version })
      .expect(200);
    await http()
      .post('/api/v1/account/phone/start')
      .set(bearer(claimToken))
      .send({ phone: '0555 22 33 50' })
      .expect(202);
    const claimCode = /([0-9]{6})/.exec(texts.at(-1)?.message ?? '')?.[1] ?? '';
    await http()
      .post('/api/v1/account/phone/confirm')
      .set(bearer(claimToken))
      .send({ phone: '+213555223350', code: claimCode })
      .expect(200);
    const claimQuote = await http()
      .post('/api/v1/checkout/quotes')
      .set(bearer(claimToken))
      .send({
        expectedCartVersion: claimFilled.body.version,
        destinationId: destination.id,
        deliveryContact: { recipientName: 'Client sans connexion', phone: '+213555223350' },
      })
      .expect(201);
    const claimOrder = await http()
      .post(`/api/v1/checkout/quotes/${claimQuote.body.id}/place`)
      .set(bearer(claimToken))
      .set('Idempotency-Key', claimQuote.body.id)
      .send({})
      .expect(200);
    await pool.query(
      `UPDATE identity.password_credentials
       SET email_verified_at = coalesce(email_verified_at, clock_timestamp())
       WHERE email = 'client@example.dz'`,
    );
    const ownerOrders = await http().get('/api/v1/orders').set(bearer(customer)).expect(200);
    assert.ok(
      ownerOrders.body.items.some((item: { id: string }) => item.id === claimOrder.body.id),
    );
    const guestLeft = await http().get('/api/v1/orders').set(bearer(claimToken)).expect(200);
    assert.ok(!guestLeft.body.items.some((item: { id: string }) => item.id === claimOrder.body.id));
    // Orders stay immutable otherwise: never moved to a guest, nor any other change.
    await assert.rejects(
      pool.query('UPDATE commerce.orders SET created_at = created_at WHERE id = $1', [
        claimOrder.body.id,
      ]),
    );

    // Revenue: the seller's month, a commission rate set by staff, the Pro plan and its free
    // promotion, a promotion started by staff and shown first in search, and the pause of a shop
    // whose statement is overdue until staff record the payment.
    const billing0 = await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200);
    assert.equal(billing0.body.plan, 'FREE');
    assert.equal(billing0.body.current.commissionMinor, 0);
    assert.ok(billing0.body.current.deliveredOrders >= 1, 'delivered orders this month');
    await http().get('/api/v1/admin/billing').set(bearer(seller)).expect(403);
    const settings0 = (await http().get('/api/v1/admin/billing').set(bearer(staff)).expect(200))
      .body.settings;
    await http()
      .post('/api/v1/admin/billing/settings')
      .set(bearer(staff))
      // Staff review promotions in this part (automatic start is tested below).
      .send({
        ...settings0,
        commissionBps: 500,
        paymentDetails: 'CCP 0000000000 clé 00',
        autoStart: false,
      })
      .expect(200);
    const billing1 = await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200);
    assert.equal(
      billing1.body.current.commissionMinor,
      Math.floor(billing1.body.current.salesMinor * 0.05),
    );
    assert.equal(billing1.body.settings.paymentDetails, 'CCP 0000000000 clé 00');
    await http()
      .post('/api/v1/seller/billing/plan')
      .set(bearer(seller))
      .send({ plan: 'PRO' })
      .expect(200);
    // Pro is a request: it starts the day staff approve it (billed by the days used).
    assert.equal(
      (await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200)).body.plan,
      'FREE',
    );
    const proRequest = (
      await http().get('/api/v1/admin/billing/subscriptions').set(bearer(staff)).expect(200)
    ).body.items.find((x: { status: string }) => x.status === 'REQUESTED');
    await http()
      .post(`/api/v1/admin/billing/subscriptions/${proRequest.id}/decision`)
      .set(bearer(seller))
      .send({ approve: true })
      .expect(403);
    await http()
      .post(`/api/v1/admin/billing/subscriptions/${proRequest.id}/decision`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    const proBilling = (await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200))
      .body;
    assert.equal(proBilling.plan, 'PRO');
    assert.equal(proBilling.subscription.status, 'ACTIVE');
    assert.ok(proBilling.current.lines.some((line: { kind: string }) => line.kind === 'PLAN'));
    const sponsoredOffer = await http()
      .post('/api/v1/seller/billing/promotions')
      .set(bearer(seller))
      .send({
        kind: 'SEARCH',
        offerId: offer.body.id,
        days: 3,
        startsOn: new Date().toISOString().slice(0, 10),
      })
      .expect(200);
    assert.equal(
      sponsoredOffer.body.priceMinor,
      0,
      'Pro: the month’s first short promotion is free',
    );
    await http()
      .post('/api/v1/seller/billing/promotions')
      .set(bearer(seller))
      .send({
        kind: 'SEARCH',
        offerId: offer.body.id,
        days: 3,
        startsOn: new Date().toISOString().slice(0, 10),
      })
      .expect(422);
    const waitingPromotions = (
      await http().get('/api/v1/admin/billing').set(bearer(staff)).expect(200)
    ).body.requests;
    assert.ok(
      waitingPromotions.some(
        (p: { promotionId: string }) => p.promotionId === sponsoredOffer.body.promotionId,
      ),
    );
    await http()
      .post(`/api/v1/admin/billing/promotions/${sponsoredOffer.body.promotionId}`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    const productWord = (
      await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200)
    ).body.title.fr.split(' ')[0] as string;
    const shown = await http()
      .get(`/api/v1/catalog/sponsored?placement=SEARCH&q=${encodeURIComponent(productWord)}`)
      .expect(200);
    assert.deepEqual(
      shown.body.items.map((i: { promotionId: string }) => i.promotionId),
      [sponsoredOffer.body.promotionId],
    );
    const click = await http()
      .post(`/api/v1/catalog/sponsored/${sponsoredOffer.body.promotionId}/click`)
      .expect(200);
    assert.ok(click.body.clickId, 'the click is kept for the buyer’s next order');
    const counted = await pool.query<{ views: number; clicks: number }>(
      'SELECT views, clicks FROM billing.promotions WHERE id = $1',
      [sponsoredOffer.body.promotionId],
    );
    assert.deepEqual(counted.rows[0], { views: 1, clicks: 1 });
    // Staff see the product, the vendor's plan and whether shoppers see it.
    const running = (
      await http().get('/api/v1/admin/billing').set(bearer(staff)).expect(200)
    ).body.active.find(
      (p: { promotionId: string }) => p.promotionId === sponsoredOffer.body.promotionId,
    );
    assert.equal(running.productSlug, productSlug);
    assert.equal(running.sellerPlan, 'PRO');
    assert.equal(running.notShownReason, null);
    // A featured shop shows with photos of what it sells, and only while it has stock.
    await http()
      .post('/api/v1/admin/billing/settings')
      .set(bearer(staff))
      .send({
        ...settings0,
        commissionBps: 500,
        paymentDetails: 'CCP 0000000000 clé 00',
        featuredWeekMinor: 700_000,
        autoStart: false,
      })
      .expect(200);
    const featured = await http()
      .post('/api/v1/seller/billing/promotions')
      .set(bearer(seller))
      .send({ kind: 'SHOP', days: 7, startsOn: new Date().toISOString().slice(0, 10) })
      .expect(200);
    assert.equal(featured.body.priceMinor, 700_000);
    await http()
      .post(`/api/v1/admin/billing/promotions/${featured.body.promotionId}`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    type Card = { promotionId: string; productCount: number; previews: unknown[] };
    const featuredCard = async () =>
      (await http().get('/api/v1/catalog/featured-shops').expect(200)).body.items.find(
        (c: Card) => c.promotionId === featured.body.promotionId,
      ) as Card | undefined;
    const card = await featuredCard();
    assert.ok(card && card.productCount >= 1 && card.previews.length >= 1, 'card with photos');
    const shopStock = await pool.query<{ id: string; available_quantity: number }>(
      'SELECT id, available_quantity FROM offers.offers WHERE seller_id = $1',
      [sellerId],
    );
    await pool.query('UPDATE offers.offers SET available_quantity = 0 WHERE seller_id = $1', [
      sellerId,
    ]);
    assert.equal(await featuredCard(), undefined, 'no stock: not featured');
    const empty = (
      await http().get('/api/v1/admin/billing').set(bearer(staff)).expect(200)
    ).body.active.find((p: { promotionId: string }) => p.promotionId === featured.body.promotionId);
    assert.equal(empty.notShownReason, 'NO_STOCK');
    for (const row of shopStock.rows)
      await pool.query('UPDATE offers.offers SET available_quantity = $2 WHERE id = $1', [
        row.id,
        row.available_quantity,
      ]);
    // Stopped early in its month: one day of seven stays billed; it leaves the shop at once.
    await http()
      .post(`/api/v1/admin/billing/promotions/${featured.body.promotionId}/stop`)
      .set(bearer(seller))
      .send({})
      .expect(403);
    await http()
      .post(`/api/v1/admin/billing/promotions/${featured.body.promotionId}/stop`)
      .set(bearer(staff))
      .send({ reason: 'Demande du vendeur' })
      .expect(200);
    await http()
      .post(`/api/v1/admin/billing/promotions/${featured.body.promotionId}/stop`)
      .set(bearer(staff))
      .send({})
      .expect(404);
    const afterStop = (await http().get('/api/v1/admin/billing').set(bearer(staff)).expect(200))
      .body;
    const stopped = afterStop.ended.find(
      (p: { promotionId: string }) => p.promotionId === featured.body.promotionId,
    );
    // Billed by the days it ran: stopped the day it started, one day of seven.
    assert.equal(stopped?.priceMinor, 700_000);
    const stoppedLine = (
      await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200)
    ).body.current.lines.find(
      (line: { kind: string; place: string }) => line.kind === 'PROMOTION' && line.place === 'SHOP',
    );
    assert.deepEqual([stoppedLine?.days, stoppedLine?.amountMinor], [1, 100_000]);
    assert.equal(stopped?.reason, 'Demande du vendeur');
    assert.equal(await featuredCard(), undefined, 'stopped: not featured');
    // An order placed within 7 days of a sponsored click is credited to the promotion, once,
    // and only by the buyer who placed it.
    await pool.query(
      `UPDATE billing.promotion_clicks SET clicked_at =
         (SELECT created_at FROM commerce.orders WHERE id = $2) - interval '1 minute'
       WHERE id = $1`,
      [click.body.clickId, order.body.id],
    );
    await http()
      .post(`/api/v1/catalog/sponsored/orders/${order.body.id}`)
      .set(bearer(seller))
      .send({ clickIds: [click.body.clickId] })
      .expect(403);
    const credit = await http()
      .post(`/api/v1/catalog/sponsored/orders/${order.body.id}`)
      .set(bearer(customer))
      .send({ clickIds: [click.body.clickId] })
      .expect(200);
    assert.equal(credit.body.credited, 1);
    const creditAgain = await http()
      .post(`/api/v1/catalog/sponsored/orders/${order.body.id}`)
      .set(bearer(customer))
      .send({ clickIds: [click.body.clickId] })
      .expect(200);
    assert.equal(creditAgain.body.credited, 0, 'a click counts once');
    const creditedRow = await pool.query<{ amount: string }>(
      'SELECT amount_minor AS amount FROM billing.promotion_orders WHERE promotion_id = $1',
      [sponsoredOffer.body.promotionId],
    );
    assert.ok(Number(creditedRow.rows[0]?.amount) > 0, 'credited with the promoted items');
    // Automatic start (Admin switch): a pack planned for tomorrow waits, the seller can cancel
    // the whole pack; one for now starts at once, pauses while sold out and renews at its end.
    await http()
      .post(`/api/v1/admin/billing/promotions/${sponsoredOffer.body.promotionId}/stop`)
      .set(bearer(staff))
      .send({})
      .expect(200);
    await http()
      .post('/api/v1/admin/billing/settings')
      .set(bearer(staff))
      .send({ ...settings0, autoStart: true, packDiscountBps: 2000, searchDayMinor: 10_000 })
      .expect(200);
    const tomorrow = (
      await pool.query<{ day: string }>(
        `SELECT ((now() AT TIME ZONE 'Africa/Algiers')::date + 1)::text AS day`,
      )
    ).rows[0]?.day;
    const planned = await http()
      .post('/api/v1/seller/billing/promotions')
      .set(bearer(seller))
      .send({ kind: 'PACK', offerId: offer.body.id, days: 3, startsOn: tomorrow })
      .expect(200);
    // Staff approve every promotion; a pack with a start day is then planned for that day.
    assert.equal(planned.body.status, 'REQUESTED');
    await http()
      .post(`/api/v1/admin/billing/promotions/${planned.body.promotionId}`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    const pack = await pool.query<{ kind: string; status: string; price: string }>(
      `SELECT kind, status, price_minor AS price FROM billing.promotions WHERE pack_id = $1
       ORDER BY kind`,
      [planned.body.packId],
    );
    assert.deepEqual(
      pack.rows.map((r) => [r.kind, r.status]),
      [
        ['CATEGORY', 'SCHEDULED'],
        ['HOME', 'SCHEDULED'],
        ['SEARCH', 'SCHEDULED'],
      ],
    );
    assert.equal(
      Number(pack.rows.find((r) => r.kind === 'SEARCH')?.price),
      24_000,
      'pack: 20 % off 3 days at 100 DA',
    );
    await app.get<BillingService>(BILLING).tick();
    assert.equal(
      (
        await pool.query('SELECT 1 FROM billing.promotions WHERE pack_id = $1 AND status = $2', [
          planned.body.packId,
          'SCHEDULED',
        ])
      ).rowCount,
      3,
      'not before its day',
    );
    await http()
      .post(`/api/v1/seller/billing/promotions/${planned.body.promotionId}/cancel`)
      .set(bearer(seller))
      .expect(200);
    const live = await http()
      .post('/api/v1/seller/billing/promotions')
      .set(bearer(seller))
      .send({
        kind: 'HOME',
        offerId: offer.body.id,
        days: 2,
        autoRenew: true,
        startsOn: new Date().toISOString().slice(0, 10),
      })
      .expect(200);
    assert.equal(live.body.status, 'REQUESTED');
    await http()
      .post(`/api/v1/admin/billing/promotions/${live.body.promotionId}`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    const liveStock = await pool.query<{ quantity: number }>(
      'SELECT available_quantity AS quantity FROM offers.offers WHERE id = $1',
      [offer.body.id],
    );
    await pool.query('UPDATE offers.offers SET available_quantity = 0 WHERE id = $1', [
      offer.body.id,
    ]);
    await app.get<BillingService>(BILLING).tick();
    const pausedRow = await pool.query<{ paused: boolean; ends: Date }>(
      'SELECT paused_at IS NOT NULL AS paused, ends_at AS ends FROM billing.promotions WHERE id = $1',
      [live.body.promotionId],
    );
    assert.equal(pausedRow.rows[0]?.paused, true, 'sold out: days paused');
    const pausedMail = await pool.query(
      `SELECT 1 FROM platform.outbox_events WHERE event_type = 'promotion.paused'
         AND aggregate_id = $1`,
      [live.body.promotionId],
    );
    assert.equal(pausedMail.rowCount, 1, 'the seller is told');
    await pool.query('UPDATE offers.offers SET available_quantity = $2 WHERE id = $1', [
      offer.body.id,
      liveStock.rows[0]?.quantity ?? 1,
    ]);
    await app.get<BillingService>(BILLING).tick();
    const resumed = await pool.query<{ paused: boolean; ends: Date }>(
      'SELECT paused_at IS NOT NULL AS paused, ends_at AS ends FROM billing.promotions WHERE id = $1',
      [live.body.promotionId],
    );
    assert.equal(resumed.rows[0]?.paused, false);
    assert.ok(
      (resumed.rows[0]?.ends.getTime() ?? 0) > (pausedRow.rows[0]?.ends.getTime() ?? 0),
      'the paused time is given back',
    );
    await pool.query(
      `UPDATE billing.promotions SET ends_at = clock_timestamp() - interval '1 second',
         starts_at = clock_timestamp() - interval '2 days' WHERE id = $1`,
      [live.body.promotionId],
    );
    await app.get<BillingService>(BILLING).tick();
    const renewed = await pool.query<{ id: string; status: string }>(
      'SELECT id, status FROM billing.promotions WHERE renewed_from = $1',
      [live.body.promotionId],
    );
    // Renewal is asked by itself at the end; staff approve it like any promotion.
    assert.equal(renewed.rows[0]?.status, 'REQUESTED', 'renewal asked at its end');
    await http()
      .post(`/api/v1/admin/billing/promotions/${renewed.rows[0]?.id}`)
      .set(bearer(staff))
      .send({ approve: true })
      .expect(200);
    await http()
      .post(`/api/v1/seller/billing/promotions/${renewed.rows[0]?.id}/auto-renew`)
      .set(bearer(seller))
      .send({ on: false })
      .expect(200);
    await http()
      .post(`/api/v1/admin/billing/promotions/${renewed.rows[0]?.id}/stop`)
      .set(bearer(staff))
      .send({})
      .expect(200);
    const endedMail = await pool.query(
      `SELECT 1 FROM platform.outbox_events WHERE event_type = 'promotion.ended'
         AND aggregate_id = $1`,
      [live.body.promotionId],
    );
    assert.equal(endedMail.rowCount, 1);
    const promoView = (
      await http().get('/api/v1/seller/billing').set(bearer(seller)).expect(200)
    ).body.promotions.find(
      (p: { promotionId: string }) => p.promotionId === sponsoredOffer.body.promotionId,
    );
    assert.equal(typeof promoView.orders, 'number');
    // An overdue statement pauses the shop (its offers leave the catalogue) until paid.
    const statement = await pool.query<{ id: string }>(
      `INSERT INTO billing.statements (seller_id, month, reference, delivered_orders, sales_minor,
         commission_minor, promotions_minor, plan_minor, total_minor, status, due_at)
       VALUES ($1, date_trunc('month', now() - interval '1 month')::date, 'ATL-2026-11-TEST01',
         1, 100000, 5000, 0, 0, 5000, 'DUE', now() - interval '1 day') RETURNING id`,
      [sellerId],
    );
    const ticked = await app.get<BillingService>(BILLING).tick();
    assert.ok(ticked.paused >= 1);
    // Its product disappears (no other shop sells it) or at least its offer does.
    const hidden = await http().get(`/api/v1/catalog/products/${productSlug}`);
    assert.ok(
      hidden.status === 404 ||
        !hidden.body.offers.some((o: { id: string }) => o.id === offer.body.id),
      'paused shop hidden',
    );
    await http()
      .post(`/api/v1/admin/billing/statements/${statement.rows[0]?.id}/paid`)
      .set(bearer(staff))
      .send({ method: 'CCP' })
      .expect(200);
    const back = await http().get(`/api/v1/catalog/products/${productSlug}`).expect(200);
    assert.ok(
      back.body.offers.some((o: { id: string }) => o.id === offer.body.id),
      'shop back',
    );
    await http()
      .post('/api/v1/admin/billing/settings')
      .set(bearer(staff))
      .send(settings0)
      .expect(200);
    await http()
      .post('/api/v1/seller/billing/plan')
      .set(bearer(seller))
      .send({ plan: 'FREE' })
      .expect(200);

    // Staff see any seller account in full and can remove content or close accounts.
    await http().get(`/api/v1/admin/sellers/${sellerId}/detail`).set(bearer(seller)).expect(403);
    const detail = await http()
      .get(`/api/v1/admin/sellers/${sellerId}/detail`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(detail.body.seller.sellerId, sellerId);
    assert.equal(detail.body.users[0].email, 'boutique@example.dz');
    assert.ok(detail.body.offers.some((o: { offerId: string }) => o.offerId === offer.body.id));
    assert.ok(detail.body.orders.length >= 1);
    // Everything else the shop has (proposals, discount codes, delivery prices), and staff
    // corrections: shop profile, offer price and stock, codes, delivery price.
    assert.ok(Array.isArray(detail.body.products));
    assert.ok(detail.body.coupons.length >= 1);
    const shopRate = detail.body.deliveryRates.find((r: { enabled: boolean }) => r.enabled);
    assert.ok(shopRate, 'an enabled delivery price is listed');
    const profile = {
      name: 'Boutique corrigée',
      descriptionFr: 'Description corrigée par l’équipe',
      descriptionAr: 'وصف صححه الفريق',
    };
    await http()
      .post(`/api/v1/admin/sellers/${sellerId}/profile`)
      .set(bearer(seller))
      .send(profile)
      .expect(403);
    await http()
      .post(`/api/v1/admin/sellers/${sellerId}/profile`)
      .set(bearer(staff))
      .send(profile)
      .expect(200);
    const before = await http()
      .get(`/api/v1/seller/offers/${offer.body.id}`)
      .set(bearer(seller))
      .expect(200);
    const staffTerms = await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/terms`)
      .set(bearer(staff))
      .send({
        priceMinor: before.body.priceMinor + 100,
        availableQuantity: before.body.availableQuantity + 1,
        expectedVersion: before.body.rowVersion,
      })
      .expect((response) => assert.ok([200, 201].includes(response.status), response.text));
    assert.equal(staffTerms.body.priceMinor, before.body.priceMinor + 100);
    assert.equal(staffTerms.body.availableQuantity, before.body.availableQuantity + 1);
    const code = detail.body.coupons[0].couponId as string;
    await http().post(`/api/v1/admin/coupons/${code}/off`).set(bearer(staff)).expect(200);
    const after = await http()
      .get(`/api/v1/admin/sellers/${sellerId}/detail`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(after.body.seller.name, profile.name);
    assert.equal(
      after.body.coupons.find((c: { couponId: string }) => c.couponId === code).active,
      false,
    );
    await http().post(`/api/v1/admin/coupons/${code}/delete`).set(bearer(staff)).expect(200);
    await http().post(`/api/v1/admin/coupons/${code}/delete`).set(bearer(staff)).expect(404);
    const fee = await http()
      .post(`/api/v1/admin/sellers/${sellerId}/delivery/${shopRate.destinationId}`)
      .set(bearer(staff))
      .send({
        expectedVersion: shopRate.version,
        enabled: true,
        shippingFeeMinor: shopRate.shippingFeeMinor + 1000,
        codCollector: shopRate.codCollector,
      })
      .expect(200);
    assert.equal(fee.body.shippingFeeMinor, shopRate.shippingFeeMinor + 1000);
    await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/status`)
      .set(bearer(staff))
      .send({ status: 'SUSPENDED' })
      .expect(200);
    await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/status`)
      .set(bearer(staff))
      .send({ status: 'APPROVED' })
      .expect(200);
    // An offer that was ordered is kept for the records but taken off sale for good.
    const removed = await http()
      .post(`/api/v1/admin/offers/${offer.body.id}/remove`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(removed.body.outcome, 'ARCHIVED');
    // Audit log: staff see who did what (staff and sellers by login email); sellers cannot.
    await http().get('/api/v1/admin/audit').set(bearer(seller)).expect(403);
    const audit = await http()
      .get('/api/v1/admin/audit?area=product')
      .set(bearer(staff))
      .expect(200);
    const takedown = audit.body.items.find(
      (item: { action: string }) => item.action === 'product.photo_removed',
    );
    assert.ok(takedown, 'the photo takedown is in the audit log');
    assert.equal(takedown.actorEmail, 'ops@example.dz');
    assert.ok(
      audit.body.items.every((item: { action: string }) => item.action.startsWith('product.')),
    );
    const byEntity = await http()
      .get(`/api/v1/admin/audit?entity=${productId}`)
      .set(bearer(staff))
      .expect(200);
    assert.ok(byEntity.body.items.length > 0);
    assert.ok(
      byEntity.body.items.every((item: { entityId: string | null; actorId: string | null }) =>
        [item.entityId, item.actorId].includes(productId),
      ),
    );
    const sellerActions = await http()
      .get('/api/v1/admin/audit?actor=seller_user')
      .set(bearer(staff))
      .expect(200);
    assert.ok(sellerActions.body.items.length > 0);
    // The owner's team actions are audited under the owner's account.
    assert.ok(
      sellerActions.body.items.some(
        (item: { action: string; actorEmail: string | null }) =>
          item.action === 'seller.team_member_invited' && item.actorEmail === 'boutique@example.dz',
      ),
    );
    assert.ok(
      sellerActions.body.items.every(
        (item: { actorType: string; actorEmail: string | null }) =>
          item.actorType === 'seller_user' &&
          // A removed team member's account is erased: its actions keep a placeholder address.
          // (tout@example.dz signed in to its own shop space in the multi-space check;
          // simple@example.dz signed in with its password alone in the pilot check.)
          (item.actorEmail === 'boutique@example.dz' ||
            item.actorEmail === 'tout@example.dz' ||
            item.actorEmail === 'simple@example.dz' ||
            /^deleted-[0-9a-f-]{36}@deleted\.invalid$/.test(item.actorEmail ?? '')),
      ),
    );
    await http().get('/api/v1/admin/audit?area=DROP%20TABLE').set(bearer(staff)).expect(422);
    // Paging continues strictly before the last item shown.
    const first = await http().get('/api/v1/admin/audit').set(bearer(staff)).expect(200);
    if (first.body.next) {
      const older = await http()
        .get(
          `/api/v1/admin/audit?beforeAt=${encodeURIComponent(first.body.next.at)}&beforeId=${first.body.next.id}`,
        )
        .set(bearer(staff))
        .expect(200);
      const shown = new Set(first.body.items.map((item: { id: string }) => item.id));
      assert.ok(older.body.items.every((item: { id: string }) => !shown.has(item.id)));
    }

    // Courier prices: read from the seller's own courier in steps, previewed, then applied.
    const pricesPath = '/api/v1/seller/courier-rates';
    await http()
      .post(pricesPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine', fromWilaya: '99' })
      .expect(422);
    await http()
      .post(pricesPath)
      .set(bearer(customer))
      .send({ provider: 'yalidine', fromWilaya: '16' })
      .expect(403);
    const startedImport = await http()
      .post(pricesPath)
      .set(bearer(seller))
      .send({ provider: 'yalidine', fromWilaya: '16' })
      .expect(200);
    const importId = startedImport.body.item.id as string;
    assert.equal(startedImport.body.item.status, 'FETCHING');
    assert.equal(startedImport.body.item.preview, null);
    await http().post(`${pricesPath}/${importId}/apply`).set(bearer(seller)).expect(409);
    const readyImport = await http()
      .post(`${pricesPath}/${importId}/continue`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(readyImport.body.item.status, 'READY');
    const preview = readyImport.body.item.preview;
    const plannedWilaya = (code: string) =>
      preview.wilayas.find((w: { code: string }) => w.code === code);
    // Alger: the most common price (400 DA home, 300 DA desk); Oran read from Alger (fake: +16).
    assert.deepEqual(plannedWilaya('16'), {
      code: '16',
      enabled: true,
      feeMinor: 40000,
      deskMinor: 30000,
    });
    assert.deepEqual(plannedWilaya('31'), {
      code: '31',
      enabled: true,
      feeMinor: 61600,
      deskMinor: 40000,
    });
    assert.equal(plannedWilaya('01').enabled, false);
    assert.equal(preview.summary.ownPrice, 1);
    assert.ok(preview.unmatched.includes("SIDI M'HAMED"));
    await http().post(`${pricesPath}/${importId}/apply`).set(bearer(customer)).expect(403);
    const appliedImport = await http()
      .post(`${pricesPath}/${importId}/apply`)
      .set(bearer(seller))
      .expect(200);
    assert.equal(appliedImport.body.item.status, 'APPLIED');
    assert.ok(appliedImport.body.changed > 0);
    await http().post(`${pricesPath}/${importId}/apply`).set(bearer(seller)).expect(409);
    const importDestinations = await http().get('/api/v1/delivery/destinations').expect(200);
    const shopperFee = async (code: string) => {
      const target = importDestinations.body.items.find((d: { code: string }) => d.code === code);
      const reply = await http()
        .get(`/api/v1/delivery/fees?destinationId=${target.id}&sellerIds=${sellerId}`)
        .expect(200);
      return reply.body.items[0];
    };
    assert.equal((await shopperFee('ons2021-1601')).shippingFeeMinor, 40000);
    assert.equal((await shopperFee('ons2021-1601')).stopDeskFeeMinor, 30000);
    assert.equal((await shopperFee('ons2021-1630')).shippingFeeMinor, 50000);
    assert.equal((await shopperFee('ons2021-1602')).available, false, 'not named by the courier');
    assert.equal((await shopperFee('ons2021-3101')).shippingFeeMinor, 61600);
    assert.equal((await shopperFee('ons2021-0101')).available, false, 'not delivered');
    // Pickers offer only communes where the shop delivers now (same rule as the checkout).
    const covered = await http().get(`/api/v1/delivery/coverage?sellerIds=${sellerId}`).expect(200);
    const servedIds: string[] = covered.body.items[0].destinationIds;
    const idOf = (code: string) =>
      importDestinations.body.items.find((d: { code: string }) => d.code === code).id;
    assert.ok(servedIds.includes(idOf('ons2021-1601')), 'Alger Centre offered');
    assert.ok(servedIds.includes(idOf('ons2021-3101')), 'Oran offered');
    assert.ok(!servedIds.includes(idOf('ons2021-1602')), 'unnamed commune hidden');
    assert.ok(!servedIds.includes(idOf('ons2021-0101')), 'unserved wilaya hidden');
    const everyShop = await http().get('/api/v1/delivery/coverage').expect(200);
    assert.ok(
      everyShop.body.items.some((item: { sellerId: string }) => item.sellerId === sellerId),
    );
    await http().get('/api/v1/delivery/coverage?sellerIds=not-a-uuid').expect(422);
    const importAudit = await pool.query<{ after_data: { changed: number; provider: string } }>(
      `SELECT after_data FROM platform.audit_events WHERE action = 'seller_delivery.imported'`,
    );
    assert.equal(importAudit.rows.length, 1);
    assert.equal(importAudit.rows[0]?.after_data.provider, 'yalidine');
    const latestImport = await http().get(pricesPath).set(bearer(seller)).expect(200);
    assert.equal(latestImport.body.item.id, importId);

    // Livraison simple (2026-12-22): the customer picks one of the shop's Yalidine offices.
    {
      const alger = idOf('ons2021-1601');
      const list = await http()
        .get(`/api/v1/delivery/desks?sellerId=${sellerId}&destinationId=${alger}`)
        .expect(200);
      assert.equal(list.body.connected, true);
      assert.deepEqual(
        list.body.items.map((d: { id: string }) => d.id),
        ['160101'],
      );
      await http().get('/api/v1/delivery/desks?sellerId=x&destinationId=y').expect(422);
      // The offer is suspended here in the journey: on sale again for this block only.
      const before = await pool.query<{ status: string; available_quantity: number }>(
        'SELECT status, available_quantity FROM offers.offers WHERE id = $1',
        [offer.body.id],
      );
      await pool.query(
        `UPDATE offers.offers SET status = 'APPROVED', available_quantity = 5 WHERE id = $1`,
        [offer.body.id],
      );
      const basket = await http().get('/api/v1/cart').set(bearer(customer)).expect(200);
      const put = await http()
        .put(`/api/v1/cart/items/${offer.body.id}`)
        .set(bearer(customer))
        .send({ quantity: 1, expectedVersion: basket.body.version })
        .expect(200);
      const ask = (extra: object) =>
        http()
          .post('/api/v1/checkout/quotes')
          .set(bearer(customer))
          .send({
            expectedCartVersion: put.body.version,
            destinationId: alger,
            deliveryContact: { recipientName: 'Amina B.', phone: '+213555000000' },
            ...extra,
          });
      const office = { sellerId, deskId: '160101' };
      const refused = async (extra: object) =>
        assert.equal((await ask(extra).expect(409)).body.code, 'DELIVERY_UNAVAILABLE');
      await refused({ deliveryMode: 'HOME', deskChoices: [office] });
      await refused({ deliveryMode: 'STOP_DESK', deskChoices: [{ sellerId, deskId: '999' }] });
      await refused({
        deliveryMode: 'STOP_DESK',
        deskChoices: [{ sellerId: '00000000-0000-4000-8000-000000000001', deskId: '160101' }],
      });
      await refused({ deliveryMode: 'STOP_DESK', deskChoices: [office, office] });
      const plain = await ask({ deliveryMode: 'STOP_DESK' }).expect(201);
      assert.equal(plain.body.sellers[0].deliveryRate.desk, undefined);
      const picked = await ask({ deliveryMode: 'STOP_DESK', deskChoices: [office] }).expect(201);
      const chosen = {
        id: '160101',
        name: 'Agence Bab Ezzouar',
        address: 'Cité 5 juillet',
        communeName: 'Bab Ezzouar',
        provider: 'yalidine',
      };
      assert.deepEqual(picked.body.sellers[0].deliveryRate.desk, chosen);
      const placed = await http()
        .post(`/api/v1/checkout/quotes/${picked.body.id}/place`)
        .set(bearer(customer))
        .set('Idempotency-Key', picked.body.id)
        .send({})
        .expect(200);
      const part = placed.body.sellerOrders[0];
      assert.deepEqual(part.snapshot.deliveryRate.desk, chosen);
      await http()
        .post(`/api/v1/orders/seller-orders/${part.id}/cancel`)
        .set(bearer(customer))
        .send({ expectedVersion: part.version })
        .expect(200);
      await pool.query(
        'UPDATE offers.offers SET status = $2, available_quantity = $3 WHERE id = $1',
        [offer.body.id, before.rows[0]?.status, before.rows[0]?.available_quantity],
      );
    }

    // « Même prix partout »: both fees for every wilaya; a wilaya switched off stays off.
    {
      type Rate = {
        id: string;
        version: number;
        enabled: boolean;
        shippingFeeMinor: number;
        codCollector: string;
        stopDeskFeeMinor?: number | null;
        destination: { id: string; kind?: string; code: string };
      };
      const rates = async (): Promise<Rate[]> =>
        (await http().get('/api/v1/seller/delivery').set(bearer(seller)).expect(200)).body.items;
      const wilayaRates = async () =>
        (await rates()).filter((r) => r.destination.kind === 'WILAYA');
      const off = (await wilayaRates())[0];
      assert.ok(off);
      await http()
        .post(`/api/v1/seller/delivery/${off.destination.id}`)
        .set(bearer(seller))
        .send({
          expectedVersion: off.version,
          enabled: false,
          shippingFeeMinor: off.shippingFeeMinor,
          codCollector: off.codCollector,
        })
        .expect(200);
      const communesBefore = (await rates()).filter((r) => r.destination.kind !== 'WILAYA');
      await http()
        .post('/api/v1/seller/delivery/all')
        .set(bearer(customer))
        .send({ homeFeeMinor: 60000, deskFeeMinor: 40000 })
        .expect(403);
      await http()
        .post('/api/v1/seller/delivery/all')
        .set(bearer(seller))
        .send({ homeFeeMinor: -1, deskFeeMinor: 40000 })
        .expect(422);
      await http()
        .post('/api/v1/seller/delivery/all')
        .set(bearer(seller))
        .send({ homeFeeMinor: 60000, deskFeeMinor: 40000 })
        .expect(200);
      const wilayaCount = new Set(
        importDestinations.body.items
          .map((d: { wilaya?: { id: string } }) => d.wilaya?.id)
          .filter(Boolean),
      ).size;
      const all = await wilayaRates();
      assert.equal(all.length, wilayaCount);
      assert.ok(all.every((r) => r.shippingFeeMinor === 60000 && r.stopDeskFeeMinor === 40000));
      assert.equal(all.find((r) => r.id === off.id)?.enabled, false, 'switched off stays off');
      assert.deepEqual(
        (await rates())
          .filter((r) => r.destination.kind !== 'WILAYA')
          .map((r) => [r.id, r.version]),
        communesBefore.map((r) => [r.id, r.version]),
        'commune prices untouched',
      );
      await http()
        .post('/api/v1/seller/delivery/all')
        .set(bearer(seller))
        .send({ homeFeeMinor: 60000, deskFeeMinor: null })
        .expect(200);
      assert.ok((await wilayaRates()).every((r) => r.stopDeskFeeMinor === undefined));
    }

    // A reported listing removed by staff leaves the public catalogue.
    await http()
      .post(`/api/v1/catalog/products/${productSlug}/reports`)
      .set(bearer(customer))
      .send({ reason: 'PROHIBITED' })
      .expect(201);
    await http()
      .post(`/api/v1/admin/reports/${productId}/resolve`)
      .set(bearer(staff))
      .send({ action: 'REMOVE_PRODUCT' })
      .expect(200);
    await http().get(`/api/v1/catalog/products/${productSlug}`).expect(404);

    // The guest's order is still open: neither account can be closed yet.
    await http().post(`/api/v1/admin/sellers/${sellerId}/close`).set(bearer(staff)).expect(409);
    const found = await http()
      .get(`/api/v1/admin/customers?email=${encodeURIComponent(guestEmail)}`)
      .set(bearer(staff))
      .expect(200);
    assert.equal(found.body.items.length, 1);
    await http()
      .post(`/api/v1/admin/customers/${found.body.items[0].userId}/close`)
      .set(bearer(staff))
      .expect(409);
    // Delivery history (owner, 2026-12-20): counted by account OR delivery phone. Test-only:
    // the first client's two closed orders become failed deliveries to the guest's phone.
    const guestSellerOrder = guestOrder.body.sellerOrders[0].id as string;
    const closed = (
      await pool.query<{ id: string; quote_id: string; status: string; shipment: unknown }>(
        `SELECT so.id, o.quote_id, so.status, so.shipment FROM commerce.seller_orders so
         JOIN commerce.orders o ON o.id = so.order_id
         WHERE o.customer_id = (SELECT customer_id FROM commerce.orders WHERE id = $1)
           AND so.status IN ('DELIVERED', 'CANCELLED') ORDER BY so.created_at LIMIT 2`,
        [sellerOrder.orderId],
      )
    ).rows;
    const [firstClosed, secondClosed] = closed;
    assert.ok(firstClosed && secondClosed);
    const fail = async (row: { id: string; quote_id: string }) => {
      await pool.query('ALTER TABLE commerce.seller_orders DISABLE TRIGGER USER');
      await pool.query('ALTER TABLE commerce.checkout_quotes DISABLE TRIGGER USER');
      await pool.query(
        `UPDATE commerce.seller_orders SET status = 'DELIVERY_FAILED', closed_at = clock_timestamp(),
           shipment = COALESCE(shipment, '{"method":"SELLER_ARRANGED","carrier":"Test","trackingReference":"T1"}')
         WHERE id = $1`,
        [row.id],
      );
      await pool.query(
        `UPDATE commerce.checkout_quotes
           SET snapshot = jsonb_set(snapshot, '{deliveryContact,phone}', '"0555 12 34 56"')
         WHERE id = $1`,
        [row.quote_id],
      );
      await pool.query('ALTER TABLE commerce.checkout_quotes ENABLE TRIGGER USER');
      await pool.query('ALTER TABLE commerce.seller_orders ENABLE TRIGGER USER');
    };
    const guestSignalNow = async () =>
      (
        await http()
          .get(`/api/v1/seller/orders/${guestSellerOrder}/customer-signal`)
          .set(bearer(seller))
          .expect(200)
      ).body;
    const risky = () =>
      http().post(`/api/v1/seller/orders/${guestSellerOrder}/reject`).set(bearer(seller)).send({
        reasonCode: 'RISKY_CUSTOMER',
        expectedVersion: guestOrder.body.sellerOrders[0].version,
      });
    await fail(firstClosed);
    assert.equal((await guestSignalNow()).recentFailedDeliveries, 1, 'matched by phone');
    await risky().expect(422);
    await fail(secondClosed);
    const twoFailed = await guestSignalNow();
    assert.equal(twoFailed.recentFailedDeliveries, 2);
    assert.equal(twoFailed.failedDeliveries, 2);
    const ownHistory = (
      await http().get('/api/v1/account/phone/delivery-history').set(bearer(customer)).expect(200)
    ).body;
    assert.equal(ownHistory.recentFailedDeliveries, 2);
    assert.equal(ownHistory.confirmByPhone, true);
    assert.equal(ownHistory.codBlocked, false, 'blocked only from 3');
    // Once the seller refuses it (« Client à risque », free), both accounts close.
    await http()
      .post(`/api/v1/seller/orders/${guestSellerOrder}/reject`)
      .set(bearer(seller))
      .send({
        reasonCode: 'RISKY_CUSTOMER',
        expectedVersion: guestOrder.body.sellerOrders[0].version,
      })
      .expect((response) => assert.ok([200, 201].includes(response.status)));
    await http()
      .post(`/api/v1/admin/customers/${found.body.items[0].userId}/close`)
      .set(bearer(staff))
      .expect(200);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: guestEmail, password: 'Yacine choisit 2026!' })
      .expect(401);
    const open = await pool.query<{ count: string }>(
      `SELECT count(*) FROM commerce.seller_orders WHERE seller_id = $1
         AND status IN ('AWAITING_SELLER','ACCEPTED','PREPARING','SHIPPED','DELIVERY_REPORTED')`,
      [sellerId],
    );
    if (Number(open.rows[0]?.count ?? 0) === 0) {
      await http().post(`/api/v1/admin/sellers/${sellerId}/close`).set(bearer(staff)).expect(200);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'boutique@example.dz', password })
        .expect(401);
    }
    // Security sweep (owner, 2026-12-20): a second client and a second shop call every route
    // that takes an id with the first client's and the first shop's ids. None may succeed.
    {
      // Created directly: sign-ups through the API are limited per hour.
      await identity.registerSeller(
        {
          email: 'rival@example.dz',
          password,
          locale: 'fr',
          storeName: 'Boutique Rivale',
          descriptionFr: '',
          descriptionAr: '',
          legal: null,
          phone: '213555654321',
        },
        { correlationId: randomUUID() },
      );
      // The journey above used up this address's sign-in allowance; the sweep starts afresh.
      (
        app.get(AuthController) as unknown as { limiter: { windows: Map<string, unknown> } }
      ).limiter.windows.clear();
      const rival = await mfaLogin('rival@example.dz');
      const victimCustomer = (await identity.userIdForEmail('client@example.dz')) as string;
      const owned = await pool.query<{ tbl: string; col: string }>(
        `SELECT c.table_schema || '.' || c.table_name AS tbl, c.column_name AS col
         FROM information_schema.columns c
         JOIN information_schema.columns k ON k.table_schema = c.table_schema
           AND k.table_name = c.table_name AND k.column_name = 'id' AND k.data_type = 'uuid'
         JOIN information_schema.tables t ON t.table_schema = c.table_schema
           AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
         WHERE c.table_schema IN ('commerce', 'catalog', 'sellers', 'billing', 'identity')
           AND c.column_name IN ('customer_id', 'user_id', 'seller_id', 'buyer_id')`,
      );
      const victimIds = new Map<string, string>();
      for (const row of owned.rows) {
        const found = await pool.query<{ id: string }>(
          `SELECT id::text FROM ${row.tbl} WHERE ${row.col} = ANY($1::uuid[]) LIMIT 2`,
          [[victimCustomer, sellerId]],
        );
        for (const r of found.rows) victimIds.set(r.id, row.tbl);
      }
      // Seller orders belong to the shop through their parent order.
      for (const r of (
        await pool.query<{ id: string; order_id: string }>(
          'SELECT id::text, order_id::text FROM commerce.seller_orders WHERE seller_id = $1 LIMIT 3',
          [sellerId],
        )
      ).rows) {
        victimIds.set(r.id, 'commerce.seller_orders');
        victimIds.set(r.order_id, 'commerce.orders');
      }
      victimIds.set(victimCustomer, 'identity.users');
      victimIds.set(sellerId, 'sellers.sellers');
      const owners = [victimCustomer, sellerId];
      const snapshot = async () => {
        const parts: string[] = [];
        for (const row of owned.rows)
          parts.push(
            (
              await pool.query<{ h: string | null }>(
                `SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) AS h FROM ${row.tbl} t
                 WHERE ${row.col} = ANY($1::uuid[])`,
                [owners],
              )
            ).rows[0]?.h ?? '-',
          );
        return parts;
      };
      // Both attackers are real, working accounts (their own pages answer).
      await http().get('/api/v1/seller/orders').set(bearer(rival)).expect(200);
      await http().get('/api/v1/wishlists').set(bearer(second)).expect(200);
      const before = await snapshot();
      const router = (
        app.getHttpAdapter().getInstance() as {
          router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
        }
      ).router;
      const routes = router.stack
        .map((layer) => layer.route)
        .filter((route): route is { path: string; methods: Record<string, boolean> } =>
          Boolean(route && /:(?!slug\b|token\b|file\b|ref\b)\w+/.test(route.path)),
        );
      const call = (method: string, path: string) => {
        const agent = http() as unknown as Record<string, (url: string) => request.Test>;
        const send = agent[method];
        assert.ok(send);
        return send.call(agent, path);
      };
      const hits: string[] = [];
      for (const route of routes) {
        if (route.path.startsWith('/api/v1/admin') || route.path.startsWith('/api/v1/local'))
          continue;
        const attackers = route.path.startsWith('/api/v1/seller')
          ? [['rival shop', rival]]
          : [
              ['second client', second],
              ['rival shop', rival],
            ];
        for (const method of Object.keys(route.methods)) {
          if (method === '_all' || method === 'head' || method === 'options') continue;
          for (const [victimId, table] of victimIds) {
            const path = route.path.replace(/:(\w+)/g, (whole, name: string) =>
              ['slug', 'token', 'file', 'ref'].includes(name) ? 'x' : victimId,
            );
            for (const [who, token] of attackers) {
              const response = await call(method, path)
                .set(bearer(token as string))
                .send({});
              // A read leaks when the answer carries the other account's id.
              if (response.status < 300 && response.text.includes(victimId))
                hits.push(`${method.toUpperCase()} ${route.path} as ${who} with ${table}`);
            }
          }
        }
      }
      // Role escalation: a client on every shop and staff route, a shop on every staff route.
      const allRoutes = router.stack
        .map((layer) => layer.route)
        .filter((route): route is { path: string; methods: Record<string, boolean> } =>
          Boolean(route?.path.match(/^\/api\/v1\/(seller|admin)\//)),
        );
      for (const route of allRoutes) {
        const attackers = route.path.startsWith('/api/v1/admin')
          ? [
              ['second client', second],
              ['rival shop', rival],
            ]
          : [['second client', second]];
        for (const method of Object.keys(route.methods)) {
          if (method === '_all' || method === 'head' || method === 'options') continue;
          const path = route.path.replace(/:(\w+)/g, () => sellerId);
          for (const [who, token] of attackers) {
            const response = await call(method, path)
              .set(bearer(token as string))
              .send({});
            if (response.status < 300 || response.status === 422)
              hits.push(`${response.status} ${method.toUpperCase()} ${route.path} as ${who}`);
          }
        }
      }
      assert.ok(allRoutes.length > 100);
      const after = await snapshot();
      const changed = owned.rows
        .filter((_, i) => before[i] !== after[i])
        .map((row) => `${row.tbl}.${row.col}`);
      assert.ok(routes.length > 100 && victimIds.size > 20);
      assert.deepEqual(hits, []);
      assert.deepEqual(changed, []);
    }
  });
});

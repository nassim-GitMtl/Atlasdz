import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import { EventEnvelopeSchema } from '@atlas/contracts';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { Client, Pool } from 'pg';

import {
  CatalogWriteError,
  PostgresCatalogRepository,
  seedSyntheticCatalog,
  SYNTHETIC_CATALOG_IDS,
} from '../../src/index.js';

describe('PostgreSQL seller catalog', () => {
  const sourceUrl = process.env['DATABASE_URL'];
  if (sourceUrl === undefined)
    throw new Error('DATABASE_URL is required for catalog integration tests');
  const databaseName = `atlas_catalog_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(sourceUrl);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(sourceUrl);
  testUrl.pathname = `/${databaseName}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let pool: Pool;
  let repository: PostgresCatalogRepository;
  const actorUserId = SYNTHETIC_CATALOG_IDS.adminUserId;

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 6 });
    await seedSyntheticCatalog(pool, 'test');
    repository = new PostgresCatalogRepository(pool);
    // A new product is approved only with a proposal photo: these tests attach one first, as
    // the seller would (photo files are the API's concern; the row is what approval checks).
    const review = repository.reviewProduct.bind(repository);
    repository.reviewProduct = async (id, decision, reviewContext, automatic) => {
      if (decision.decision === 'APPROVED') await attachProposalPhoto(id);
      return review(id, decision, reviewContext, automatic);
    };
  });

  after(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    await admin.end();
  });

  const newSeller = async (status = 'APPROVED'): Promise<string> => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO sellers.sellers (id, slug, name, description_fr, description_ar, status)
      VALUES ($1, $2, 'Synthetic test seller', 'Vendeur de test', 'بائع تجريبي', $3)`,
      [id, `test-${id}`, status],
    );
    return id;
  };

  const input = () => ({
    productId: SYNTHETIC_CATALOG_IDS.products[0] as string,
    priceMinor: 1000000,
    availableQuantity: 4,
    handlingDays: 2,
    deliveryFeeMinor: 50000,
  });
  const context = () => ({ actorUserId, correlationId: randomUUID() });
  const attachProposalPhoto = (submissionId: string) =>
    pool.query(
      `INSERT INTO catalog.submission_photos
         (id, submission_id, seller_id, uploaded_by, content_type, byte_size, sha256)
       SELECT gen_random_uuid(), s.id, s.seller_id, $2, 'image/webp', 1, repeat('a', 64)
       FROM catalog.product_submissions s
       WHERE s.id = $1 AND s.revision_of_submission_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM catalog.submission_photos p WHERE p.submission_id = s.id)`,
      [submissionId, actorUserId],
    );

  it('saves up to 3 packs and packs-only offers (owner, 2026-12-21)', async () => {
    const sellerId = await newSeller();
    const offer = await repository.createOffer(
      sellerId,
      {
        ...input(),
        packs: [
          { size: 6, priceMinor: 5000000 },
          { size: 3, priceMinor: 2700000 },
        ],
      },
      context(),
    );
    assert.deepEqual(offer.packs, [
      { size: 3, priceMinor: 2700000 },
      { size: 6, priceMinor: 5000000 },
    ]);
    assert.equal(offer.sellsUnit, true);
    const base = {
      priceMinor: offer.priceMinor,
      availableQuantity: offer.availableQuantity,
      handlingDays: offer.handlingDays,
    };
    // Absent packs keep the saved ones.
    const same = await repository.updateOffer(
      sellerId,
      offer.id,
      { ...base, expectedVersion: offer.rowVersion },
      context(),
    );
    assert.equal(same.rowVersion, offer.rowVersion);
    await assert.rejects(
      repository.updateOffer(
        sellerId,
        offer.id,
        { ...base, expectedVersion: offer.rowVersion, packs: [], sellsUnit: false },
        context(),
      ),
      (error: unknown) => error instanceof CatalogWriteError && error.code === 'OFFER_INVALID',
    );
    const packsOnly = await repository.updateOffer(
      sellerId,
      offer.id,
      { ...base, expectedVersion: offer.rowVersion, sellsUnit: false },
      context(),
    );
    assert.equal(packsOnly.sellsUnit, false);
    assert.equal(packsOnly.packs?.length, 2);
    await repository.approveOffer(actorUserId, offer.id, randomUUID());
    try {
      const marked = await pool.query<{ price: number }>(
        'SELECT commerce.product_price_now($1) AS price',
        [offer.productId],
      );
      // Other shops may sell this product; its baseline must never be the pack-only offer's
      // unusable unit price. Compare it with the public starting prices for every offer.
      const product = await repository.getProduct(
        (await repository.listProducts({ seller: `test-${sellerId}` })).items[0]?.slug ?? '',
      );
      assert.ok(product);
      const startingPrices = product.offers.flatMap((o) => [
        ...(o.sellsUnit !== false && o.availableQuantity > 0 ? [o.priceMinor] : []),
        ...(o.packs ?? []).filter((p) => p.size <= o.availableQuantity).map((p) => p.priceMinor),
      ]);
      assert.equal(marked.rows[0]?.price, Math.min(...startingPrices));
      const filter = { seller: `test-${sellerId}` };
      assert.equal(
        (await repository.listProducts({ ...filter, maxPrice: 2000000 })).items.length,
        0,
      );
      assert.equal(
        (await repository.listProducts({ ...filter, minPrice: 2000000, available: true })).items
          .length,
        1,
      );
      await pool.query('UPDATE offers.offers SET available_quantity=2 WHERE id=$1', [offer.id]);
      assert.equal((await repository.listProducts({ ...filter, available: true })).items.length, 0);
      await pool.query(
        `UPDATE offers.offers SET available_quantity=5,
        packs='[{"size":3,"priceMinor":2700000},{"size":6,"priceMinor":1000000}]' WHERE id=$1`,
        [offer.id],
      );
      assert.equal(
        (await repository.listProducts({ ...filter, maxPrice: 2000000, available: true })).items
          .length,
        0,
      );
      assert.equal(
        (await repository.listProducts({ ...filter, minPrice: 2000000, available: true })).items
          .length,
        1,
      );
    } finally {
      await pool.query("UPDATE offers.offers SET status='WITHDRAWN' WHERE id=$1", [offer.id]);
    }
  });

  it('measures a promotion from the price before a recent raise, at least 5 % off (owner, 2026-12-23)', async () => {
    const sellerId = await newSeller();
    const created = await repository.createOffer(sellerId, input(), context());
    let offer = await repository.approveOffer(actorUserId, created.id, randomUUID());
    const window = {
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    };
    const save = (priceMinor: number, promoMinor: number) =>
      repository.updateOffer(
        sellerId,
        offer.id,
        {
          expectedVersion: offer.rowVersion,
          priceMinor,
          availableQuantity: offer.availableQuantity,
          handlingDays: offer.handlingDays,
          promotion: { priceMinor: promoMinor, ...window },
        },
        context(),
      );
    const tooSmall = (error: unknown) =>
      error instanceof CatalogWriteError && error.code === 'PROMOTION_CUT_TOO_SMALL';
    // −4 % is refused, −5 % accepted.
    await assert.rejects(save(1000000, 960000), tooSmall);
    offer = await save(1000000, 950000);
    assert.equal(offer.promotionReferenceMinor, 1000000);
    // Raised to 12 000 DA: −8 % of the new price is still above the price before the raise.
    await assert.rejects(save(1200000, 1100000), tooSmall);
    offer = await save(1200000, 900000);
    // The seller's screens show the price the cut is measured from.
    assert.equal(offer.promotionReferenceMinor, 1000000);
    assert.equal(
      (await repository.getSellerOffer(sellerId, offer.id))?.promotionReferenceMinor,
      1000000,
    );
    assert.equal(
      (await repository.listSellerOffers(sellerId)).find((o) => o.id === offer.id)
        ?.promotionReferenceMinor,
      1000000,
    );
    try {
      const product = await repository.getProduct(
        (await repository.listProducts({ seller: `test-${sellerId}` })).items[0]?.slug ?? '',
      );
      const shown = product?.offers.find((o) => o.id === offer.id);
      assert.equal(shown?.priceMinor, 900000);
      // Struck price: the price before the raise; then the real price after the promotion.
      assert.equal(shown?.regularPriceMinor, 1000000);
      assert.equal(shown?.priceAfterPromotionMinor, 1200000);
    } finally {
      await pool.query("UPDATE offers.offers SET status='WITHDRAWN' WHERE id=$1", [offer.id]);
    }
  });

  it('updates only owned mutable offer terms with optimistic concurrency and immutable moderation', async () => {
    const sellerId = await newSeller();
    const offer = await repository.createOffer(sellerId, input(), context());
    const change = {
      expectedVersion: offer.rowVersion,
      priceMinor: 123450,
      availableQuantity: 7,
      handlingDays: 3,
    };
    assert.equal(await repository.getSellerOffer(randomUUID(), offer.id), null);
    await assert.rejects(
      repository.updateOffer(await newSeller(), offer.id, change, context()),
      (error: unknown) => error instanceof CatalogWriteError && error.code === 'OFFER_NOT_FOUND',
    );
    const results = await Promise.allSettled([
      repository.updateOffer(sellerId, offer.id, change, context()),
      repository.updateOffer(sellerId, offer.id, { ...change, priceMinor: 234560 }, context()),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const saved = await repository.getSellerOffer(sellerId, offer.id);
    assert.ok(saved);
    assert.equal(saved.rowVersion, 2);
    assert.equal(saved.status, 'PENDING_REVIEW');
    assert.equal(saved.deliveryFeeMinor, offer.deliveryFeeMinor);
    const noOp = await repository.updateOffer(
      sellerId,
      offer.id,
      { ...change, expectedVersion: saved.rowVersion, priceMinor: saved.priceMinor },
      context(),
    );
    assert.equal(noOp.rowVersion, saved.rowVersion);
    const approved = await repository.approveOffer(actorUserId, offer.id, randomUUID());
    const live = await repository.updateOffer(
      sellerId,
      offer.id,
      { ...change, expectedVersion: approved.rowVersion, availableQuantity: 0 },
      context(),
    );
    assert.equal(live.status, 'APPROVED');
    assert.equal(live.availableQuantity, 0);
    const events = await pool.query<{ payload: unknown }>(
      "SELECT payload FROM platform.outbox_events WHERE aggregate_id=$1 AND event_type='offer.updated'",
      [offer.id],
    );
    assert.equal(events.rows.length, 2);
    // A suspended offer cannot be edited; a refused one is corrected and goes back to review.
    await pool.query("UPDATE offers.offers SET status='SUSPENDED' WHERE id=$1", [offer.id]);
    await assert.rejects(
      repository.updateOffer(
        sellerId,
        offer.id,
        { ...change, expectedVersion: live.rowVersion },
        context(),
      ),
    );
    await pool.query("UPDATE offers.offers SET status='REJECTED' WHERE id=$1", [offer.id]);
    const resubmitted = await repository.updateOffer(
      sellerId,
      offer.id,
      { ...change, expectedVersion: live.rowVersion },
      context(),
    );
    assert.equal(resubmitted.status, 'PENDING_REVIEW');
    await pool.query("UPDATE sellers.sellers SET status='SUSPENDED' WHERE id=$1", [sellerId]);
    await assert.rejects(
      repository.updateOffer(sellerId, offer.id, change, context()),
      (error: unknown) =>
        error instanceof CatalogWriteError && error.code === 'SELLER_NOT_APPROVED',
    );
  });

  it('rolls back an offer edit and its audit if outbox evidence cannot commit', async () => {
    const sellerId = await newSeller();
    const offer = await repository.createOffer(sellerId, input(), context());
    await pool.query(
      `INSERT INTO platform.outbox_events(event_type,event_version,producer,aggregate_type,aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id) VALUES('offer.updated',1,'atlas-api','offer',$1,2,'{}','seller_user',$2,$3)`,
      [offer.id, actorUserId, randomUUID()],
    );
    await assert.rejects(
      repository.updateOffer(
        sellerId,
        offer.id,
        { expectedVersion: 1, priceMinor: 1, availableQuantity: 0, handlingDays: 0 },
        context(),
      ),
    );
    assert.deepEqual(await repository.getSellerOffer(sellerId, offer.id), offer);
    const audit = await pool.query(
      "SELECT action FROM platform.audit_events WHERE entity_id=$1 AND action='offer.updated'",
      [offer.id],
    );
    assert.equal(audit.rows.length, 0);
  });

  it('publishes six persisted products with deterministic literal search, category and seller filtering', async () => {
    const all = await repository.listProducts();
    assert.equal(all.items.length, 6);
    assert.deepEqual(
      all.items.map((product) => product.slug),
      [...all.items.map((product) => product.slug)].sort(),
    );
    assert.equal(
      (await repository.listProducts({ query: 'قلاية' })).items[0]?.slug,
      'air-fryer-5l',
    );
    assert.equal((await repository.listProducts({ query: 'Friteuse' })).items.length, 1);
    const categories = await repository.listCategories('Friteuse');
    assert.equal(
      categories.items.reduce((total, category) => total + category.productCount, 0),
      1,
    );
    assert.equal((await repository.listCategories('no-such-product-xyz')).items.length, 0);
    for (const query of ['Friteuze', 'Friteusee', 'Frteuse', 'Frtieuse']) {
      const similar = await repository.listProducts({ query });
      assert.equal(similar.similar, true);
      assert.deepEqual(
        similar.items.map((product) => product.slug),
        ['air-fryer-5l'],
      );
      assert.equal(similar.total, 1);
      assert.equal(
        (await repository.listCategories(query)).items.reduce(
          (sum, category) => sum + category.productCount,
          0,
        ),
        1,
      );
    }
    assert.equal(
      (await repository.listProducts({ query: 'Friteuze', minPrice: 99999999 })).total,
      0,
    );
    // Accents, case and Arabic spelling variants do not matter.
    const slugsFor = async (query: string) =>
      (await repository.listProducts({ query })).items.map((item) => item.slug);
    assert.deepEqual(await slugsFor('MACHINE A CAFE'), ['coffee-maker-compact']);
    assert.deepEqual(await slugsFor('\u0627\u0644\u0629 \u0642\u0647\u0648\u0647'), [
      'coffee-maker-compact',
    ]);
    assert.deepEqual(await slugsFor('\u0642\u064e\u0644\u0627\u064a\u0647'), ['air-fryer-5l']);
    assert.equal((await repository.listProducts({ query: 'caf_' })).items.length, 0);
    // Arabic presentation forms (as some copy-paste sources produce them).
    assert.deepEqual(await slugsFor('\ufed7\ufefc\ufef3\ufe94'), ['air-fryer-5l']);
    assert.equal((await repository.listProducts({ category: 'phones' })).items.length, 2);
    assert.equal((await repository.listProducts({ seller: 'maison-plus' })).items.length, 2);
    assert.equal((await repository.listProducts({ limit: 2 })).items.length, 2);
    // Price range on each product's lowest offer price (offers come cheapest first).
    const lowest = (product: { offers: { priceMinor: number }[] }) =>
      Math.min(...product.offers.map((offer) => offer.priceMinor));
    const prices = all.items.map(lowest).sort((a, b) => a - b);
    const middle = prices[Math.floor(prices.length / 2)] ?? 0;
    const cheap = await repository.listProducts({ maxPrice: middle, limit: 100 });
    assert.ok(cheap.items.length > 0 && cheap.items.every((item) => lowest(item) <= middle));
    const dear = await repository.listProducts({ minPrice: middle, limit: 100 });
    assert.ok(dear.items.length > 0 && dear.items.every((item) => lowest(item) >= middle));
    assert.equal(
      (cheap.total ?? 0) + (dear.total ?? 0) - prices.filter((price) => price === middle).length,
      all.total,
    );
    assert.equal(
      (await repository.listProducts({ minPrice: middle + 1, maxPrice: middle - 1 })).total,
      0,
    );
    // A list of slugs (device favorites) in one query; unknown slugs are simply absent.
    const picked = await repository.listProducts({
      slugs: ['air-fryer-5l', 'earbuds-wireless', 'no-such-product'],
      limit: 60,
    });
    assert.deepEqual(picked.items.map((item) => item.slug).sort(), [
      'air-fryer-5l',
      'earbuds-wireless',
    ]);
    for (const query of ['%', '_', "' OR true --", '\\']) {
      assert.equal((await repository.listProducts({ query })).items.length, 0);
    }
    assert.equal((await repository.getProduct('air-fryer-5l'))?.offers[0]?.priceMinor, 1250000);
    assert.equal(await repository.getProduct('missing-product'), null);
    assert.equal((await repository.getSeller('maison-plus'))?.id, SYNTHETIC_CATALOG_IDS.sellers[0]);
    assert.equal(await repository.getSeller('missing-seller'), null);
    // Socials show only once filled in (owner, 2026-12-22); the stored names are checked.
    assert.equal((await repository.getSeller('maison-plus'))?.socials, undefined);
    await pool.query("UPDATE sellers.sellers SET instagram='maison.plus' WHERE id=$1", [
      SYNTHETIC_CATALOG_IDS.sellers[0],
    ]);
    assert.deepEqual((await repository.getSeller('maison-plus'))?.socials, {
      instagram: 'maison.plus',
    });
    assert.equal(typeof (await repository.getSeller('maison-plus'))?.deliveryWilayas, 'number');
    await assert.rejects(
      pool.query("UPDATE sellers.sellers SET facebook='https://x.example' WHERE id=$1", [
        SYNTHETIC_CATALOG_IDS.sellers[0],
      ]),
    );
    await pool.query('UPDATE sellers.sellers SET instagram=NULL WHERE id=$1', [
      SYNTHETIC_CATALOG_IDS.sellers[0],
    ]);
  });

  it('filters by brand, preparation days, promotion, pre-order, verified shop, delivery and stars', async () => {
    const all = await repository.listProducts({ limit: 100 });
    // A brand on two products (any case), a promotion on one offer of a third (synthetic rows).
    await pool.query(
      `UPDATE catalog.products SET specs = jsonb_build_array(jsonb_build_object('key','brand','value',
         CASE slug WHEN 'air-fryer-5l' THEN 'Philips' ELSE 'PHILIPS ' END))
       WHERE slug IN ('air-fryer-5l', 'coffee-maker-compact')`,
    );
    const promoted = all.items.find((item) => item.slug === 'earbuds-wireless')?.offers[0];
    assert.ok(promoted);
    await pool.query(
      `UPDATE offers.offers SET promo_price_minor = price_minor - 100,
         promo_starts_at = now() - interval '1 day', promo_ends_at = now() + interval '5 days' WHERE id = $1`,
      [promoted.id],
    );
    try {
      const slugs = async (input: Parameters<typeof repository.listProducts>[0]) =>
        (await repository.listProducts({ limit: 100, ...input })).items
          .map((item) => item.slug)
          .sort();
      assert.deepEqual(await slugs({ brands: ['philips'] }), [
        'air-fryer-5l',
        'coffee-maker-compact',
      ]);
      const counted = await repository.listProducts({ brands: ['philips'] });
      // Both spellings count as one brand.
      assert.deepEqual(
        counted.brands?.map((brand) => [brand.name.toLowerCase(), brand.count]),
        [['philips', 2]],
      );
      assert.deepEqual(await slugs({ promo: true }), ['earbuds-wireless']);
      assert.deepEqual(await slugs({ readyOnly: true }), await slugs({}));
      const fastest = Math.min(
        ...all.items.flatMap((item) => item.offers.map((o) => o.handlingDays)),
      );
      const quick = await repository.listProducts({ limit: 100, maxHandlingDays: fastest });
      assert.ok(
        quick.items.length > 0 &&
          quick.items.every((item) => item.offers.some((o) => o.handlingDays <= fastest)),
      );
      // No published reviews, no verified shop in this data: nothing, and no error.
      assert.equal((await repository.listProducts({ minRating: 4 })).total, 0);
      assert.equal((await repository.listProducts({ verified: true })).total, 0);
      for (const input of [{ freeShipping: true }, { stopDesk: true }]) {
        const found = await repository.listProducts({ limit: 100, ...input });
        assert.ok((found.total ?? 0) <= (all.total ?? 0));
      }
    } finally {
      await pool.query(
        `UPDATE catalog.products SET specs = '[]'::jsonb WHERE slug IN ('air-fryer-5l', 'coffee-maker-compact')`,
      );
      await pool.query(
        `UPDATE offers.offers SET promo_price_minor = NULL, promo_starts_at = NULL, promo_ends_at = NULL WHERE id = $1`,
        [promoted.id],
      );
    }
  });

  it('excludes suspended sellers, restricted or unapproved categories, unapproved products and hidden offers', async () => {
    const cases = [
      {
        table: 'sellers.sellers',
        id: SYNTHETIC_CATALOG_IDS.sellers[0],
        column: 'status',
        value: 'SUSPENDED',
        restore: 'APPROVED',
      },
      {
        table: 'catalog.categories',
        id: SYNTHETIC_CATALOG_IDS.categories[0],
        column: 'restriction_class',
        value: 'REVIEW_REQUIRED',
        restore: 'STANDARD',
      },
      {
        table: 'catalog.categories',
        id: SYNTHETIC_CATALOG_IDS.categories[0],
        column: 'moderation_status',
        value: 'PENDING_REVIEW',
        restore: 'APPROVED',
      },
      {
        table: 'catalog.categories',
        id: SYNTHETIC_CATALOG_IDS.categories[0],
        column: 'status',
        value: 'INACTIVE',
        restore: 'ACTIVE',
      },
      {
        table: 'catalog.products',
        id: SYNTHETIC_CATALOG_IDS.products[5],
        column: 'moderation_status',
        value: 'PENDING_REVIEW',
        restore: 'APPROVED',
      },
      {
        table: 'catalog.products',
        id: SYNTHETIC_CATALOG_IDS.products[5],
        column: 'status',
        value: 'INACTIVE',
        restore: 'ACTIVE',
      },
      {
        table: 'offers.offers',
        id: SYNTHETIC_CATALOG_IDS.offers[5],
        column: 'status',
        value: 'SUSPENDED',
        restore: 'APPROVED',
      },
    ];
    for (const item of cases) {
      await pool.query(`UPDATE ${item.table} SET ${item.column} = $1 WHERE id = $2`, [
        item.value,
        item.id,
      ]);
      try {
        assert.equal(
          await repository.getProduct('coffee-maker-compact'),
          null,
          `${item.table}.${item.column}`,
        );
        assert.equal(
          (await repository.listProducts()).items.some((p) => p.slug === 'coffee-maker-compact'),
          false,
        );
        if (item.table === 'sellers.sellers')
          assert.equal(await repository.getSeller('maison-plus'), null);
      } finally {
        await pool.query(`UPDATE ${item.table} SET ${item.column} = $1 WHERE id = $2`, [
          item.restore,
          item.id,
        ]);
      }
    }
  });

  it('creates a private pending offer for the scoped seller and atomically publishes only after approval', async () => {
    const sellerId = await newSeller();
    const otherSellerId = await newSeller();
    const created = await repository.createOffer(sellerId, input(), context());
    assert.equal(created.status, 'PENDING_REVIEW');
    assert.equal(created.sellerId, sellerId);
    await assert.rejects(
      repository.createOffer(sellerId, input(), context()),
      (error: unknown) =>
        error instanceof CatalogWriteError && error.code === 'OFFER_ALREADY_EXISTS',
    );
    assert.deepEqual(
      (await repository.listSellerOffers(sellerId)).map((o) => o.id),
      [created.id],
    );
    assert.deepEqual(await repository.listSellerOffers(otherSellerId), []);
    assert.equal(
      (await repository.getProduct('air-fryer-5l'))?.offers.some((o) => o.id === created.id),
      false,
    );
    const approved = await repository.approveOffer(actorUserId, created.id, randomUUID());
    assert.equal(approved.status, 'APPROVED');
    assert.equal(approved.rowVersion, 2);
    assert.equal(
      (await repository.getProduct('air-fryer-5l'))?.offers.some((o) => o.id === created.id),
      true,
    );
    await assert.rejects(
      repository.approveOffer(actorUserId, created.id, randomUUID()),
      (error: unknown) => error instanceof CatalogWriteError && error.code === 'OFFER_NOT_PENDING',
    );
    const audit = await pool.query(
      'SELECT action, actor_id, entity_version FROM platform.audit_events WHERE entity_id = $1 ORDER BY entity_version',
      [created.id],
    );
    assert.deepEqual(
      audit.rows.map((row) => row['action']),
      ['offer.created', 'offer.activated'],
    );
    assert.equal(
      audit.rows.every((row) => row['actor_id'] === actorUserId),
      true,
    );
    const events = await pool.query(
      `SELECT event_id, event_type, event_version, occurred_at, producer,
      aggregate_type, aggregate_id, aggregate_version, correlation_id, causation_id, actor_type, actor_id, payload
      FROM platform.outbox_events WHERE aggregate_id = $1 ORDER BY aggregate_version`,
      [created.id],
    );
    assert.equal(events.rows.length, 2);
    for (const row of events.rows) {
      assert.equal(
        EventEnvelopeSchema.safeParse({
          eventId: row['event_id'],
          eventType: row['event_type'],
          eventVersion: row['event_version'],
          occurredAt: (row['occurred_at'] as Date).toISOString(),
          producer: row['producer'],
          aggregateType: row['aggregate_type'],
          aggregateId: row['aggregate_id'],
          aggregateVersion: Number(row['aggregate_version']),
          correlationId: row['correlation_id'],
          causationId: row['causation_id'],
          actor: { type: row['actor_type'], id: row['actor_id'] },
          data: row['payload'],
        }).success,
        true,
      );
    }
    const sellerFiltered = await repository.listProducts({ seller: `test-${sellerId}` });
    assert.equal(sellerFiltered.items.length, 1);
    assert.deepEqual(
      sellerFiltered.items[0]?.offers.map((o) => o.seller.id),
      [sellerId],
    );
  });

  it('rejects suspended sellers and unapproved products before creating an offer', async () => {
    const sellerId = await newSeller('SUSPENDED');
    await assert.rejects(
      repository.createOffer(sellerId, input(), context()),
      (error: unknown) =>
        error instanceof CatalogWriteError && error.code === 'SELLER_NOT_APPROVED',
    );
    const approvedSeller = await newSeller();
    await assert.rejects(
      repository.createOffer(approvedSeller, { ...input(), productId: randomUUID() }, context()),
      (error: unknown) =>
        error instanceof CatalogWriteError && error.code === 'PRODUCT_NOT_AVAILABLE',
    );
    assert.deepEqual(await repository.listSellerOffers(sellerId), []);
    assert.deepEqual(await repository.listSellerOffers(approvedSeller), []);
  });

  it('rolls back approval and its audit if outbox persistence fails', async () => {
    const sellerId = await newSeller();
    const created = await repository.createOffer(sellerId, input(), context());
    await pool.query(
      `INSERT INTO platform.outbox_events (event_type, event_version, producer, aggregate_type,
      aggregate_id, aggregate_version, payload, actor_type, actor_id, correlation_id)
      VALUES ('offer.activated', 1, 'atlas-api', 'offer', $1, 2, '{}', 'staff', $2, $3)`,
      [created.id, actorUserId, randomUUID()],
    );
    await assert.rejects(repository.approveOffer(actorUserId, created.id, randomUUID()), {
      code: '23505',
    });
    assert.equal((await repository.listSellerOffers(sellerId))[0]?.status, 'PENDING_REVIEW');
    assert.equal((await repository.listSellerOffers(sellerId))[0]?.rowVersion, 1);
    const audit = await pool.query(
      'SELECT action FROM platform.audit_events WHERE entity_id = $1',
      [created.id],
    );
    assert.deepEqual(
      audit.rows.map((row) => row['action']),
      ['offer.created'],
    );
  });

  it('serializes concurrent approval to one state transition and one activation event', async () => {
    const sellerId = await newSeller();
    const created = await repository.createOffer(sellerId, input(), context());
    const results = await Promise.allSettled([
      repository.approveOffer(actorUserId, created.id, randomUUID()),
      repository.approveOffer(actorUserId, created.id, randomUUID()),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const rejected = results.find((r) => r.status === 'rejected');
    assert.equal(
      rejected?.status === 'rejected' &&
        rejected.reason instanceof CatalogWriteError &&
        rejected.reason.code === 'OFFER_NOT_PENDING',
      true,
    );
    const events = await pool.query(
      "SELECT count(*)::integer AS count FROM platform.outbox_events WHERE aggregate_id = $1 AND event_type = 'offer.activated'",
      [created.id],
    );
    assert.equal(events.rows[0]?.['count'], 1);
  });

  it('approves a new product only once its proposal has a photo', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const proposal = await repository.submitProduct(
      sellerId,
      {
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Produit sans photo', ar: 'منتج بلا صورة' },
        description: { fr: 'Description de test', ar: 'وصف تجريبي' },
      },
      context(),
    );
    const withoutPhoto = Object.getPrototypeOf(repository).reviewProduct.bind(
      repository,
    ) as typeof repository.reviewProduct;
    await assert.rejects(
      withoutPhoto(proposal.id, { decision: 'APPROVED', expectedVersion: 1 }, context()),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'PHOTO_REQUIRED',
    );
    // Nothing changed: still awaiting review, no product; refusing needs no photo.
    const [pending] = (await repository.listPendingProducts()).filter(
      (item) => item.id === proposal.id,
    );
    assert.equal(pending?.status, 'PENDING_REVIEW');
    assert.equal(pending?.productId, null);
    await attachProposalPhoto(proposal.id);
    const approved = await withoutPhoto(
      proposal.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.ok(approved.productId);
    assert.equal((await repository.getReviewSubmission(proposal.id))?.status, 'APPROVED');
    assert.ok(
      (await repository.listReviewHistory('APPROVED')).some((item) => item.id === proposal.id),
    );
    assert.ok(
      !(await repository.listReviewHistory('PENDING_REVIEW')).some(
        (item) => item.id === proposal.id,
      ),
    );
    assert.ok(
      (await repository.listReviewHistory()).some(
        (item) => item.id === proposal.id && item.status === 'APPROVED',
      ),
    );
    assert.ok(!(await repository.listPendingProducts()).some((item) => item.id === proposal.id));
    assert.equal(await repository.getReviewSubmission(randomUUID()), null);
  });

  it('submits products privately with concurrent retry safety and seller isolation', async () => {
    const sellerId = await newSeller();
    const other = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const data = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Produit proposé', ar: 'منتج مقترح' },
      description: { fr: 'Description de test', ar: 'وصف تجريبي' },
    };
    const [a, b] = await Promise.all([
      repository.submitProduct(sellerId, data, context()),
      repository.submitProduct(sellerId, data, context()),
    ]);
    assert.equal(a.id, b.id);
    assert.equal(a.status, 'PENDING_REVIEW');
    assert.equal(a.productId, null);
    assert.equal((await repository.listProductSubmissions(other)).length, 0);
    await assert.rejects(
      repository.submitProduct(
        sellerId,
        { ...data, title: { ...data.title, fr: 'Different' } },
        context(),
      ),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'PRODUCT_STATE_CONFLICT',
    );
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM platform.outbox_events WHERE aggregate_id=$1',
          [a.id],
        )
      ).rows[0]?.['count'],
      1,
    );
    const review = await repository.reviewProduct(
      a.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.ok(review.productId);
    assert.equal(review.rowVersion, 2);
    assert.deepEqual(
      await repository.reviewProduct(a.id, { decision: 'APPROVED', expectedVersion: 1 }, context()),
      review,
    );
    const selected = (await repository.listOfferProducts()).find((p) => p.id === review.productId);
    assert.ok(selected);
    // The proposal's photo became the product's cover.
    assert.match(selected.imageUrl, /^\/media\/[0-9a-f-]{36}\.webp$/);
    assert.equal(await repository.getProduct(selected.slug), null);
    const offer = await repository.createOffer(
      sellerId,
      { ...input(), productId: review.productId },
      context(),
    );
    assert.equal(await repository.getProduct(selected.slug), null);
    await repository.approveOffer(actorUserId, offer.id, randomUUID());
    assert.equal((await repository.getProduct(selected.slug))?.offers[0]?.id, offer.id);
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM platform.outbox_events WHERE aggregate_id=$1',
          [a.id],
        )
      ).rows[0]?.['count'],
      2,
    );
  });

  it('sells product options: one offer per option, named explicitly, options only ever added', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const base = {
      categoryId: category.id,
      title: { fr: 'T-shirt en coton', ar: 'قميص قطني' },
      description: { fr: 'Coton peigné', ar: 'قطن ممشط' },
    };
    const refusedVariant = (e: unknown) =>
      e instanceof CatalogWriteError && e.code === 'VARIANT_REQUIRED';
    const submitted = await repository.submitProduct(
      sellerId,
      { ...base, requestId: randomUUID(), variants: { kind: 'size', labels: ['S', 'M', 'L'] } },
      context(),
    );
    assert.deepEqual(submitted.variants, { kind: 'size', labels: ['S', 'M', 'L'] });
    const approved = await repository.reviewProduct(
      submitted.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    const productId = approved.productId as string;
    const entry = (await repository.listOfferProducts()).find((p) => p.id === productId);
    assert.equal(entry?.variantKind, 'size');
    assert.deepEqual(
      entry?.variants?.map((v) => v.label),
      ['S', 'M', 'L'],
    );
    const [small, medium] = entry?.variants ?? [];
    assert.ok(small && medium);
    // No implied option, and none from another product.
    await assert.rejects(
      repository.createOffer(sellerId, { ...input(), productId }, context()),
      refusedVariant,
    );
    const plainVariant = await pool.query<{ id: string }>(
      'SELECT id FROM catalog.product_variants WHERE product_id=$1',
      [SYNTHETIC_CATALOG_IDS.products[0]],
    );
    await assert.rejects(
      repository.createOffer(
        sellerId,
        { ...input(), productId, variantId: plainVariant.rows[0]?.id as string },
        context(),
      ),
      refusedVariant,
    );
    const mediumOffer = await repository.createOffer(
      sellerId,
      { ...input(), productId, variantId: medium.id },
      context(),
    );
    assert.equal(mediumOffer.variantLabel, 'M');
    await assert.rejects(
      repository.createOffer(sellerId, { ...input(), productId, variantId: medium.id }, context()),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'OFFER_ALREADY_EXISTS',
    );
    const smallOffer = await repository.createOffer(
      sellerId,
      { ...input(), productId, variantId: small.id, priceMinor: 900000 },
      context(),
    );
    await repository.approveOffer(actorUserId, mediumOffer.id, randomUUID());
    await repository.approveOffer(actorUserId, smallOffer.id, randomUUID());
    const page = await repository.getProduct(entry?.slug as string);
    assert.equal(page?.variantKind, 'size');
    assert.deepEqual(
      page?.variants?.map((v) => v.label),
      ['S', 'M', 'L'],
    );
    assert.deepEqual(
      page?.offers.map((o) => [o.variantLabel, o.priceMinor]),
      [
        ['S', 900000],
        ['M', 1000000],
      ],
    );
    // A revision adds XL; leaving S out never removes it (an offer sells it).
    const revision = await repository.submitProduct(
      sellerId,
      {
        ...base,
        requestId: randomUUID(),
        revisionOfSubmissionId: submitted.id,
        variants: { kind: 'size', labels: ['M', 'L', 'XL'] },
      },
      context(),
    );
    await repository.reviewProduct(
      revision.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.deepEqual(
      (await repository.getProduct(entry?.slug as string))?.variants?.map((v) => v.label),
      ['S', 'M', 'L', 'XL'],
    );
    // Options cannot be added to a product already sold without them.
    const plain = await repository.submitProduct(
      sellerId,
      { ...base, requestId: randomUUID() },
      context(),
    );
    const plainProduct = (
      await repository.reviewProduct(
        plain.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      )
    ).productId as string;
    await repository.createOffer(sellerId, { ...input(), productId: plainProduct }, context());
    await assert.rejects(
      repository.submitProduct(
        sellerId,
        {
          ...base,
          requestId: randomUUID(),
          revisionOfSubmissionId: plain.id,
          variants: { kind: 'color', labels: ['Rouge', 'Bleu'] },
        },
        context(),
      ),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'VARIANTS_LOCKED',
    );
    // The same option twice (any case) is refused before anything is stored.
    await assert.rejects(
      repository.submitProduct(
        sellerId,
        { ...base, requestId: randomUUID(), variants: { kind: 'size', labels: ['M', 'm'] } },
        context(),
      ),
    );
  });

  it('lets a shop hide, show and delete its products, and sell a deleted one again', async () => {
    const sellerId = await newSeller();
    const [category] = await repository.listProductCategories(sellerId);
    assert.ok(category);
    const base = {
      categoryId: category.id,
      title: { fr: 'Masquable', ar: 'قابل للإخفاء' },
      description: { fr: 'Description', ar: 'الوصف' },
    };
    const proposal = await repository.submitProduct(
      sellerId,
      { ...base, requestId: randomUUID() },
      context(),
    );
    const approved = await repository.reviewProduct(
      proposal.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.ok(approved.productId);
    const productId = approved.productId;
    const created = await repository.createOffer(sellerId, { ...input(), productId }, context());
    const live = await repository.approveOffer(actorUserId, created.id, randomUUID());
    const failsWith = (code: string) => (e: unknown) =>
      e instanceof CatalogWriteError && e.code === code;
    const change = (action: 'HIDE' | 'SHOW' | 'DELETE', version: number, seller = sellerId) =>
      repository.setOfferVisibility(
        seller,
        live.id,
        { action, expectedVersion: version },
        context(),
      );

    const hidden = await change('HIDE', live.rowVersion);
    assert.equal(hidden.status, 'PAUSED');
    await assert.rejects(change('HIDE', hidden.rowVersion), failsWith('OFFER_STATE_CONFLICT'));
    await assert.rejects(change('SHOW', live.rowVersion), failsWith('OFFER_STATE_CONFLICT'));
    const shown = await change('SHOW', hidden.rowVersion);
    assert.equal(shown.status, 'APPROVED');
    await assert.rejects(
      change('DELETE', shown.rowVersion, await newSeller()),
      failsWith('OFFER_NOT_FOUND'),
    );

    // « Supprimer » the product: its offer is withdrawn and both leave the shop's lists.
    await repository.removeProduct(sellerId, proposal.id, context());
    assert.equal((await repository.getSellerOffer(sellerId, live.id))?.status, 'WITHDRAWN');
    assert.ok(!(await repository.listSellerOffers(sellerId)).some((o) => o.id === live.id));
    assert.ok(
      !(await repository.listProductSubmissions(sellerId)).some((s) => s.id === proposal.id),
    );
    await assert.rejects(
      repository.removeProduct(sellerId, proposal.id, context()),
      failsWith('PRODUCT_NOT_AVAILABLE'),
    );

    // Selling it again revives the same offer (past orders point at it) and the product.
    const again = await repository.createOffer(sellerId, { ...input(), productId }, context());
    assert.equal(again.id, live.id);
    assert.equal(again.status, 'PENDING_REVIEW');
    assert.ok(
      (await repository.listProductSubmissions(sellerId)).some((s) => s.id === proposal.id),
    );

    // A proposal still under review is withdrawn.
    const pending = await repository.submitProduct(
      sellerId,
      { ...base, requestId: randomUUID(), title: { fr: 'Autre', ar: 'آخر' } },
      context(),
    );
    await repository.removeProduct(sellerId, pending.id, context());
    const row = await pool.query<{ status: string }>(
      'SELECT status FROM catalog.product_submissions WHERE id=$1',
      [pending.id],
    );
    assert.equal(row.rows[0]?.status, 'WITHDRAWN');
  });

  it('lets a shop change a product that was moved out of the category it was proposed in', async () => {
    const sellerId = await newSeller();
    const categories = await repository.listProductCategories(sellerId);
    const [first, second] = categories;
    assert.ok(first && second);
    const originalInput = {
      requestId: randomUUID(),
      categoryId: first.id,
      title: { fr: 'Déplacé', ar: 'منقول' },
      description: { fr: 'Description', ar: 'الوصف' },
    };
    const original = await repository.submitProduct(sellerId, originalInput, context());
    const approved = await repository.reviewProduct(
      original.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.ok(approved.productId);
    await pool.query('UPDATE catalog.products SET category_id=$2 WHERE id=$1', [
      approved.productId,
      second.id,
    ]);
    // The form still names the first category: the change lands where the product is now.
    const revision = await repository.submitProduct(
      sellerId,
      {
        ...originalInput,
        requestId: randomUUID(),
        revisionOfSubmissionId: original.id,
        title: { fr: 'Corrigé', ar: 'مصحح' },
      },
      context(),
    );
    const stored = await pool.query<{ category_id: string }>(
      'SELECT category_id FROM catalog.product_submissions WHERE id=$1',
      [revision.id],
    );
    assert.equal(stored.rows[0]?.category_id, second.id);
    const reviewed = await repository.reviewProduct(
      revision.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.equal(reviewed.status, 'APPROVED');
  });

  it('keeps revisions private, owner-scoped, reviewable and linear without changing offers or product identity', async () => {
    const sellerId = await newSeller();
    const otherSeller = await newSeller();
    const categories = await repository.listProductCategories(sellerId);
    const category = categories[0];
    assert.ok(category);
    const originalInput = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Original', ar: 'الأصل' },
      description: { fr: 'Description', ar: 'الوصف' },
    };
    const original = await repository.submitProduct(sellerId, originalInput, context());
    const approved = await repository.reviewProduct(
      original.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    assert.ok(approved.productId);
    assert.equal(approved.canRevise, true);
    const entry = (await repository.listOfferProducts()).find((p) => p.id === approved.productId);
    assert.ok(entry);
    const offer = await repository.createOffer(
      sellerId,
      { ...input(), productId: approved.productId },
      context(),
    );
    await repository.approveOffer(actorUserId, offer.id, randomUUID());
    const before = await repository.getProduct(entry.slug);
    assert.ok(before);
    const revisionInput = {
      ...originalInput,
      requestId: randomUUID(),
      revisionOfSubmissionId: original.id,
      title: { fr: 'Correction', ar: 'تصحيح' },
    };
    const conflict = (e: unknown) =>
      e instanceof CatalogWriteError && e.code === 'PRODUCT_STATE_CONFLICT';
    await assert.rejects(repository.submitProduct(otherSeller, revisionInput, context()), conflict);
    if (categories[1])
      await assert.rejects(
        repository.submitProduct(
          sellerId,
          { ...revisionInput, categoryId: categories[1].id },
          context(),
        ),
        conflict,
      );
    const [draft, retried] = await Promise.all([
      repository.submitProduct(sellerId, revisionInput, context()),
      repository.submitProduct(sellerId, revisionInput, context()),
    ]);
    assert.equal(draft.id, retried.id);
    assert.deepEqual(draft.previous, {
      title: before.title,
      description: before.description,
      specs: before.specs ?? [],
    });
    assert.equal(draft.productId, null);
    assert.equal(draft.canRevise, false);
    assert.equal(await repository.getProductSubmission(otherSeller, draft.id), null);
    assert.equal((await repository.getProductSubmission(sellerId, original.id))?.canRevise, false);
    assert.deepEqual(await repository.getProduct(entry.slug), before);
    await assert.rejects(
      repository.submitProduct(sellerId, { ...revisionInput, requestId: randomUUID() }, context()),
      conflict,
    );
    await assert.rejects(
      repository.submitProduct(
        sellerId,
        { ...revisionInput, requestId: randomUUID(), revisionOfSubmissionId: draft.id },
        context(),
      ),
      conflict,
    );
    await repository.reviewProduct(
      draft.id,
      { decision: 'REJECTED', expectedVersion: 1, reason: 'Correction à préciser' },
      context(),
    );
    assert.equal((await repository.getProductSubmission(sellerId, original.id))?.canRevise, true);
    assert.deepEqual(await repository.getProduct(entry.slug), before);
    const replacementInput = { ...revisionInput, requestId: randomUUID() };
    const replacement = await repository.submitProduct(sellerId, replacementInput, context());
    const outcomes = await Promise.all([
      repository.reviewProduct(
        replacement.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      ),
      repository.reviewProduct(
        replacement.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      ),
    ]);
    assert.deepEqual(outcomes[0], outcomes[1]);
    assert.equal(outcomes[0]?.productId, approved.productId);
    assert.equal(outcomes[0]?.canRevise, true);
    const after = await repository.getProduct(entry.slug);
    assert.deepEqual(after, { ...before, title: revisionInput.title });
    assert.deepEqual(
      (await repository.getProductSubmission(sellerId, original.id))?.title,
      originalInput.title,
    );
    assert.equal((await repository.getProductSubmission(sellerId, original.id))?.canRevise, false);
    assert.equal(
      (await repository.submitProduct(sellerId, replacementInput, context())).id,
      replacement.id,
    );
    await assert.rejects(
      repository.submitProduct(sellerId, { ...revisionInput, requestId: randomUUID() }, context()),
      conflict,
    );
    const counts = await pool.query<{ variants: number; events: number; audits: number }>(
      `SELECT (SELECT count(*)::int FROM catalog.product_variants WHERE product_id=$1) AS variants,
      (SELECT count(*)::int FROM platform.outbox_events WHERE aggregate_id=$2) AS events,
      (SELECT count(*)::int FROM platform.audit_events WHERE entity_id=$2) AS audits`,
      [approved.productId, replacement.id],
    );
    assert.deepEqual(counts.rows[0], { variants: 1, events: 2, audits: 2 });
    const next = await repository.submitProduct(
      sellerId,
      { ...revisionInput, requestId: randomUUID(), revisionOfSubmissionId: replacement.id },
      context(),
    );
    assert.deepEqual(next.previous?.title, revisionInput.title);
  });

  it('rechecks revision eligibility at approval and rolls back published text when outbox persistence fails', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const data = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Atomic original', ar: 'الأصل' },
      description: { fr: 'Original', ar: 'الأصل' },
    };
    const original = await repository.submitProduct(sellerId, data, context());
    const approved = await repository.reviewProduct(
      original.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
    const revision = await repository.submitProduct(
      sellerId,
      {
        ...data,
        requestId: randomUUID(),
        revisionOfSubmissionId: original.id,
        title: { fr: 'Atomic changed', ar: 'تعديل' },
      },
      context(),
    );
    await pool.query("UPDATE catalog.products SET status='INACTIVE' WHERE id=$1", [
      approved.productId,
    ]);
    await assert.rejects(
      repository.reviewProduct(
        revision.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      ),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'PRODUCT_STATE_CONFLICT',
    );
    await pool.query("UPDATE catalog.products SET status='ACTIVE' WHERE id=$1", [
      approved.productId,
    ]);
    await pool.query("UPDATE sellers.sellers SET status='SUSPENDED' WHERE id=$1", [sellerId]);
    await assert.rejects(
      repository.reviewProduct(
        revision.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      ),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'SELLER_NOT_APPROVED',
    );
    await pool.query("UPDATE sellers.sellers SET status='APPROVED' WHERE id=$1", [sellerId]);
    await pool.query(`CREATE FUNCTION catalog.fail_revision_event() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.event_type='product_submission.changed' THEN RAISE EXCEPTION 'synthetic revision failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_revision_event BEFORE INSERT ON platform.outbox_events FOR EACH ROW EXECUTE FUNCTION catalog.fail_revision_event()`);
    try {
      await assert.rejects(
        repository.reviewProduct(
          revision.id,
          { decision: 'APPROVED', expectedVersion: 1 },
          context(),
        ),
        /synthetic revision failure/,
      );
    } finally {
      await pool.query(
        'DROP TRIGGER fail_revision_event ON platform.outbox_events; DROP FUNCTION catalog.fail_revision_event()',
      );
    }
    assert.equal(
      (await repository.getProductSubmission(sellerId, revision.id))?.status,
      'PENDING_REVIEW',
    );
    assert.equal(
      (await pool.query('SELECT title_fr FROM catalog.products WHERE id=$1', [approved.productId]))
        .rows[0]?.['title_fr'],
      data.title.fr,
    );
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM platform.audit_events WHERE entity_id=$1',
          [revision.id],
        )
      ).rows[0]?.['count'],
      1,
    );
    await repository.reviewProduct(
      revision.id,
      { decision: 'APPROVED', expectedVersion: 1 },
      context(),
    );
  });

  it('requires approved sellers and currently approved standard categories', async () => {
    const category = (await repository.listProductCategories(await newSeller()))[0];
    assert.ok(category);
    const data = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Test', ar: 'تجربة' },
      description: { fr: 'Test', ar: 'تجربة' },
    };
    await assert.rejects(
      repository.submitProduct(await newSeller('PENDING_REVIEW'), data, context()),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'SELLER_NOT_APPROVED',
    );
    const sellerId = await newSeller();
    const draft = await repository.submitProduct(sellerId, data, context());
    await pool.query("UPDATE catalog.categories SET restriction_class='PROHIBITED' WHERE id=$1", [
      category.id,
    ]);
    try {
      assert.ok(
        !(await repository.listProductCategories(sellerId)).some((c) => c.id === category.id),
      );
      await assert.rejects(
        repository.submitProduct(sellerId, { ...data, requestId: randomUUID() }, context()),
      );
      await assert.rejects(
        repository.reviewProduct(draft.id, { decision: 'APPROVED', expectedVersion: 1 }, context()),
      );
      const rejected = await repository.reviewProduct(
        draft.id,
        { decision: 'REJECTED', reason: 'Catégorie interdite', expectedVersion: 1 },
        context(),
      );
      assert.equal(rejected.productId, null);
      assert.equal(rejected.reviewReason, 'Catégorie interdite');
    } finally {
      await pool.query("UPDATE catalog.categories SET restriction_class='STANDARD' WHERE id=$1", [
        category.id,
      ]);
    }
  });

  it('serializes competing review decisions and refuses stale or invalid rejection', async () => {
    const category = (await repository.listProductCategories(await newSeller()))[0];
    assert.ok(category);
    const draft = await repository.submitProduct(
      await newSeller(),
      {
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Test course', ar: 'تجربة' },
        description: { fr: 'Test', ar: 'تجربة' },
      },
      context(),
    );
    await assert.rejects(
      repository.reviewProduct(
        draft.id,
        { decision: 'REJECTED', reason: ' ', expectedVersion: 1 },
        context(),
      ),
    );
    const results = await Promise.allSettled([
      repository.reviewProduct(draft.id, { decision: 'APPROVED', expectedVersion: 1 }, context()),
      repository.reviewProduct(
        draft.id,
        { decision: 'REJECTED', reason: 'Informations inexactes', expectedVersion: 1 },
        context(),
      ),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    await assert.rejects(
      repository.reviewProduct(draft.id, { decision: 'APPROVED', expectedVersion: 99 }, context()),
    );
  });

  it('rolls back product, variant and review state if audit/outbox persistence fails', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const draft = await repository.submitProduct(
      sellerId,
      {
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Atomic test', ar: 'تجربة' },
        description: { fr: 'Test', ar: 'تجربة' },
      },
      context(),
    );
    const beforeCount = (await pool.query('SELECT count(*)::int AS count FROM catalog.products'))
      .rows[0]?.['count'];
    await pool.query(`CREATE FUNCTION catalog.fail_product_event() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.event_type='product_submission.changed' THEN RAISE EXCEPTION 'synthetic outbox failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_product_event BEFORE INSERT ON platform.outbox_events FOR EACH ROW EXECUTE FUNCTION catalog.fail_product_event()`);
    try {
      await assert.rejects(
        repository.reviewProduct(draft.id, { decision: 'APPROVED', expectedVersion: 1 }, context()),
        /synthetic outbox failure/,
      );
    } finally {
      await pool.query(
        'DROP TRIGGER fail_product_event ON platform.outbox_events; DROP FUNCTION catalog.fail_product_event()',
      );
    }
    assert.equal(
      (await pool.query('SELECT count(*)::int AS count FROM catalog.products')).rows[0]?.['count'],
      beforeCount,
    );
    assert.equal((await repository.listProductSubmissions(sellerId))[0]?.status, 'PENDING_REVIEW');
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM platform.audit_events WHERE entity_id=$1',
          [draft.id],
        )
      ).rows[0]?.['count'],
      1,
    );
  });

  it('reruns synthetic seeds without replacing stock and refuses conflicts with real rows', async () => {
    const offerId = SYNTHETIC_CATALOG_IDS.offers[0];
    await pool.query('UPDATE offers.offers SET available_quantity = 7 WHERE id = $1', [offerId]);
    await seedSyntheticCatalog(pool, 'test');
    assert.equal(
      (await pool.query('SELECT available_quantity FROM offers.offers WHERE id = $1', [offerId]))
        .rows[0]?.['available_quantity'],
      7,
    );
    await pool.query('UPDATE sellers.sellers SET is_synthetic = false WHERE id = $1', [
      SYNTHETIC_CATALOG_IDS.sellers[0],
    ]);
    try {
      await assert.rejects(seedSyntheticCatalog(pool, 'test'), /conflicts with existing/);
      assert.equal(
        (
          await pool.query('SELECT is_synthetic FROM sellers.sellers WHERE id = $1', [
            SYNTHETIC_CATALOG_IDS.sellers[0],
          ])
        ).rows[0]?.['is_synthetic'],
        false,
      );
    } finally {
      await pool.query('UPDATE sellers.sellers SET is_synthetic = true WHERE id = $1', [
        SYNTHETIC_CATALOG_IDS.sellers[0],
      ]);
    }
  });
  it('takes one language and « Aidez-moi », needs the team texts, and prices each option', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    // Owner, 2026-12-11: a French name only, the team writes the description; own stock per option.
    const submitted = await repository.submitProduct(
      sellerId,
      {
        requestId: randomUUID(),
        categoryId: category.id,
        title: { fr: 'Pull fille' },
        description: {},
        helpRequested: true,
        variants: { kind: 'color_size', labels: ['Marron · XS', 'Beige · XS'] },
        initialOffer: {
          priceMinor: 150000,
          availableQuantity: 5,
          handlingDays: 2,
          options: [{ label: 'Beige · XS', priceMinor: 170000, availableQuantity: 0 }],
        },
      },
      context(),
    );
    assert.equal(submitted.helpRequested, true);
    assert.equal(submitted.missingLanguage, 'ar');
    assert.equal(submitted.title.ar, 'Pull fille');
    await assert.rejects(
      repository.reviewProduct(
        submitted.id,
        { decision: 'APPROVED', expectedVersion: 1 },
        context(),
      ),
      (e: unknown) => e instanceof CatalogWriteError && e.code === 'PRODUCT_TEXTS_REQUIRED',
    );
    const approved = await repository.reviewProduct(
      submitted.id,
      {
        decision: 'APPROVED',
        expectedVersion: 1,
        texts: {
          titleAr: 'كنزة بنات',
          descriptionFr: 'Pull fille en maille douce, col rond, lavable en machine à 30 degrés.',
          descriptionAr: 'كنزة بنات من نسيج ناعم بياقة دائرية، تغسل في الآلة على 30 درجة.',
        },
      },
      context(),
    );
    assert.equal(approved.title.ar, 'كنزة بنات');
    const offers = await repository.listSellerOffers(sellerId);
    assert.deepEqual(
      offers.map((o) => [o.variantLabel, o.priceMinor, o.availableQuantity]).sort(),
      [
        ['Beige · XS', 170000, 0],
        ['Marron · XS', 150000, 5],
      ],
    );
  });
  it('keeps product selling details pending and creates each variant offer exactly once on approval', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const data = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Produit et offre', ar: 'منتج وعرض' },
      description: { fr: 'Description', ar: 'وصف' },
      variants: { kind: 'size' as const, labels: ['S', 'M'] },
      initialOffer: { priceMinor: 250000, availableQuantity: 3, handlingDays: 2 },
    };
    const draft = await repository.submitProduct(sellerId, data, context());
    assert.deepEqual(draft.initialOffer, data.initialOffer);
    assert.equal(
      (await pool.query('SELECT id FROM offers.offers WHERE seller_id=$1', [sellerId])).rowCount,
      0,
    );
    assert.equal((await repository.submitProduct(sellerId, data, context())).id, draft.id);
    await assert.rejects(
      repository.submitProduct(
        sellerId,
        { ...data, initialOffer: { ...data.initialOffer, priceMinor: 1 } },
        context(),
      ),
    );
    const approved = await repository.reviewProduct(
      draft.id,
      { decision: 'APPROVED', expectedVersion: draft.rowVersion },
      context(),
    );
    assert.ok(approved.productId);
    const offers = await pool.query<{
      price: string;
      quantity: number;
      status: string;
      label: string;
    }>(
      `SELECT o.price_minor::text AS price, o.available_quantity AS quantity, o.status, v.label
       FROM offers.offers o JOIN catalog.product_variants v ON v.id=o.variant_id
       WHERE o.product_id=$1 ORDER BY v.label`,
      [approved.productId],
    );
    assert.deepEqual(
      offers.rows.map((row) => row.label),
      ['M', 'S'],
    );
    assert.ok(
      offers.rows.every(
        (row) => row.price === '250000' && row.quantity === 3 && row.status === 'PENDING_REVIEW',
      ),
    );
    await repository.reviewProduct(
      draft.id,
      { decision: 'APPROVED', expectedVersion: draft.rowVersion },
      context(),
    );
    assert.equal(
      (await pool.query('SELECT id FROM offers.offers WHERE seller_id=$1', [sellerId])).rowCount,
      2,
    );
  });

  it('publishes a combined product and offer automatically and rolls back a plan-limited approval', async () => {
    const sellerId = await newSeller();
    const category = (await repository.listProductCategories(sellerId))[0];
    assert.ok(category);
    const data = {
      requestId: randomUUID(),
      categoryId: category.id,
      title: { fr: 'Vente en un clic', ar: 'بيع' },
      description: { fr: 'Description', ar: 'وصف' },
      initialOffer: { priceMinor: 190000, availableQuantity: 0, handlingDays: 2 },
    };
    await repository.setAutoApprove(actorUserId, sellerId, true, randomUUID());
    const draft = await repository.submitProduct(sellerId, data, context());
    await attachProposalPhoto(draft.id);
    const approved = await repository.autoApproveSubmission(sellerId, draft.id, context());
    assert.equal(approved.status, 'APPROVED');
    assert.equal(
      (
        await pool.query('SELECT status FROM offers.offers WHERE product_id=$1', [
          approved.productId,
        ])
      ).rows[0]?.['status'],
      'APPROVED',
    );

    const settings = await pool.query<{ limit: number }>(
      'SELECT free_offer_limit AS limit FROM billing.settings',
    );
    const blockedSeller = await newSeller();
    const limited = await repository.submitProduct(
      blockedSeller,
      {
        ...data,
        requestId: randomUUID(),
        variants: { kind: 'size', labels: ['S', 'M'] },
      },
      context(),
    );
    try {
      await pool.query('UPDATE billing.settings SET free_offer_limit=1');
      await assert.rejects(
        repository.reviewProduct(
          limited.id,
          { decision: 'APPROVED', expectedVersion: limited.rowVersion },
          context(),
        ),
      );
      const kept = await repository.getProductSubmission(blockedSeller, limited.id);
      assert.equal(kept?.status, 'PENDING_REVIEW');
      assert.equal(kept?.productId, null);
      assert.equal(
        (await pool.query('SELECT id FROM offers.offers WHERE seller_id=$1', [blockedSeller]))
          .rowCount,
        0,
      );
    } finally {
      await pool.query('UPDATE billing.settings SET free_offer_limit=$1', [
        settings.rows[0]?.limit,
      ]);
      await repository.setAutoApprove(actorUserId, sellerId, false, randomUUID());
    }
  });

  it('approves offers and proposals at once while automatic approval applies, for all or one seller', async () => {
    const auditBefore = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM platform.audit_events WHERE action = 'catalog.auto_approval_changed'`,
    );
    const category = (await repository.listProductCategories(await newSeller()))[0];
    assert.ok(category);
    const proposal = async (sellerId: string) =>
      repository.submitProduct(
        sellerId,
        {
          requestId: randomUUID(),
          categoryId: category.id,
          title: { fr: 'Produit auto', ar: 'منتج تلقائي' },
          description: { fr: 'Description', ar: 'وصف' },
        },
        context(),
      );
    try {
      // Off (default): staff decide.
      const off = await newSeller();
      assert.equal(
        (await repository.createOffer(off, input(), context())).status,
        'PENDING_REVIEW',
      );
      const waiting = await proposal(off);
      assert.equal(
        (await repository.autoApproveSubmission(off, waiting.id, context())).status,
        'PENDING_REVIEW',
      );
      assert.deepEqual(await repository.getModerationSettings(), {
        autoApprove: false,
        sellerIds: [],
      });

      // One seller switched on: only that seller skips the check.
      const trusted = await newSeller();
      await repository.setAutoApprove(actorUserId, trusted, true, randomUUID());
      assert.deepEqual((await repository.getModerationSettings()).sellerIds, [trusted]);
      const live = await repository.createOffer(trusted, input(), context());
      assert.equal(live.status, 'APPROVED');
      const sellerUser = context();
      const submitted = await proposal(trusted);
      await attachProposalPhoto(submitted.id);
      const approved = await repository.autoApproveSubmission(trusted, submitted.id, sellerUser);
      assert.equal(approved.status, 'APPROVED');
      assert.ok(approved.productId);
      const other = await newSeller();
      assert.equal(
        (await repository.createOffer(other, input(), context())).status,
        'PENDING_REVIEW',
      );

      // Everyone: a refused offer, once corrected, goes live without staff.
      const refused = await repository.rejectOffer(
        actorUserId,
        (await repository.createOffer(await newSeller(), input(), context())).id,
        'Photo floue, merci de corriger',
        randomUUID(),
      );
      await repository.setAutoApprove(actorUserId, null, true, randomUUID());
      assert.equal((await repository.getModerationSettings()).autoApprove, true);
      const corrected = await repository.updateOffer(
        refused.sellerId,
        refused.id,
        {
          priceMinor: refused.priceMinor,
          availableQuantity: refused.availableQuantity,
          handlingDays: refused.handlingDays,
          expectedVersion: refused.rowVersion,
        },
        context(),
      );
      assert.equal(corrected.status, 'APPROVED');
      const audit = await pool.query<{ n: string }>(
        `SELECT count(*) AS n FROM platform.audit_events WHERE action = 'catalog.auto_approval_changed'`,
      );
      assert.equal(Number(audit.rows[0]?.n) - Number(auditBefore.rows[0]?.n), 2);
    } finally {
      await repository.setAutoApprove(actorUserId, null, false, randomUUID());
    }
  });
});

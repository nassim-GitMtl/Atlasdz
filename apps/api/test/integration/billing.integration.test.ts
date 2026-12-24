import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { before, after, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS } from '@atlas/catalog';
import { BillingError, BillingService, CAPACITY } from '../../src/billing/billing.js';
import { PromotionsController } from '../../src/billing/billing.controller.js';

describe('billing placements with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_billing_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let service: BillingService;
  let offer: { id: string; seller_id: string; slug: string; category: string };
  const actor = SYNTHETIC_CATALOG_IDS.adminUserId;
  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 6 });
    await seedSyntheticCatalog(pool, 'test');
    service = new BillingService(pool);
    const result = await pool.query(`SELECT o.id, o.seller_id, p.slug, c.slug AS category
      FROM offers.offers o JOIN catalog.products p ON p.id=o.product_id
      JOIN catalog.categories c ON c.id=p.category_id
      WHERE o.status='APPROVED' AND o.available_quantity>0
      AND p.status='ACTIVE' AND p.moderation_status='APPROVED' LIMIT 1`);
    offer = result.rows[0];
    assert.ok(offer);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });
  it('publishes current plan prices without private payment instructions', async () => {
    const settings = await service.settings();
    const plans = await new PromotionsController(service).sellerPlans();
    assert.deepEqual(plans, {
      commissionBps: settings.commissionBps,
      proCommissionBps: settings.proCommissionBps,
      proPriceMinor: settings.proPriceMinor,
      freeOfferLimit: settings.freeOfferLimit,
    });
    assert.equal('paymentDetails' in plans, false);
  });
  it('starts product and cart ads, excludes the viewed product and pauses sold-out ads', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(
      new Date(),
    );
    for (const kind of ['PRODUCT', 'CART'] as const) {
      const promotion = await service.requestPromotion(
        offer.seller_id,
        { kind, offerId: offer.id, days: 7, startsOn: today },
        actor,
        randomUUID(),
      );
      // Staff approve every promotion (billing restructure, 2026-12-10).
      assert.equal(promotion?.status, 'REQUESTED');
      // Today is a chosen day too: staff see it.
      assert.equal(promotion.startsOn, today);
      await service.decidePromotion(
        promotion?.promotionId as string,
        true,
        undefined,
        actor,
        randomUUID(),
      );
      const filter = kind === 'PRODUCT' ? { categorySlug: offer.category } : {};
      assert.equal((await service.sponsored(kind, filter, 4)).items.length, 1);
      if (kind === 'PRODUCT') {
        assert.equal(
          (await service.sponsored(kind, { ...filter, exceptProductSlug: offer.slug }, 4)).items
            .length,
          0,
        );
        assert.equal(
          (await service.sponsored(kind, { categorySlug: 'not-the-category' }, 4)).items.length,
          0,
        );
      }
      await pool.query('UPDATE billing.promotions SET paused_at=now() WHERE id=$1', [
        promotion?.promotionId,
      ]);
      assert.equal((await service.sponsored(kind, filter, 4)).items.length, 0);
    }
  });
  it('always requires staff review for banner headlines, including renewals', async () => {
    const banner = await service.requestPromotion(
      offer.seller_id,
      { kind: 'BANNER', offerId: offer.id, days: 7, headline: 'Découvrez notre sélection' },
      actor,
      randomUUID(),
    );
    assert.equal(banner?.status, 'REQUESTED');
    assert.equal(banner.headline, 'Découvrez notre sélection');
    assert.equal(
      (await service.sponsored('BANNER', { categorySlug: offer.category }, 1)).items.length,
      0,
    );
    await service.cancelPromotion(offer.seller_id, banner.promotionId, actor, randomUUID());
    const renewed = await service.renewPromotion(
      offer.seller_id,
      banner.promotionId,
      actor,
      randomUUID(),
    );
    assert.equal(renewed?.status, 'REQUESTED');
    assert.equal(renewed.headline, banner.headline);
  });
  it('enforces capacity on the server and reports reserved slots', async () => {
    await pool.query(
      `INSERT INTO billing.promotions(seller_id,kind,offer_id,days,price_minor)
      SELECT $1,'HOME',$2,7,100 FROM generate_series(1,$3)`,
      [offer.seller_id, offer.id, CAPACITY.HOME],
    );
    // Use SHOP to check its independent global reservation limit without duplicate-offer conflicts.
    await pool.query(
      `INSERT INTO billing.promotions(seller_id,kind,days,price_minor)
      SELECT $1,'SHOP',7,100 FROM generate_series(1,$2)`,
      [offer.seller_id, CAPACITY.SHOP],
    );
    const another = await pool.query(
      "SELECT id FROM sellers.sellers WHERE id <> $1 AND status='APPROVED' LIMIT 1",
      [offer.seller_id],
    );
    await assert.rejects(
      service.requestPromotion(another.rows[0].id, { kind: 'SHOP', days: 7 }, actor, randomUUID()),
      (error) => error instanceof BillingError && error.code === 'FULL',
    );
    const overview = await service.sellerOverview(offer.seller_id);
    assert.equal(overview.taken.find((item) => item.kind === 'SHOP')?.count, CAPACITY.SHOP);
  });
  it('closes an empty month once, including concurrent workers', async () => {
    await pool.query(
      `UPDATE billing.settings SET billing_starts_on=(now() AT TIME ZONE 'Africa/Algiers')::date - interval '2 months'`,
    );
    await Promise.all([service.tick(), service.tick()]);
    const markers = await pool.query('SELECT count(*)::int AS n FROM billing.closed_months');
    assert.equal(markers.rows[0].n, 1);
    await service.tick();
    assert.equal(
      (await pool.query('SELECT count(*)::int AS n FROM billing.closed_months')).rows[0].n,
      1,
    );
  });
  it('only confirmed topups create credit, with no duplicate credit or cross-seller access', async () => {
    const input = { amountMinor: 10000, method: 'CCP' as const, reference: 'TEST-CREDIT-001' };
    await service.requestTopup(offer.seller_id, input, actor, randomUUID());
    const [topup] = await service.topups(offer.seller_id);
    assert.ok(topup);
    assert.equal((await service.sellerOverview(offer.seller_id)).adCreditMinor, 0);
    await assert.rejects(service.requestTopup(offer.seller_id, input, actor, randomUUID()));
    await service.decideTopup(topup.id, true, actor, randomUUID());
    await assert.rejects(service.decideTopup(topup.id, true, actor, randomUUID()));
    assert.equal((await service.sellerOverview(offer.seller_id)).adCreditMinor, 10000);
    assert.equal(
      (await pool.query('SELECT count(*)::int AS n FROM billing.ad_credit_ledger')).rows[0].n,
      1,
    );
    assert.equal((await service.topups(randomUUID())).length, 0);
    await service.requestTopup(
      offer.seller_id,
      { ...input, reference: 'TEST-REJECT' },
      actor,
      randomUUID(),
    );
    const rejected = (await service.topups(offer.seller_id)).find(
      (item) => item.reference === 'TEST-REJECT',
    );
    await service.decideTopup(rejected.id, false, actor, randomUUID());
    assert.equal((await service.sellerOverview(offer.seller_id)).adCreditMinor, 10000);
  });
  it('spends ad credit once on ads only when a bill closes; leaves subscription payable', async () => {
    await pool.query('DELETE FROM billing.closed_months');
    // A fresh service: the old one remembers the month as closed (an hour).
    service = new BillingService(pool);
    await pool.query("UPDATE sellers.sellers SET is_synthetic=false, plan='PRO' WHERE id=$1", [
      offer.seller_id,
    ]);
    await pool.query(
      `INSERT INTO billing.promotions(seller_id,kind,offer_id,days,price_minor,status,starts_at,ends_at,decided_at)
      VALUES($1,'SEARCH',$2,7,6000,'ENDED', date_trunc('month',now())-interval '15 days', date_trunc('month',now())-interval '8 days', date_trunc('month',now())-interval '15 days')`,
      [offer.seller_id, offer.id],
    );
    await Promise.all([service.tick(), service.tick()]);
    const bill = (await service.sellerOverview(offer.seller_id)).statements[0];
    assert.ok(bill);
    assert.equal(bill.adCreditMinor, 6000);
    assert.equal(bill.totalMinor, bill.planMinor + bill.commissionMinor);
    assert.equal((await service.sellerOverview(offer.seller_id)).adCreditMinor, 4000);
    await service.tick();
    assert.equal((await service.sellerOverview(offer.seller_id)).adCreditMinor, 4000);
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM billing.ad_credit_ledger WHERE amount_minor<0',
        )
      ).rows[0].n,
      1,
    );
  });
  it('Pro gets one free promotion per month; its optional banner disappears on downgrade', async () => {
    const promo = await service.requestPromotion(
      offer.seller_id,
      { kind: 'SEARCH', offerId: offer.id, days: 7 },
      actor,
      randomUUID(),
    );
    assert.equal(promo?.priceMinor, 0);
    assert.equal((await service.sellerOverview(offer.seller_id)).freePromotionAvailable, false);
    const next = await service.requestPromotion(
      offer.seller_id,
      { kind: 'CATEGORY', offerId: offer.id, days: 7 },
      actor,
      randomUUID(),
    );
    assert.ok(next && next.priceMinor > 0);
    await service.setProBanner(offer.seller_id, 'Notre sélection du mois', actor, randomUUID());
    const { PostgresCatalogRepository } = await import('@atlas/catalog');
    const catalog = new PostgresCatalogRepository(pool);
    const seller = (
      await pool.query('SELECT slug FROM sellers.sellers WHERE id=$1', [offer.seller_id])
    ).rows[0];
    assert.equal((await catalog.getSeller(seller.slug))?.proBanner, 'Notre sélection du mois');
    await service.setPlan(offer.seller_id, 'FREE', { type: 'staff', id: actor }, randomUUID());
    assert.equal((await catalog.getSeller(seller.slug))?.proBanner, null);
    await assert.rejects(service.setProBanner(offer.seller_id, 'Not allowed', actor, randomUUID()));
  });
  it('emails a bill: reminder 3 days before, overdue on the pause, paid with reopening', async () => {
    const events = async (type: string, id: string) =>
      (
        await pool.query(
          'SELECT 1 FROM platform.outbox_events WHERE event_type = $1 AND aggregate_id = $2',
          [type, id],
        )
      ).rowCount;
    const bill = await pool.query<{ id: string }>(
      `INSERT INTO billing.statements (seller_id, month, reference, delivered_orders, sales_minor,
         commission_minor, promotions_minor, plan_minor, total_minor, status, due_at)
       VALUES ($1, date_trunc('month', now() - interval '3 months')::date,
         'ATL-' || to_char(now() - interval '3 months', 'YYYY-MM') || '-BILL01', 0, 0,
         0, 120000, 0, 120000, 'DUE', now() + interval '2 days') RETURNING id`,
      [offer.seller_id],
    );
    const id = bill.rows[0]?.id ?? '';
    assert.match((await service.billAlert(offer.seller_id)).alert?.reference ?? '', /-BILL01$/);
    await service.tick();
    await service.tick();
    assert.equal(await events('statement.reminder', id), 1, 'one reminder, 3 days before');
    await pool.query(
      "UPDATE billing.statements SET due_at = now() - interval '1 minute' WHERE id = $1",
      [id],
    );
    await service.tick();
    await service.tick();
    assert.equal(await events('statement.overdue', id), 1, 'one overdue notice');
    const paused = await pool.query('SELECT billing_paused FROM sellers.sellers WHERE id = $1', [
      offer.seller_id,
    ]);
    assert.equal(paused.rows[0]?.billing_paused, true);
    assert.equal((await service.billAlert(offer.seller_id)).alert?.overdue, true);
    await service.markPaid(id, 'CCP', actor, randomUUID());
    const paid = await pool.query<{ payload: { reopened: boolean } }>(
      "SELECT payload FROM platform.outbox_events WHERE event_type = 'statement.paid' AND aggregate_id = $1",
      [id],
    );
    assert.equal(paid.rows[0]?.payload.reopened, true, 'the shop is visible again');
    // The banner moves on: this bill is paid (another test's bill may still be due).
    assert.notEqual((await service.billAlert(offer.seller_id)).alert?.statementId, id);
  });

  it('staff adjust ad credit with a reason; never below zero; history and total held', async () => {
    const before = await service.sellerCredit(offer.seller_id);
    await service.adjustCredit(
      offer.seller_id,
      { direction: 'ADD', amountMinor: 100_000, reason: 'GOODWILL', note: 'Panne du 2 déc.' },
      actor,
      randomUUID(),
    );
    const after = await service.sellerCredit(offer.seller_id);
    assert.equal(after.balanceMinor, before.balanceMinor + 100_000);
    assert.deepEqual(
      [after.history[0]?.kind, after.history[0]?.reason, after.history[0]?.note],
      ['ADJUSTMENT', 'GOODWILL', 'Panne du 2 déc.'],
    );
    assert.equal(after.history[0]?.afterMinor, after.balanceMinor);
    await assert.rejects(
      service.adjustCredit(
        offer.seller_id,
        {
          direction: 'REMOVE',
          amountMinor: after.balanceMinor + 100,
          reason: 'CORRECTION',
          note: 'Trop',
        },
        actor,
        randomUUID(),
      ),
      (error: unknown) => error instanceof BillingError && error.code === 'INVALID',
    );
    assert.equal((await service.sellerCredit(offer.seller_id)).balanceMinor, after.balanceMinor);
    const seen = (await service.sellerOverview(offer.seller_id)).creditHistory[0];
    assert.equal(seen?.note, 'Panne du 2 déc.', 'the seller sees the explanation');
    assert.ok((await service.adminOverview()).totals.creditHeldMinor >= after.balanceMinor);
  });
  it('staff limits decide what the API accepts; report and banner calendar', async () => {
    // Two products of one category (a banner each), so the limit is what decides.
    const pair = (
      await pool.query<{ category: string; a: string; b: string; sa: string; sb: string }>(
        `WITH o AS (
           SELECT p.category_id, o.id, o.seller_id
           FROM offers.offers o JOIN catalog.products p ON p.id = o.product_id
           JOIN sellers.sellers s ON s.id = o.seller_id
           WHERE o.status = 'APPROVED' AND o.available_quantity > 0 AND p.status = 'ACTIVE'
             AND p.moderation_status = 'APPROVED' AND s.status = 'APPROVED'
         )
         SELECT x.category_id AS category, x.id AS a, y.id AS b, x.seller_id AS sa, y.seller_id AS sb
         FROM o x JOIN o y ON y.category_id = x.category_id AND y.id > x.id LIMIT 1`,
      )
    ).rows[0];
    assert.ok(pair, 'a category with two products');
    await pool.query(
      `UPDATE billing.promotions p SET status = 'CANCELLED', paused_at = NULL FROM offers.offers o, catalog.products pr
       WHERE p.offer_id = o.id AND pr.id = o.product_id AND pr.category_id = $1 AND p.kind = 'BANNER'
         AND p.status IN ('REQUESTED', 'SCHEDULED', 'ACTIVE')`,
      [pair.category],
    );
    const ask = (sellerId: string, offerId: string) =>
      service.requestPromotion(
        sellerId,
        { kind: 'BANNER', offerId, days: 7, headline: 'Bannière de test' },
        actor,
        randomUUID(),
      );
    const first = await ask(pair.sa, pair.a);
    await assert.rejects(
      ask(pair.sb, pair.b),
      (e: unknown) => e instanceof BillingError && e.code === 'FULL',
    );
    await service.setPlaceLimits({ BANNER: 2 }, actor, randomUUID());
    assert.equal((await service.placeLimits()).BANNER, 2);
    assert.equal((await service.sellerOverview(pair.sb)).capacity.BANNER, 2);
    const second = await ask(pair.sb, pair.b);
    assert.equal(second?.status, 'REQUESTED');
    await service.decidePromotion(first?.promotionId ?? '', true, undefined, actor, randomUUID());
    const places = await service.places();
    assert.equal(places.weeks.length, 6);
    const row = places.banners.find((r) => r.categoryId === pair.category);
    assert.equal(row?.cells[0]?.status, 'ACTIVE', 'the running banner first, this week');
    assert.equal(row?.cells[0]?.sellerId, pair.sa);
    const report = await service.report(6);
    assert.equal(report.months.length, 6);
    assert.equal(report.months.at(-1)?.estimate, true);
    const banner = report.places.find((p) => p.kind === 'BANNER');
    assert.ok(banner && banner.perCategory && banner.limit === 2 && banner.taken >= 2);
    assert.equal(report.places.find((p) => p.kind === 'SEARCH')?.capacity, null);
    // Back to one banner per category; nothing running is stopped by the lower limit.
    await service.setPlaceLimits({ BANNER: 1 }, actor, randomUUID());
    await service.cancelPromotion(pair.sb, second?.promotionId ?? '', actor, randomUUID());
    await service.stopPromotion(first?.promotionId ?? '', 'Fin du test', actor, randomUUID());
  });
});

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS } from '@atlas/catalog';
import { BillingError, BillingService } from '../../src/billing/billing.js';
import { chargeLines } from '../../src/billing/charges.js';
import { staffInbox } from '../../src/admin/staff-inbox.js';

/** Billing restructure (2026-12-10): approvals, per-day billing, a shop's own terms. */
describe('billing by days with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_billdays_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let service: BillingService;
  let offer: { id: string; seller_id: string };
  const staff = SYNTHETIC_CATALOG_IDS.adminUserId;
  const cid = () => randomUUID();
  const rejects = (work: Promise<unknown>, code: BillingError['code']) =>
    assert.rejects(work, (error) => error instanceof BillingError && error.code === code);
  /** A fixed past month (Algiers) for the day counts: November 2026, 30 days. */
  const from = '2026-10-31T23:00:00.000Z';
  const to = '2026-11-30T23:00:00.000Z';

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 6 });
    await seedSyntheticCatalog(pool, 'test');
    service = new BillingService(pool);
    offer = (
      await pool.query(`SELECT o.id, o.seller_id FROM offers.offers o
        JOIN catalog.products p ON p.id = o.product_id
        WHERE o.status = 'APPROVED' AND o.available_quantity > 0
          AND p.status = 'ACTIVE' AND p.moderation_status = 'APPROVED' LIMIT 1`)
    ).rows[0];
    assert.ok(offer);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });

  it('starts Pro only when staff approve, and ends it the same way', async () => {
    const shop = offer.seller_id;
    const plan = async () =>
      (await pool.query('SELECT plan FROM sellers.sellers WHERE id = $1', [shop])).rows[0].plan;
    await service.requestPlan(shop, 'PRO', staff, cid());
    await rejects(service.requestPlan(shop, 'PRO', staff, cid()), 'CONFLICT');
    assert.equal(await plan(), 'FREE');
    const [waiting] = await service.waitingSubscriptions();
    assert.equal(waiting?.status, 'REQUESTED');
    // The team's « À traiter » feed shows it to those who see billing.
    const feed = await staffInbox(pool, new Set(['admin.billing.view']));
    assert.ok(feed.items.some((item) => item.type === 'PLAN' && item.reason === 'TO_PRO'));
    assert.equal(
      (await staffInbox(pool, new Set(['admin.sellers.view']))).items.some(
        (item) => item.type === 'PLAN',
      ),
      false,
    );
    await service.decideSubscription(waiting?.id as string, true, undefined, staff, cid());
    assert.equal(await plan(), 'PRO');
    assert.equal((await service.sellerOverview(shop)).subscription?.status, 'ACTIVE');
    // Back to Free: a request too; refusing keeps Pro, approving ends it.
    await service.requestPlan(shop, 'FREE', staff, cid());
    const [ending] = await service.waitingSubscriptions();
    assert.ok(ending?.endRequestedAt);
    await service.decideSubscription(ending?.id as string, false, 'Encore 1 mois', staff, cid());
    assert.equal(await plan(), 'PRO');
    await service.requestPlan(shop, 'FREE', staff, cid());
    await service.decideSubscription(ending?.id as string, true, undefined, staff, cid());
    assert.equal(await plan(), 'FREE');
    assert.equal((await service.sellerOverview(shop)).subscription?.status, 'ENDED');
  });

  it('bills Pro by the days active in the month', async () => {
    const shop = offer.seller_id;
    // Pro from 12 November (Algiers) to 20 November: 8 days of 30 at 3 000 DA a month.
    const row = await pool.query<{ id: string }>(
      `INSERT INTO billing.subscriptions (seller_id, status, monthly_price_minor, starts_at,
         ends_at, decided_at)
       VALUES ($1, 'ENDED', 300000, '2026-11-12T09:00:00+01', '2026-11-20T15:00:00+01', now())
       RETURNING id`,
      [shop],
    );
    const lines = (await chargeLines(pool, from, to, shop)).filter(
      (line) => line.refId === row.rows[0]?.id,
    );
    assert.deepEqual(
      lines.map((line) => [line.startsOn, line.endsOn, line.days, line.amountMinor]),
      [['2026-11-12', '2026-11-20', 8, 80000]],
    );
  });

  it('splits a promotion across months by its days, never billing more than its price', async () => {
    const shop = offer.seller_id;
    // 7 days from 28 November: 3 days in November, 4 in December; approved after the switch.
    const promo = await pool.query<{ id: string }>(
      `INSERT INTO billing.promotions (seller_id, kind, offer_id, days, price_minor, status,
         starts_at, ends_at, decided_at)
       VALUES ($1, 'SEARCH', $2, 7, 70000, 'ACTIVE', '2026-11-28T10:00:00+01',
         '2026-12-05T10:00:00+01', (SELECT days_billing_from FROM billing.settings) + interval '1 s')
       RETURNING id`,
      [shop, offer.id],
    );
    const id = promo.rows[0]?.id;
    const november = (await chargeLines(pool, from, to, shop)).find((l) => l.refId === id);
    const december = (await chargeLines(pool, to, '2026-12-31T23:00:00.000Z', shop)).find(
      (l) => l.refId === id,
    );
    assert.deepEqual([november?.days, november?.amountMinor], [3, 30000]);
    assert.deepEqual([december?.days, december?.amountMinor], [4, 40000]);
    // Approved before the switch: the whole price in the month approved, once.
    const old = await pool.query<{ id: string }>(
      `INSERT INTO billing.promotions (seller_id, kind, days, price_minor, status, starts_at,
         ends_at, decided_at)
       VALUES ($1, 'SHOP', 7, 210000, 'ENDED', '2026-11-28T10:00:00+01',
         '2026-12-05T10:00:00+01', '2026-11-28T10:00:00+01') RETURNING id`,
      [shop],
    );
    await pool.query(`UPDATE billing.settings SET days_billing_from = '2026-12-01T00:00:00+01'`);
    const oldNov = (await chargeLines(pool, from, to, shop)).find(
      (l) => l.refId === old.rows[0]?.id,
    );
    const oldDec = (await chargeLines(pool, to, '2026-12-31T23:00:00.000Z', shop)).find(
      (l) => l.refId === old.rows[0]?.id,
    );
    assert.equal(oldNov?.amountMinor, 210000);
    assert.equal(oldDec, undefined);
  });

  it('prices promotions with the shop’s own terms and closed places', async () => {
    const shop = offer.seller_id;
    await pool.query(
      `UPDATE billing.promotions SET status = 'ENDED', ends_at = coalesce(ends_at, now()),
      starts_at = coalesce(starts_at, now()) WHERE seller_id = $1 AND status <> 'ENDED'`,
      [shop],
    );
    await service.setSellerTerms(
      shop,
      {
        discountBps: 1000,
        places: [
          { kind: 'SEARCH', allowed: true, priceMinor: 10000 },
          { kind: 'HOME', allowed: false, priceMinor: null },
        ],
      },
      staff,
      cid(),
    );
    const terms = await service.sellerTerms(shop);
    const search = terms.places.find((place) => place.kind === 'SEARCH');
    assert.deepEqual([search?.priceMinor, search?.effectiveMinor], [10000, 9000]);
    assert.equal(terms.places.find((place) => place.kind === 'HOME')?.allowed, false);
    await rejects(
      service.requestPromotion(shop, { kind: 'HOME', offerId: offer.id, days: 3 }, staff, cid()),
      'NOT_ALLOWED',
    );
    const requested = await service.requestPromotion(
      shop,
      { kind: 'SEARCH', offerId: offer.id, days: 7 },
      staff,
      cid(),
    );
    assert.equal(requested?.status, 'REQUESTED');
    assert.equal(requested?.priceMinor, 63000);
  });

  it('offers free days that run at once at no cost', async () => {
    const shop = offer.seller_id;
    const { id } = await service.giftPromotion(
      shop,
      { kind: 'CATEGORY', offerId: offer.id, days: 5 },
      staff,
      cid(),
    );
    const row = (
      await pool.query('SELECT status, price_minor FROM billing.promotions WHERE id = $1', [id])
    ).rows[0];
    assert.deepEqual([row.status, Number(row.price_minor)], ['ACTIVE', 0]);
    await rejects(
      service.giftPromotion(shop, { kind: 'CATEGORY', offerId: offer.id, days: 5 }, staff, cid()),
      'CONFLICT',
    );
  });
});

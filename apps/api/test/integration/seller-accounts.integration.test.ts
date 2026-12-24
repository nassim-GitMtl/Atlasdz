import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS as ids } from '@atlas/catalog';
import {
  PostgresCartRepository,
  PostgresDeliveryRepository,
  PostgresOrderRepository,
  seedReferenceDeliveryDestinations,
} from '@atlas/commerce';
import type { ProcessSellerOrderInput, SellerOrder } from '@atlas/contracts';
import { lastSix, SellerAccounts } from '../../src/accounts/accounts.js';
import { ParcelReturns } from '../../src/commerce/parcel-returns.js';

describe('seller accounts (owner, 2026-12-24)', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_accounts_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const url = new URL(source);
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let returns: ParcelReturns;
  let destination: string;
  const sellerId = ids.sellers[0] as string;
  const offerId = ids.offers[0] as string;

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(url.toString());
    await seedSyntheticData(url.toString(), 'test');
    pool = new Pool({ connectionString: url.toString(), max: 4 });
    await seedSyntheticCatalog(pool, 'test');
    await seedReferenceDeliveryDestinations(pool, 'live');
    // Exercise real-order rules in a disposable DB, with a fake courier transport only.
    await pool.query('UPDATE sellers.sellers SET is_synthetic=false WHERE id=$1', [sellerId]);
    await pool.query('UPDATE catalog.products SET is_synthetic=false WHERE id=$1', [
      ids.products[0],
    ]);
    await pool.query('UPDATE catalog.categories SET is_synthetic=false WHERE id=$1', [
      ids.categories[0],
    ]);
    await pool.query(
      'UPDATE offers.offers SET price_minor=100000, available_quantity=20 WHERE id=$1',
      [offerId],
    );
    const target = (
      await pool.query<{ id: string; code: string }>(
        `SELECT c.id,w.code FROM locations.communes c JOIN locations.wilayas w ON w.id=c.wilaya_id
       WHERE c.is_active AND w.is_active ORDER BY w.code,c.code LIMIT 1`,
      )
    ).rows[0];
    assert.ok(target);
    destination = target.id;
    returns = new ParcelReturns(pool);
    await new PostgresDeliveryRepository(pool, 'live').setSellerRate(
      sellerId,
      ids.adminUserId,
      destination,
      { expectedVersion: 0, enabled: true, shippingFeeMinor: 50000, codCollector: 'SELLER' },
      randomUUID(),
    );
  });

  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin.end();
  });

  const stock = async () =>
    (
      await pool.query<{ n: number }>(
        'SELECT available_quantity AS n FROM offers.offers WHERE id=$1',
        [offerId],
      )
    ).rows[0]?.n;
  const customer = async () => {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO identity.users(id,status,preferred_locale) VALUES($1,'ACTIVE','fr')",
      [id],
    );
    return id;
  };
  const orders = () =>
    new PostgresOrderRepository(pool, {
      environment: 'live',
      quoteLifetimeSeconds: 900,
      acceptanceWindowSeconds: 172800,
    });
  const step = (order: SellerOrder, command: ProcessSellerOrderInput) =>
    orders().processSellerOrder({
      sellerOrderId: order.id,
      sellerId,
      actorId: ids.adminUserId,
      correlationId: randomUUID(),
      command,
    });
  const refused = (code: string) => (error: unknown) =>
    error instanceof Error && 'code' in error && error.code === code;
  /** An order of 3 pieces, shipped, then not delivered. */
  async function failed(
    customerId: string,
    failureReason?: 'REFUSED' | 'UNREACHABLE' | 'CARRIER',
    phone = '+213555000000',
  ): Promise<SellerOrder> {
    const cart = await new PostgresCartRepository(pool).setItem(customerId, offerId, {
      quantity: 3,
      expectedVersion: 0,
    });
    const quote = await orders().createQuote(customerId, cart.version, destination, {
      recipientName: 'TEST Retour',
      phone,
    });
    let order = (await orders().place(customerId, quote.id, quote.id)).sellerOrders[0];
    assert.ok(order);
    order = await step(order, { action: 'ACCEPT', expectedVersion: order.version });
    order = await step(order, { action: 'PREPARE', expectedVersion: order.version });
    order = await step(order, {
      action: 'SHIP',
      expectedVersion: order.version,
      shipment: { method: 'SELLER_ARRANGED', carrier: 'Yalidine', trackingReference: 'YAL-1' },
    });
    return step(order, {
      action: 'REPORT_DELIVERY_FAILED',
      expectedVersion: order.version,
      ...(failureReason ? { failureReason } : {}),
    });
  }
  const close = (
    order: SellerOrder,
    received: { items: { offerId: string; restocked: number }[]; feeMinor?: number } | null,
    shop = sellerId,
  ) =>
    returns.close({
      sellerId: shop,
      userId: ids.adminUserId,
      sellerOrderId: order.id,
      correlationId: randomUUID(),
      received: received && { feeMinor: 0, ...received },
      lost: received ? null : { note: 'Introuvable au dépôt' },
    });
  /** The same order, delivered and paid. */
  async function delivered(): Promise<SellerOrder> {
    const customerId = await customer();
    const cart = await new PostgresCartRepository(pool).setItem(customerId, offerId, {
      quantity: 2,
      expectedVersion: 0,
    });
    const quote = await orders().createQuote(customerId, cart.version, destination, {
      recipientName: 'TEST Bilan',
      phone: '+213555000009',
    });
    let order = (await orders().place(customerId, quote.id, quote.id)).sellerOrders[0];
    assert.ok(order);
    for (const action of [
      'ACCEPT',
      'PREPARE',
      'SHIP',
      'REPORT_DELIVERY',
      'CONFIRM_DELIVERY',
    ] as const)
      order = await step(order, {
        action,
        expectedVersion: order.version,
        ...(action === 'SHIP'
          ? {
              shipment: {
                method: 'SELLER_ARRANGED',
                carrier: 'Yalidine',
                trackingReference: 'YAL-2',
              },
            }
          : {}),
        ...(action === 'CONFIRM_DELIVERY' ? { verified: true } : {}),
      } as ProcessSellerOrderInput);
    return order;
  }

  it('counts six months back, over a new year', () => {
    assert.deepEqual(lastSix('2027-02'), [
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });

  it('shows what is really earned: sales less purchases, returns, losses and expenses', async () => {
    const accounts = new SellerAccounts(pool);
    const today = (
      await pool.query<{ d: string }>(
        "SELECT (clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date::text AS d",
      )
    ).rows[0]?.d as string;
    // Two pieces at 1 000 DA each; the 500 DA delivery is the carrier's.
    await delivered();
    const blind = await accounts.month(sellerId);
    assert.deepEqual(
      [blind.orders, blind.pieces, blind.salesMinor, blind.missingCostPieces, blind.costMinor],
      [1, 2, 200000, 2, 0],
    );
    assert.equal(blind.shippingCollectedMinor, 50000);
    assert.equal(blind.products[0]?.profitMinor, null);

    // The price given today also counts for the sales made before it; a typing mistake never does.
    const cost = (costMinor: number | null) =>
      accounts.saveCosts(sellerId, { items: [{ offerId, costMinor }] });
    await cost(6000);
    await cost(60000);
    assert.equal((await accounts.month(sellerId)).costMinor, 120000);
    // A new purchase price, later, leaves the past alone.
    await pool.query("UPDATE sellers.offer_costs SET valid_from = valid_from - interval '3 days'");
    await cost(70000);
    assert.equal((await accounts.month(sellerId)).costMinor, 120000);
    assert.equal(
      (await accounts.costs(sellerId)).items.find((item) => item.offerId === offerId)?.costMinor,
      70000,
    );
    await cost(null);
    await cost(60000);

    // A parcel back with one damaged piece and 300 DA paid to the carrier.
    const order = await failed(await customer(), 'REFUSED');
    await close(order, { items: [{ offerId, restocked: 2 }], feeMinor: 30000 });
    const ads = await accounts.addExpense(sellerId, ids.adminUserId, {
      category: 'ADS',
      amountMinor: 15000,
      spentOn: today,
      note: 'Facebook',
    });
    const month = await accounts.month(sellerId);
    assert.deepEqual(
      [month.returnFeesMinor, month.lossesMinor, month.expensesMinor, month.failedOrders],
      [30000, 60000, 15000, 1],
    );
    assert.equal(month.profitMinor, 200000 - 120000 - 30000 - 60000 - 15000 - month.atlasMinor);
    assert.equal(month.trend.at(-1)?.profitMinor, month.profitMinor);
    assert.deepEqual([month.current, month.expenses[0]?.note], [true, 'Facebook']);
    assert.equal(month.stock.costMinor, Number(await stock()) * 60000);

    // Rent counts every month until it is stopped; past months keep it.
    const before = lastSix(month.month)[3] as string;
    const rent = await accounts.addExpense(sellerId, ids.adminUserId, {
      category: 'RENT',
      amountMinor: 100000,
      spentOn: `${before}-05`,
      monthly: true,
    });
    const lastMonth = lastSix(month.month)[4] as string;
    assert.equal((await accounts.month(sellerId, lastMonth)).expensesMinor, 100000);
    assert.equal((await accounts.month(sellerId)).expensesMinor, 115000);
    await accounts.removeExpense(sellerId, rent);
    assert.equal((await accounts.month(sellerId, lastMonth)).expensesMinor, 100000);
    assert.equal((await accounts.month(sellerId)).expensesMinor, 15000);
    await accounts.removeExpense(sellerId, ads);
    assert.equal((await accounts.month(sellerId)).expensesMinor, 0);
  });

  it('keeps each shop’s figures to itself', async () => {
    const accounts = new SellerAccounts(pool);
    const other = ids.sellers[1] as string;
    await assert.rejects(
      accounts.saveCosts(other, { items: [{ offerId, costMinor: 1 }] }),
      refused('RESOURCE_NOT_FOUND'),
    );
    assert.equal((await accounts.month(other)).salesMinor, 0);
    const mine = await accounts.addExpense(sellerId, ids.adminUserId, {
      category: 'OTHER',
      amountMinor: 100,
      spentOn: '2026-01-15',
    });
    await assert.rejects(accounts.removeExpense(other, mine), refused('RESOURCE_NOT_FOUND'));
    await assert.rejects(
      accounts.addExpense(sellerId, ids.adminUserId, {
        category: 'OTHER',
        amountMinor: 100,
        spentOn: '2099-01-15',
      }),
      refused('VALIDATION_FAILED'),
    );
    await assert.rejects(accounts.month(sellerId, '2098-01'), refused('VALIDATION_FAILED'));
  });
});

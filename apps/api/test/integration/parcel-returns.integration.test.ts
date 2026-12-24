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
import { failureReasonOf, type ProcessSellerOrderInput, type SellerOrder } from '@atlas/contracts';
import { CodRiskService } from '../../src/commerce/cod-risk.js';
import { ParcelReturns } from '../../src/commerce/parcel-returns.js';

describe('returned parcels (owner, 2026-12-24)', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_returns_it_${randomBytes(8).toString('hex')}`;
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
  const refused = (code: string) => (error: unknown) =>
    error instanceof Error && 'code' in error && error.code === code;

  it('follows a refused parcel until its good pieces are back in stock, once', async () => {
    const before = await stock();
    const order = await failed(await customer(), 'REFUSED');
    assert.equal(order.status, 'DELIVERY_FAILED');
    assert.equal(failureReasonOf(order.history), 'REFUSED');
    assert.equal(await stock(), Number(before) - 3);
    const open = await returns.list(sellerId, 'RETURNING');
    const row = open.items.find((item) => item.sellerOrderId === order.id);
    assert.deepEqual(
      [row?.reason, row?.carrier, row?.customer, row?.late, row?.items[0]?.sent],
      ['REFUSED', 'Yalidine', 'TEST Retour', false, 3],
    );
    assert.equal(row?.items[0]?.restocked, null);
    // Another shop's parcel does not exist; more pieces than sent, or none said, is refused.
    await assert.rejects(
      close(order, { items: [{ offerId, restocked: 1 }] }, ids.sellers[1] as string),
      refused('ORDER_NOT_FOUND'),
    );
    await assert.rejects(
      close(order, { items: [{ offerId, restocked: 4 }] }),
      refused('VALIDATION_FAILED'),
    );
    await assert.rejects(
      close(order, { items: [{ offerId: randomUUID(), restocked: 1 }] }),
      refused('VALIDATION_FAILED'),
    );
    assert.equal(await stock(), Number(before) - 3);
    // Two good pieces, one damaged, 300 DA paid to the carrier; tapped twice at once.
    const taps = await Promise.allSettled(
      [1, 2].map(() => close(order, { items: [{ offerId, restocked: 2 }], feeMinor: 30000 })),
    );
    assert.equal(taps.filter((tap) => tap.status === 'fulfilled').length, 1);
    assert.equal(await stock(), Number(before) - 1);
    const done = await returns.get(sellerId, order.id);
    assert.deepEqual(
      [done?.stage, done?.feeMinor, done?.items[0]?.restocked],
      ['RECEIVED', 30000, 2],
    );
    await assert.rejects(close(order, null), refused('ORDER_STATE_CONFLICT'));
    await assert.rejects(
      pool.query("UPDATE commerce.parcel_returns SET stage='LOST' WHERE seller_order_id=$1", [
        order.id,
      ]),
      /final/,
    );
    const { totals } = await returns.list(null, 'RECEIVED');
    assert.deepEqual([totals.received, totals.fees30dMinor], [1, 30000]);
  });

  it('keeps a lost parcel out of the stock, until it turns up', async () => {
    const before = await stock();
    const order = await failed(await customer());
    // An older app says no reason.
    assert.equal((await returns.get(null, order.id))?.reason, 'OTHER');
    const lost = await close(order, null);
    assert.deepEqual([lost.stage, lost.note], ['LOST', 'Introuvable au dépôt']);
    assert.equal(await stock(), Number(before) - 3);
    assert.equal((await returns.list(sellerId, 'LOST')).items.length, 1);
    const found = await close(order, { items: [{ offerId, restocked: 3 }] });
    assert.equal(found.stage, 'RECEIVED');
    assert.equal(await stock(), before);
  });

  it('shows the parcels that take too long first to the team', async () => {
    const order = await failed(await customer(), 'UNREACHABLE');
    assert.equal((await returns.list(null, 'LATE')).items.length, 0);
    await pool.query(
      "UPDATE commerce.parcel_returns SET opened_at = opened_at - interval '11 days' WHERE seller_order_id=$1",
      [order.id],
    );
    const late = await returns.list(null, 'LATE');
    assert.deepEqual([late.items[0]?.sellerOrderId, late.totals.late], [order.id, 1]);
    assert.equal(late.items[0]?.late, true);
  });

  it('never blames the customer for the carrier’s problem', async () => {
    const risk = new CodRiskService(pool, null);
    const client = await customer();
    await failed(client, 'CARRIER', '+213555000001');
    assert.equal((await risk.ownHistory(client)).recentFailedDeliveries, 0);
    const other = await customer();
    await failed(other, 'REFUSED', '+213555000002');
    assert.equal((await risk.ownHistory(other)).recentFailedDeliveries, 1);
  });
});

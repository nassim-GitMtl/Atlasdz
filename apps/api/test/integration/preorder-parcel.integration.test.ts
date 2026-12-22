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
import { CourierService } from '../../src/couriers/courier-service.js';
import type { CourierParcel } from '../../src/couriers/couriers.js';

describe('preorder deposits on courier parcels', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_import_parcel_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const url = new URL(source);
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let courier: CourierService;
  let destination: string;
  const sent: CourierParcel[] = [];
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
    await new PostgresDeliveryRepository(pool, 'live').setSellerRate(
      sellerId,
      ids.adminUserId,
      destination,
      { expectedVersion: 0, enabled: true, shippingFeeMinor: 50000, codCollector: 'SELLER' },
      randomUUID(),
    );
    courier = new CourierService(pool, randomBytes(32), () => ({
      check: async () => {},
      rates: async () => ({ fetched: {}, pending: [] }),
      status: async () => null,
      stopDesks: async () => [],
      create: async (_account, parcel) => {
        sent.push(parcel);
        return { tracking: `TEST-IMPORT-${sent.length}`, labelUrl: null };
      },
    }));
    await courier.connect(
      sellerId,
      ids.adminUserId,
      {
        provider: 'yalidine',
        apiId: 'TEST-IMPORT',
        token: 'TEST-IMPORT-TOKEN',
        fromWilayaCode: target.code,
      },
      randomUUID(),
    );
  });

  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin.end();
  });

  for (const [label, depositMinor, amountDzd, shippingFeeMinor] of [
    ['ordinary order', undefined, 1500, 50000],
    ['preorder with 300 DA already received', 30000, 1200, 50000],
    ['fully prepaid preorder', 150000, 0, 50000],
    ['preorder with free delivery', 30000, 700, 0],
  ] as const) {
    it(`collects ${amountDzd} DA for ${label}`, async () => {
      const preorder = depositMinor !== undefined;
      await pool.query(
        'UPDATE sellers.delivery_rates SET shipping_fee_minor=$2, row_version=row_version+1 WHERE seller_id=$1 AND commune_id=$3',
        [sellerId, shippingFeeMinor, destination],
      );
      await pool.query(
        `UPDATE offers.offers SET preorder=$2, preorder_min_days=$3, preorder_max_days=$4,
           preorder_deposit_percent=$5, row_version=row_version+1 WHERE id=$1`,
        [offerId, preorder, preorder ? 20 : null, preorder ? 35 : null, preorder ? 30 : null],
      );
      const customerId = randomUUID();
      await pool.query(
        "INSERT INTO identity.users(id,status,preferred_locale) VALUES($1,'ACTIVE','fr')",
        [customerId],
      );
      const carts = new PostgresCartRepository(pool);
      await carts.setItem(customerId, offerId, { quantity: 1, expectedVersion: 0 });
      const orders = new PostgresOrderRepository(pool, {
        environment: 'live',
        quoteLifetimeSeconds: 900,
        acceptanceWindowSeconds: 172800,
      });
      const quote = await orders.createQuote(
        customerId,
        1,
        destination,
        {
          recipientName: 'TEST Import',
          phone: '+213555000000',
        },
        preorder,
      );
      const placed = await orders.place(customerId, quote.id, quote.id);
      let order = placed.sellerOrders[0];
      assert.ok(order);
      const process = (current: SellerOrder, command: ProcessSellerOrderInput) =>
        orders.processSellerOrder({
          sellerOrderId: current.id,
          sellerId,
          actorId: ids.adminUserId,
          correlationId: randomUUID(),
          command,
        });
      if (preorder) {
        await assert.rejects(
          process(order, { action: 'ACCEPT', expectedVersion: order.version }),
          (error: unknown) =>
            error instanceof Error && 'code' in error && error.code === 'DEPOSIT_REQUIRED',
        );
        await assert.rejects(
          process(order, { action: 'ACCEPT', expectedVersion: order.version, depositMinor: 0 }),
        );
      }
      order = await process(order, {
        action: 'ACCEPT',
        expectedVersion: order.version,
        ...(depositMinor === undefined ? {} : { depositMinor }),
      });
      if (preorder) {
        for (const stage of ['BOUGHT', 'ARRIVED'] as const) {
          const progressed = await orders.setPreorderStage({
            sellerId,
            actorId: ids.adminUserId,
            sellerOrderIds: [order.id],
            stage,
            correlationId: randomUUID(),
          });
          const next = progressed[0];
          assert.ok(next);
          order = next;
        }
      }
      order = await process(order, { action: 'PREPARE', expectedVersion: order.version });
      await courier.createParcel(order, ids.adminUserId, 'yalidine', randomUUID());
      assert.equal(sent.at(-1)?.amountDzd, amountDzd);
      assert.equal(
        order.snapshot.totalMinor,
        100000 + shippingFeeMinor,
        'deposit must not rewrite the order total',
      );
    });
  }

  it('sends a shop-made, edited order with its new amount and address (owner, 2026-12-22)', async () => {
    await pool.query(
      'UPDATE offers.offers SET preorder=false, preorder_min_days=NULL, preorder_max_days=NULL, preorder_deposit_percent=NULL, row_version=row_version+1 WHERE id=$1',
      [offerId],
    );
    const orders = new PostgresOrderRepository(pool, {
      environment: 'live',
      quoteLifetimeSeconds: 900,
      acceptanceWindowSeconds: 172800,
    });
    const actor = { sellerId, actorId: ids.adminUserId, correlationId: randomUUID() };
    const created = await orders.createShopOrder({
      ...actor,
      order: {
        source: 'PHONE',
        contact: { recipientName: 'TEST Shop Client', phone: '+213555000001' },
        destinationId: destination,
        deliveryMode: 'HOME',
        items: [{ offerId, quantity: 1, unitPriceMinor: 90000 }],
      },
    });
    assert.equal(created.dataClass, 'live');
    assert.equal(created.source, 'PHONE');
    // The client is a guest: their orders join their account once they verify this phone.
    const guest = await pool.query<{ guest: boolean }>(
      `SELECT u.guest FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
       JOIN identity.users u ON u.id=o.customer_id WHERE so.id=$1`,
      [created.id],
    );
    assert.equal(guest.rows[0]?.guest, true);
    const process = (current: SellerOrder, command: ProcessSellerOrderInput) =>
      orders.processSellerOrder({
        sellerOrderId: current.id,
        sellerId,
        actorId: ids.adminUserId,
        correlationId: randomUUID(),
        command,
      });
    let order = await process(created, { action: 'ACCEPT', expectedVersion: 1 });
    order = await orders.editSellerOrder({
      ...actor,
      sellerOrderId: order.id,
      edit: {
        expectedVersion: order.version,
        reason: 'GOODWILL',
        items: [{ offerId, quantity: 2, unitPriceMinor: 90000 }],
        discount: { kind: 'AMOUNT', amountMinor: 10000 },
        contact: { recipientName: 'TEST Shop Client', phone: '+213555000002' },
      },
    });
    assert.equal(order.snapshot.totalMinor, 180000 - 10000 + order.snapshot.shippingFeeMinor);
    const event = await pool.query<{ event_type: string }>(
      `SELECT event_type FROM platform.outbox_events WHERE aggregate_id=$1 ORDER BY occurred_at DESC LIMIT 1`,
      [order.id],
    );
    assert.equal(event.rows[0]?.event_type, 'seller_order.edited');
    order = await process(order, { action: 'PREPARE', expectedVersion: order.version });
    await courier.createParcel(order, ids.adminUserId, 'yalidine', randomUUID());
    assert.equal(sent.at(-1)?.amountDzd, order.snapshot.totalMinor / 100);
    assert.equal(sent.at(-1)?.phone, '+213555000002');
    // Once the parcel is sent, its amount is fixed: products and prices no longer change.
    await assert.rejects(
      orders.editSellerOrder({
        ...actor,
        sellerOrderId: order.id,
        edit: { expectedVersion: order.version, reason: 'OTHER', shippingFeeMinor: 0 },
      }),
      (error: unknown) =>
        error instanceof Error && 'code' in error && error.code === 'ORDER_EDIT_CLOSED',
    );
  });
});

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS as ids } from '@atlas/catalog';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { Client, Pool } from 'pg';
import type { DeliveryDestination, FreeShipping } from '@atlas/contracts';
import { contact } from '../delivery-contact.fixture.js';
function required<T>(value: T | undefined): T {
  assert.ok(value);
  return value;
}
import {
  DeliveryWriteError,
  OrderWriteError,
  PostgresCartRepository,
  PostgresOrderRepository,
  PostgresDeliveryRepository,
  seedSyntheticDeliveryDestinations,
  seedReferenceDeliveryDestinations,
  REFERENCE_DELIVERY_DATASET_ID,
} from '../../src/index.js';

describe('reference wilayas and commune shipping', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_reference_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const url = new URL(source);
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let pool: Pool;
  let created = false;
  let rates: PostgresDeliveryRepository;
  let commune: DeliveryDestination;
  let sibling: DeliveryDestination;
  const seller = ids.sellers[0] as string;
  const other = ids.sellers[1] as string;
  const actor = ids.adminUserId;
  const input = { enabled: true, shippingFeeMinor: 45050, codCollector: 'SELLER_COURIER' as const };
  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(url.toString());
    await seedSyntheticData(url.toString(), 'test');
    pool = new Pool({ connectionString: url.toString(), max: 8 });
    await seedSyntheticCatalog(pool, 'test');
    await seedSyntheticDeliveryDestinations(pool, 'test');
    await seedReferenceDeliveryDestinations(pool, 'test');
    rates = new PostgresDeliveryRepository(pool, 'test');
    const all = await rates.listDestinations();
    commune = required(all.find((d) => d.code === 'ons2021-0319'));
    sibling = required(all.find((d) => d.code === 'ons2021-0310'));
    assert.ok(commune?.wilaya);
    assert.ok(sibling);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });
  const unavailable = (e: unknown) =>
    e instanceof DeliveryWriteError && e.code === 'DELIVERY_UNAVAILABLE';
  async function set(
    target: string,
    patch: Partial<typeof input & { useWilayaRate: boolean; stopDeskFeeMinor: number | null }> = {},
    sellerId = seller,
  ) {
    const previous = (await rates.listSellerRates(sellerId)).find(
      (r) => r.destination.id === target,
    );
    return rates.setSellerRate(
      sellerId,
      actor,
      target,
      { ...input, ...patch, expectedVersion: previous?.version ?? 0 },
      randomUUID(),
    );
  }
  async function customer(split = false) {
    const customerId = randomUUID();
    await pool.query(
      "INSERT INTO identity.users(id,status,preferred_locale) VALUES($1,'ACTIVE','fr')",
      [customerId],
    );
    const carts = new PostgresCartRepository(pool);
    const orders = new PostgresOrderRepository(pool, {
      environment: 'test',
      customerId,
      quoteLifetimeSeconds: 600,
      acceptanceWindowSeconds: 3600,
    });
    await carts.setItem(customerId, ids.offers[0] as string, { quantity: 2, expectedVersion: 0 });
    if (split)
      await carts.setItem(customerId, ids.offers[1] as string, { quantity: 1, expectedVersion: 1 });
    return { customerId, orders, carts, version: split ? 2 : 1 };
  }
  it('gives every new shop the default delivery grid, switched on, without replacing its own prices', async () => {
    const created = await pool.query<{ id: string }>(
      `INSERT INTO sellers.sellers (slug, name, description_fr, description_ar, status)
       VALUES ('grille-par-defaut', 'Grille par défaut', '', '', 'PENDING_REVIEW') RETURNING id`,
    );
    const shop = created.rows[0]?.id as string;
    const wilayas = await pool.query<{
      code: string;
      enabled: boolean;
      fee: number;
      desk: number | null;
      days: number | null;
    }>(
      `SELECT w.code, r.enabled, r.shipping_fee_minor AS fee, r.stop_desk_fee_minor AS desk,
         r.delivery_min_days AS days
       FROM sellers.wilaya_delivery_rates r JOIN locations.wilayas w ON w.id = r.wilaya_id
       WHERE r.seller_id = $1 ORDER BY w.code`,
      [shop],
    );
    // The reference register's wilayas that are on the grid; 33, 50, 54 and 56 stay off.
    assert.ok(wilayas.rows.length >= 58, `wilayas ${wilayas.rows.length}`);
    const alger = wilayas.rows.find((row) => row.code === '16');
    assert.deepEqual(alger && { ...alger }, {
      code: '16',
      enabled: true,
      fee: 63800,
      desk: 33800,
      days: 1,
    });
    assert.equal(wilayas.rows.find((row) => row.code === '01')?.desk, null);
    const illizi = wilayas.rows.find((row) => row.code === '33');
    if (illizi) assert.equal(illizi.enabled, false);
    const communes = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM sellers.delivery_rates WHERE seller_id = $1 AND use_wilaya_rate`,
      [shop],
    );
    assert.ok((communes.rows[0]?.n ?? 0) > 1000, `communes ${communes.rows[0]?.n}`);
    // A price the shop set is kept when the grid is applied again.
    await pool.query(
      `UPDATE sellers.wilaya_delivery_rates r SET shipping_fee_minor = 50000, row_version = r.row_version + 1,
         updated_at = date_trunc('milliseconds', clock_timestamp())
       FROM locations.wilayas w WHERE w.id = r.wilaya_id AND w.code = '16' AND r.seller_id = $1`,
      [shop],
    );
    await pool.query('SELECT sellers.apply_default_delivery($1)', [shop]);
    const kept = await pool.query<{ fee: number }>(
      `SELECT r.shipping_fee_minor AS fee FROM sellers.wilaya_delivery_rates r
       JOIN locations.wilayas w ON w.id = r.wilaya_id WHERE w.code = '16' AND r.seller_id = $1`,
      [shop],
    );
    assert.equal(kept.rows[0]?.fee, 50000);
  });
  it('imports all 69 wilayas and 1541 bilingual communes without inventing rates or enabling commerce', async () => {
    const before = await rates.listDestinations();
    assert.equal(before.filter((d) => d.dataClass === 'reference').length, 1541);
    assert.equal(before.filter((d) => d.dataClass === 'synthetic').length, 2);
    assert.equal(new Set(before.filter((d) => d.wilaya).map((d) => d.wilaya?.id)).size, 69);
    assert.deepEqual(
      [...new Set(before.flatMap((d) => (d.wilaya ? [d.wilaya.code] : [])))],
      Array.from({ length: 69 }, (_, index) => String(index + 1).padStart(2, '0')),
    );
    assert.equal(commune.wilaya?.code, '59');
    assert.equal(sibling.wilaya?.id, commune.wilaya?.id);
    assert.ok(before.every((d) => d.name.fr.length && d.name.ar.length));
    assert.deepEqual(await rates.listSellerRates(seller), []);
    await seedReferenceDeliveryDestinations(pool, 'test');
    assert.deepEqual(await rates.listDestinations(), before);
    assert.equal(
      (
        await pool.query('SELECT is_active FROM locations.dataset_versions WHERE id=$1', [
          REFERENCE_DELIVERY_DATASET_ID,
        ])
      ).rows[0]?.is_active,
      false,
    );
    await assert.rejects(seedReferenceDeliveryDestinations(pool, 'production'));
    const c = await customer();
    await assert.rejects(
      c.orders.createQuote(c.customerId, c.version, commune.id, contact),
      unavailable,
    );
  });
  it('charges each seller once, applies commune overrides/exclusions and restores inheritance', async () => {
    const base = await set(required(commune.wilaya).id);
    await set(required(commune.wilaya).id, { shippingFeeMinor: 70000 }, other);
    // A wilaya price alone does not activate its communes: the seller opts each commune in.
    await set(commune.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 });
    await set(commune.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 }, other);
    await set(sibling.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 });
    await set(sibling.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 }, other);
    const c = await customer(true);
    const original = await c.orders.createQuote(c.customerId, c.version, commune.id, contact);
    assert.equal(original.sellers.find((s) => s.sellerId === seller)?.shippingFeeMinor, 45050);
    assert.equal(original.sellers.find((s) => s.sellerId === other)?.shippingFeeMinor, 70000);
    assert.equal(original.sellers.find((s) => s.sellerId === seller)?.deliveryRate?.id, base.id);
    assert.equal(original.destination?.id, commune.id);
    await set(commune.id, { shippingFeeMinor: 88025 });
    await assert.rejects(
      c.orders.place(c.customerId, original.id, randomUUID()),
      (e: unknown) => e instanceof OrderWriteError && e.code === 'QUOTE_CHANGED',
    );
    const own = await c.orders.createQuote(c.customerId, c.version, commune.id, contact);
    assert.equal(own.sellers.find((s) => s.sellerId === seller)?.shippingFeeMinor, 88025);
    await set(commune.id, { enabled: false });
    await assert.rejects(
      c.orders.createQuote(c.customerId, c.version, commune.id, contact),
      unavailable,
    );
    assert.equal(
      (await c.orders.createQuote(c.customerId, c.version, sibling.id, contact)).sellers.find(
        (s) => s.sellerId === seller,
      )?.shippingFeeMinor,
      45050,
    );
    await set(commune.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 });
    const inherited = await c.orders.createQuote(c.customerId, c.version, commune.id, contact);
    assert.equal(inherited.sellers.find((s) => s.sellerId === seller)?.deliveryRate?.id, base.id);
    const changedBase = await set(required(commune.wilaya).id, { shippingFeeMinor: 56000 });
    await assert.rejects(
      c.orders.place(c.customerId, inherited.id, randomUUID()),
      (e: unknown) => e instanceof OrderWriteError && e.code === 'QUOTE_CHANGED',
    );
    const finalQuote = await c.orders.createQuote(c.customerId, c.version, commune.id, contact);
    const placed = await c.orders.place(c.customerId, finalQuote.id, randomUUID());
    await set(required(commune.wilaya).id, { enabled: false });
    assert.deepEqual(await c.orders.place(c.customerId, finalQuote.id, randomUUID()), placed);
    assert.equal(
      placed.quote.sellers.find((s) => s.sellerId === seller)?.deliveryRate?.version,
      changedBase.version,
    );
    const next = await customer();
    await assert.rejects(
      next.orders.createQuote(next.customerId, 1, commune.id, contact),
      unavailable,
    );
    assert.equal(
      (await rates.listSellerRates(other)).find(
        (rate) => rate.destination.id === required(commune.wilaya).id,
      )?.enabled,
      true,
    );
    for (const so of placed.sellerOrders)
      await c.orders.closeSellerOrder({
        sellerOrderId: so.id,
        actor: { type: 'customer', id: c.customerId },
        expectedVersion: 1,
        reason: 'CUSTOMER_CANCELLED',
        correlationId: randomUUID(),
      });
  });
  it('offers a stop desk only where every seller sets a wilaya fee, priced by the server', async () => {
    const wilaya = required(commune.wilaya).id;
    await set(wilaya, { shippingFeeMinor: 60000 });
    await set(wilaya, { shippingFeeMinor: 70000 }, other);
    const c = await customer(true);
    const stopDesk = () =>
      c.orders.createQuote(c.customerId, c.version, commune.id, contact, false, [], 'STOP_DESK');
    await assert.rejects(stopDesk(), unavailable);
    // Offered per wilaya, never on a commune rate.
    await assert.rejects(set(commune.id, { stopDeskFeeMinor: 30000 }));
    await set(wilaya, { shippingFeeMinor: 60000, stopDeskFeeMinor: 35000 });
    // One seller of the cart without stop desk: not offered for the order.
    await assert.rejects(stopDesk(), unavailable);
    const fees = await rates.sellerFees(commune.id, [seller, other]);
    assert.deepEqual(
      fees.map((f) => ('stopDeskFeeMinor' in f ? f.stopDeskFeeMinor : null)),
      [35000, null],
    );
    await set(wilaya, { shippingFeeMinor: 70000, stopDeskFeeMinor: 40000 }, other);
    // A commune's own home settings (here: no home delivery) do not apply to the office.
    await set(commune.id, { enabled: false });
    const quote = await stopDesk();
    const mine = quote.sellers.find((s) => s.sellerId === seller);
    assert.equal(mine?.shippingFeeMinor, 35000);
    assert.equal(mine?.totalMinor, (mine?.itemsSubtotalMinor ?? 0) + 35000);
    assert.equal(quote.sellers.find((s) => s.sellerId === other)?.shippingFeeMinor, 40000);
    assert.equal(mine?.deliveryRate?.mode, 'STOP_DESK');
    assert.equal(mine?.deliveryRate?.destination.id, commune.id);
    await assert.rejects(
      c.orders.createQuote(c.customerId, c.version, commune.id, contact),
      unavailable,
    );
    // Omitted keeps the stop desk fee; a change makes the quote stale at placement.
    const kept = await set(wilaya, { shippingFeeMinor: 61000 });
    assert.equal(kept.stopDeskFeeMinor, 35000);
    await set(wilaya, { shippingFeeMinor: 61000, stopDeskFeeMinor: 36000 });
    await assert.rejects(
      c.orders.place(c.customerId, quote.id, randomUUID()),
      (e: unknown) => e instanceof OrderWriteError && e.code === 'QUOTE_CHANGED',
    );
    const placed = await c.orders.place(c.customerId, (await stopDesk()).id, randomUUID());
    for (const so of placed.sellerOrders) {
      assert.equal(so.snapshot.deliveryRate?.mode, 'STOP_DESK');
      await c.orders.closeSellerOrder({
        sellerOrderId: so.id,
        actor: { type: 'customer', id: c.customerId },
        expectedVersion: 1,
        reason: 'CUSTOMER_CANCELLED',
        correlationId: randomUUID(),
      });
    }
    // Null stops offering it; home delivery quotes never carry a mode.
    await set(wilaya, { shippingFeeMinor: 61000, stopDeskFeeMinor: null });
    await set(commune.id, { useWilayaRate: true, enabled: false, shippingFeeMinor: 0 });
    // Placing emptied the cart: a new buyer for the last checks.
    const d = await customer(true);
    await assert.rejects(
      d.orders.createQuote(d.customerId, d.version, commune.id, contact, false, [], 'STOP_DESK'),
      unavailable,
    );
    const home = await d.orders.createQuote(d.customerId, d.version, commune.id, contact);
    assert.equal('mode' in (home.sellers[0]?.deliveryRate ?? {}), false);
  });
  it('offers the office when free shipping covers it, even without an office price', async () => {
    const wilaya = commune.wilaya?.id as string;
    await set(wilaya, { shippingFeeMinor: 40000, stopDeskFeeMinor: null });
    await set(commune.id, { useWilayaRate: true });
    const c = await customer();
    const stopDesk = () =>
      c.orders.createQuote(c.customerId, c.version, commune.id, contact, false, [], 'STOP_DESK');
    const free = (min: number, modes: string, wilayas: readonly string[] = []) =>
      pool.query(
        `INSERT INTO sellers.free_shipping (seller_id, enabled, min_subtotal_minor, modes, wilaya_ids)
         VALUES ($1, true, $2, $3, $4) ON CONFLICT (seller_id) DO UPDATE
         SET min_subtotal_minor = $2, modes = $3, wilaya_ids = $4`,
        [seller, min, modes, wilayas],
      );
    const fee = async () => (await rates.sellerFees(commune.id, [seller]))[0];
    try {
      // The live case (Mostaganem, 2026-12-23): free at home and at the office, no office price.
      await free(0, 'BOTH', [wilaya]);
      assert.equal((await fee())?.stopDeskFeeMinor, 40000);
      const quote = await stopDesk();
      assert.equal(quote.sellers[0]?.shippingFeeMinor, 0);
      assert.equal(quote.sellers[0]?.freeShipping, true);
      assert.equal(quote.sellers[0]?.deliveryRate?.mode, 'STOP_DESK');
      // The amount not reached: the shop's own price for the wilaya, never a made-up one.
      await free(2_000_000_000, 'DESK');
      assert.equal((await stopDesk()).sellers[0]?.shippingFeeMinor, 40000);
      // Free at home only, or in another wilaya: still no office.
      await free(0, 'HOME');
      await assert.rejects(stopDesk(), unavailable);
      assert.equal('stopDeskFeeMinor' in ((await fee()) ?? {}), false);
      await free(0, 'BOTH', [randomUUID()]);
      await assert.rejects(stopDesk(), unavailable);
    } finally {
      await pool.query('DELETE FROM sellers.free_shipping WHERE seller_id = $1', [seller]);
    }
  });
  it('free at the office: home costs only the difference, in chosen wilayas or communes', async () => {
    const wilaya = commune.wilaya?.id as string;
    await set(wilaya, { shippingFeeMinor: 60000, stopDeskFeeMinor: 40000 });
    await set(commune.id, { useWilayaRate: true });
    const c = await customer();
    const quote = async (mode: 'HOME' | 'STOP_DESK') =>
      (await c.orders.createQuote(c.customerId, c.version, commune.id, contact, false, [], mode))
        .sellers[0];
    const free = (input: Partial<FreeShipping>) =>
      c.orders.setFreeShipping(
        seller,
        { enabled: true, minSubtotalMinor: 0, modes: 'DESK', wilayaIds: [], ...input },
        { type: 'seller_user', id: actor },
        randomUUID(),
      );
    const fee = async () => (await rates.sellerFees(commune.id, [seller]))[0];
    try {
      // One commune chosen: the office is free there, home is 600 − 400 DA.
      assert.deepEqual((await free({ communeIds: [commune.id] })).communeIds, [commune.id]);
      assert.deepEqual((await c.orders.getFreeShipping(seller)).communeIds, [commune.id]);
      assert.equal((await quote('STOP_DESK'))?.shippingFeeMinor, 0);
      const home = await quote('HOME');
      assert.equal(home?.shippingFeeMinor, 20000);
      assert.equal(home?.totalMinor, (home?.itemsSubtotalMinor ?? 0) + 20000);
      assert.equal(home?.freeShipping, undefined);
      assert.deepEqual((await fee())?.freeShipping, {
        minSubtotalMinor: 0,
        modes: 'DESK',
        homeFeeMinor: 20000,
      });
      // An older app saves without the communes: they stay chosen.
      assert.deepEqual((await free({})).communeIds, [commune.id]);
      // Another commune only: the usual prices here.
      const elsewhere = (await rates.listDestinations()).find(
        (d) => d.kind === 'COMMUNE' && d.wilaya && d.wilaya.id !== wilaya,
      );
      await free({ communeIds: [elsewhere?.id as string] });
      assert.equal((await quote('HOME'))?.shippingFeeMinor, 60000);
      assert.equal((await quote('STOP_DESK'))?.shippingFeeMinor, 40000);
      // The amount not reached: the usual prices too.
      await free({ communeIds: [], wilayaIds: [wilaya], minSubtotalMinor: 2_000_000_000 });
      assert.equal((await quote('HOME'))?.shippingFeeMinor, 60000);
      // A cheaper home than the office is free, never negative.
      await free({ communeIds: [], wilayaIds: [wilaya] });
      await set(wilaya, { shippingFeeMinor: 30000, stopDeskFeeMinor: 40000 });
      const cheap = await quote('HOME');
      assert.equal(cheap?.shippingFeeMinor, 0);
      assert.equal(cheap?.freeShipping, true);
      // No office price: no difference to work out, home keeps its price and the office is free.
      await set(wilaya, { shippingFeeMinor: 60000, stopDeskFeeMinor: null });
      assert.equal((await quote('HOME'))?.shippingFeeMinor, 60000);
      assert.equal((await quote('STOP_DESK'))?.shippingFeeMinor, 0);
      assert.equal((await fee())?.freeShipping?.homeFeeMinor, 60000);
      // Unknown places are refused.
      await assert.rejects(free({ communeIds: [randomUUID()] }));
    } finally {
      await pool.query('DELETE FROM sellers.free_shipping WHERE seller_id = $1', [seller]);
    }
  });
  it('opens delivery settings with checkout off (test copy) but never quotes', async () => {
    const closed = new PostgresOrderRepository(pool, null);
    await assert.rejects(closed.listDestinations(), (e: unknown) => {
      return e instanceof DeliveryWriteError && e.code === 'CHECKOUT_DISABLED';
    });
    const settingsOnly = new PostgresOrderRepository(pool, null, { deliveryWithoutCheckout: true });
    assert.ok((await settingsOnly.listDestinations()).some((d) => d.id === commune.id));
    // Demo and real sellers alike can set their rates there (nothing can be ordered).
    const previous = (await settingsOnly.listSellerRates(seller)).find(
      (r) => r.destination.id === required(commune.wilaya).id,
    );
    const saved = await settingsOnly.setSellerRate(
      seller,
      actor,
      required(commune.wilaya).id,
      { ...input, stopDeskFeeMinor: 30000, expectedVersion: previous?.version ?? 0 },
      randomUUID(),
    );
    assert.equal(saved.stopDeskFeeMinor, 30000);
    // A real shop still awaiting review prepares its delivery too; a suspended one cannot.
    await pool.query(
      "UPDATE sellers.sellers SET is_synthetic=false, status='PENDING_REVIEW' WHERE id=$1",
      [other],
    );
    try {
      const pending = await settingsOnly.setSellerRate(
        other,
        actor,
        required(commune.wilaya).id,
        {
          ...input,
          enabled: false,
          expectedVersion:
            (await settingsOnly.listSellerRates(other)).find(
              (r) => r.destination.id === required(commune.wilaya).id,
            )?.version ?? 0,
        },
        randomUUID(),
      );
      assert.equal(pending.enabled, false);
      await pool.query("UPDATE sellers.sellers SET status='SUSPENDED' WHERE id=$1", [other]);
      await assert.rejects(
        settingsOnly.setSellerRate(
          other,
          actor,
          required(commune.wilaya).id,
          { ...input, expectedVersion: pending.version },
          randomUUID(),
        ),
        (e: unknown) => e instanceof DeliveryWriteError && e.code === 'FORBIDDEN',
      );
    } finally {
      await pool.query(
        "UPDATE sellers.sellers SET is_synthetic=true, status='APPROVED' WHERE id=$1",
        [other],
      );
    }
    const c = await customer();
    await assert.rejects(
      settingsOnly.createQuote(c.customerId, c.version, commune.id, contact),
      (e: unknown) => e instanceof OrderWriteError && e.code === 'CHECKOUT_DISABLED',
    );
  });
  it('fences concurrent wilaya writes, keeps audit evidence and rejects invalid targets', async () => {
    const current = required(
      (await rates.listSellerRates(seller)).find((r) => r.destination.kind === 'WILAYA'),
    );
    const results = await Promise.allSettled(
      [60000, 65000].map((shippingFeeMinor) =>
        rates.setSellerRate(
          seller,
          actor,
          required(commune.wilaya).id,
          { ...input, shippingFeeMinor, expectedVersion: current.version },
          randomUUID(),
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    const saved = required((await rates.listSellerRates(seller)).find((r) => r.id === current.id));
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id=$1',
          [saved.id],
        )
      ).rows[0]?.n,
      saved.version,
    );
    await assert.rejects(
      pool.query('DELETE FROM sellers.wilaya_delivery_rates WHERE id=$1', [saved.id]),
    );
    await assert.rejects(set(required(commune.wilaya).id, { useWilayaRate: true }));
    await assert.rejects(set(randomUUID()), unavailable);
    const c = await customer();
    await assert.rejects(
      c.orders.createQuote(c.customerId, 1, required(commune.wilaya).id, contact),
      unavailable,
    );
  });
  it('excludes inactive communes and rejects tampered reference identity without overwriting it', async () => {
    await pool.query('UPDATE locations.communes SET is_active=false WHERE id=$1', [commune.id]);
    assert.equal(
      (await rates.listDestinations()).some((d) => d.id === commune.id),
      false,
    );
    const c = await customer();
    await assert.rejects(c.orders.createQuote(c.customerId, 1, commune.id, contact), unavailable);
    await pool.query("UPDATE locations.communes SET name_fr='TAMPERED' WHERE id=$1", [commune.id]);
    await assert.rejects(seedReferenceDeliveryDestinations(pool, 'test'), /identity conflict/);
    assert.equal(
      (await pool.query('SELECT name_fr FROM locations.communes WHERE id=$1', [commune.id])).rows[0]
        ?.name_fr,
      'TAMPERED',
    );
  });
});

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS } from '@atlas/catalog';
import { seedReferenceDeliveryDestinations } from '@atlas/commerce';
import {
  courierWilaya,
  finalPrice,
  PlatformCourierService,
} from '../../src/couriers/platform-couriers.js';

describe('Atlas DZ courier accounts with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_couriers_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let service: PlatformCourierService;
  const staff = SYNTHETIC_CATALOG_IDS.adminUserId;
  const seller = SYNTHETIC_CATALOG_IDS.sellers[0] as string;
  let pickup: { id: string; wilaya: number };
  let destination: { id: string; name: string; wilaya: number };
  const calls: string[] = [];

  /** A courier that answers like Yalidine (and EcoTrack on *.ecotrack.dz). */
  const fakeFetch = async (url: string): Promise<Response> => {
    calls.push(url);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    if (url.endsWith('/wilayas/'))
      return json({ data: [{ id: destination.wilaya, is_deliverable: 1 }] });
    if (url.includes('/fees/'))
      return json({
        per_commune: {
          1: { commune_name: destination.name.toUpperCase(), express_home: 650, express_desk: 400 },
          2: { commune_name: 'Commune Inconnue', express_home: 900, express_desk: null },
        },
      });
    if (url.includes('/centers/'))
      return json({
        data: [
          { center_id: 77, name: 'Bureau test', address: '1 rue', commune_name: destination.name },
        ],
      });
    if (url.endsWith('/get/wilayas')) return json([{ wilaya_id: 1 }]);
    if (url.endsWith('/get/fees'))
      return json({
        livraison: [{ wilaya_id: destination.wilaya, tarif: 700, tarif_stopdesk: 450 }],
      });
    return new Response('{}', { status: 404 });
  };
  const fetcher = (url: string) => fakeFetch(url);

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    await seedSyntheticCatalog(pool, 'test');
    await seedReferenceDeliveryDestinations(pool, 'test');
    service = new PlatformCourierService(pool, randomBytes(32), fetcher);
    const { rows } = await pool.query<{
      id: string;
      code: string;
      name: string;
      wilaya_code: string;
    }>(
      `SELECT c.id, c.code, c.name_fr AS name, w.code AS wilaya_code FROM locations.communes c
         JOIN locations.wilayas w ON w.id = c.wilaya_id
        WHERE c.is_active AND w.is_active ORDER BY w.code, c.code LIMIT 400`,
    );
    const first = rows[0];
    const other = rows.find((r) => courierWilaya(r) !== courierWilaya(first ?? r)) ?? rows[1];
    assert.ok(first && other);
    pickup = { id: first.id, wilaya: courierWilaya(first) };
    destination = { id: other.id, name: other.name, wilaya: courierWilaya(other) };
    await pool.query('UPDATE sellers.sellers SET pickup_commune_id = $1 WHERE id = $2', [
      pickup.id,
      seller,
    ]);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });

  it('rounds the customer price up after the Atlas DZ fee', () => {
    const fees = { feeMinor: 5000, feeBps: 1000, roundToMinor: 1000, staleDays: 7 };
    // 650 DA + 50 DA + 10 % (65 DA) = 765 DA, rounded up to 770 DA.
    assert.deepEqual(finalPrice(65000, fees), { priceMinor: 77000, feeMinor: 12000 });
  });

  /** The shop connects the same courier account itself (its own connection, sealed alike). */
  const shopConnect = async (atlasId: string, shop = seller) => {
    await pool.query(
      `INSERT INTO sellers.courier_accounts (seller_id, provider, host, from_wilaya_name,
         credentials, connected_by)
       SELECT $1, provider, host, CASE WHEN provider = 'yalidine' THEN 'Test' END, credentials,
         connected_by FROM platform.courier_accounts WHERE id = $2`,
      [shop, atlasId],
    );
  };
  const twinOf = async (provider: string, shop = seller) =>
    (
      await pool.query<{ id: string }>(
        'SELECT id FROM platform.courier_accounts WHERE seller_id = $1 AND provider = $2',
        [shop, provider],
      )
    ).rows[0]?.id;

  it('offers only the shop’s own couriers, priced from its pickup wilaya', async () => {
    const id = await service.connect(
      { provider: 'yalidine', name: 'Yalidine', apiId: 'id', token: 'token-123456' },
      staff,
      randomUUID(),
    );
    // Stored sealed: the key is not readable in the table.
    const stored = await pool.query<{ credentials: Buffer }>(
      'SELECT credentials FROM platform.courier_accounts WHERE id = $1',
      [id],
    );
    assert.ok(!stored.rows[0]?.credentials.toString('utf8').includes('token-123456'));
    await service.update(id, { enabled: true }, staff, randomUUID());
    await service.setFees({ feeMinor: 5000, feeBps: 0, roundToMinor: 1000, staleDays: 7 }, staff);
    await service.step(Date.now() + 5000);
    assert.ok(calls.some((u) => u.includes(`from_wilaya_id=${pickup.wilaya}`)));
    // Shops collect cash on delivery: Atlas DZ's own account is a reference, never offered.
    assert.deepEqual((await service.options(destination.id, [seller]))[seller], []);
    // The shop connects its own account: offered at once, priced from its pickup wilaya.
    await shopConnect(id);
    await service.step(Date.now() + 5000);
    const twin = await twinOf('yalidine');
    assert.ok(twin && twin !== id);
    const options = (await service.options(destination.id, [seller]))[seller] ?? [];
    assert.deepEqual(
      options.map((o) => [o.accountId === twin, o.mode, o.courierMinor, o.priceMinor, o.feeMinor]),
      [
        [true, 'DESK', 40000, 45000, 5000],
        [true, 'HOME', 65000, 70000, 5000],
      ],
    );
    // Another shop without its own courier is offered nothing.
    const other = SYNTHETIC_CATALOG_IDS.sellers[1] as string;
    assert.deepEqual((await service.options(destination.id, [other]))[other] ?? [], []);
    // The commune becomes reachable for the shop although it set no rate there.
    assert.ok((await service.coverage([seller])).get(seller)?.includes(destination.id));
    // Staff see Atlas DZ's accounts only.
    const overview = await service.overview();
    assert.deepEqual(
      overview.accounts.map((a) => [a.id, a.status, a.communes]),
      [[id, 'OK', 1]],
    );
    // Offices of the shop's courier: read once, then kept.
    const desks = await service.desks(twin as string, destination.id);
    assert.equal(desks[0]?.name, 'Bureau test');
    assert.equal(desks[0]?.inCommune, true);
    const before = calls.length;
    await service.desks(twin as string, destination.id);
    assert.equal(calls.length, before);
    // Disconnected by the shop: no longer offered.
    await pool.query(
      "DELETE FROM sellers.courier_accounts WHERE seller_id = $1 AND provider = 'yalidine'",
      [seller],
    );
    await service.step(Date.now() + 5000);
    assert.equal(await twinOf('yalidine'), undefined);
    assert.deepEqual((await service.options(destination.id, [seller]))[seller], []);
    await shopConnect(id);
    await service.step(Date.now() + 5000);
  });

  it('reads every shop’s courier coverage in a fixed number of queries', async () => {
    const other = SYNTHETIC_CATALOG_IDS.sellers[1] as string;
    await pool.query('UPDATE sellers.sellers SET pickup_commune_id = $1 WHERE id = $2', [
      pickup.id,
      other,
    ]);
    const counted = () => {
      const seen = { queries: 0 };
      const watched = new Proxy(pool, {
        get(real, key) {
          if (key === 'query')
            return (...args: unknown[]) => {
              seen.queries += 1;
              return (real.query as (...input: unknown[]) => unknown)(...args);
            };
          const value = Reflect.get(real, key, real) as unknown;
          return typeof value === 'function' ? (value as () => unknown).bind(real) : value;
        },
      });
      return { seen, service: new PlatformCourierService(watched, randomBytes(32), fetcher) };
    };
    const one = counted();
    const alone = await one.service.coverage([seller]);
    const two = counted();
    const both = await two.service.coverage([seller, other]);
    assert.equal(two.seen.queries, one.seen.queries, 'one more shop, no more queries');
    assert.ok((alone.get(seller) ?? []).includes(destination.id));
    assert.deepEqual(both.get(seller), alone.get(seller));
    // A shop without its own courier reaches nothing through couriers.
    assert.deepEqual(both.get(other), []);
    await pool.query('UPDATE sellers.sellers SET pickup_commune_id = NULL WHERE id = $1', [other]);
  });
  it('adds a shop’s EcoTrack courier with one price per wilaya, home delivery only', async () => {
    const id = await service.connect(
      { provider: 'ecotrack', name: 'DHD', host: 'dhd.ecotrack.dz', token: 'token-abcdef' },
      staff,
      randomUUID(),
    );
    await shopConnect(id);
    await service.step(Date.now() + 5000);
    const options = (await service.options(destination.id, [seller]))[seller] ?? [];
    const dhd = options.filter((o) => o.courier === 'DHD');
    assert.deepEqual(
      dhd.map((o) => [o.mode, o.courierMinor]),
      [['HOME', 70000]],
    );
    // The staff price grid (Atlas DZ's reference accounts).
    const grid = await service.grid(pickup.wilaya, destination.wilaya);
    const row = grid.communes.find((c) => c.id === destination.id);
    assert.equal(row?.prices.length, 2);
    assert.ok(row?.prices.every((p) => p.homeMinor !== null));
  });

  it('reads only a new pickup wilaya between daily refreshes', async () => {
    const second = SYNTHETIC_CATALOG_IDS.sellers[1] as string;
    await service.setPickup(second, destination.id, staff, randomUUID());
    assert.equal(await service.pickup(second), destination.id);
    calls.length = 0;
    await service.step(Date.now() + 5000);
    const fees = calls.filter((u) => u.includes('/fees/'));
    assert.ok(
      fees.length > 0 && fees.every((u) => u.includes(`from_wilaya_id=${destination.wilaya}`)),
    );
    calls.length = 0;
    await service.step(Date.now() + 5000);
    assert.equal(calls.filter((u) => u.includes('/fees/')).length, 0);
  });

  it('marks a courier that refuses the key as failed, with nothing offered', async () => {
    const refusing = new PlatformCourierService(
      pool,
      randomBytes(32),
      async () => new Response('{}', { status: 401 }),
    );
    await assert.rejects(
      refusing.connect(
        { provider: 'guepex', name: 'Guepex', apiId: 'x', token: 'token-zzzzzz' },
        staff,
        randomUUID(),
      ),
    );
    const count = await pool.query(
      "SELECT 1 FROM platform.courier_accounts WHERE provider = 'guepex'",
    );
    assert.equal(count.rowCount, 0);
  });
});

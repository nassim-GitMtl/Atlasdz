import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS } from '@atlas/catalog';
import { RolesError, RolesService, type Team } from '../../src/roles/roles.js';

describe('Custom roles with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_roles_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let roles: RolesService;
  const actor = SYNTHETIC_CATALOG_IDS.adminUserId;
  const sellerId = SYNTHETIC_CATALOG_IDS.sellers[0] as string;
  const shop: Team = { space: 'shop', sellerId };
  const staff: Team = { space: 'staff' };
  const cid = 'roles-integration-correlation-0001';
  let owner: string;
  let member: string;
  let staffMember: string;

  /** A user holding a system role in a scope. */
  const userWith = async (code: string, scopeId: string | null) => {
    const user = await pool.query<{ id: string }>(
      "INSERT INTO identity.users (status, preferred_locale) VALUES ('ACTIVE', 'fr') RETURNING id",
    );
    const id = user.rows[0]?.id as string;
    await pool.query(
      `INSERT INTO identity.user_role_assignments
         (user_id, role_id, actor_type, scope_type, scope_id, granted_reason)
       SELECT $1, r.id, r.actor_type, r.assignment_scope_type, $3::uuid, 'Integration test'
       FROM identity.roles r WHERE r.code = $2`,
      [id, code, scopeId],
    );
    return id;
  };
  /** The live permission codes of a user in a scope (what the API checks per request). */
  const codesOf = async (userId: string) =>
    (
      await pool.query<{ code: string }>(
        `SELECT DISTINCT p.code FROM identity.user_role_assignments a
         JOIN identity.role_permissions rp ON rp.role_id = a.role_id AND rp.revoked_at IS NULL
         JOIN identity.permissions p ON p.id = rp.permission_id
         WHERE a.user_id = $1 AND a.revoked_at IS NULL ORDER BY p.code`,
        [userId],
      )
    ).rows.map((row) => row.code);
  const rejects = (work: Promise<unknown>, code: RolesError['code']) =>
    assert.rejects(work, (error) => error instanceof RolesError && error.code === code);

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    await seedSyntheticCatalog(pool, 'test');
    roles = new RolesService(pool);
    owner = await userWith('SELLER_OWNER', sellerId);
    member = await userWith('SELLER_STAFF', sellerId);
    staffMember = await userWith('MARKETPLACE_STAFF', null);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });

  it('keeps what system roles could do before (new codes follow the old ones)', async () => {
    const team = await codesOf(member);
    for (const code of ['shop.coupons.view', 'shop.billing.view', 'shop.reviews.view'])
      assert.ok(team.includes(code), code);
    for (const code of ['shop.coupons.manage', 'shop.profile.manage', 'shop.billing.manage'])
      assert.ok(!team.includes(code), code);
    const ownerCodes = await codesOf(owner);
    for (const code of ['shop.profile.manage', 'shop.billing.manage', 'shop.products.view'])
      assert.ok(ownerCodes.includes(code), code);
    const moderator = await codesOf(staffMember);
    for (const code of ['admin.sellers.view', 'admin.products.view', 'admin.orders.view'])
      assert.ok(moderator.includes(code), code);
    assert.ok(!moderator.includes('billing.manage'));
    const administrator = (
      await pool.query<{ code: string }>(
        `SELECT p.code FROM identity.roles r
         JOIN identity.role_permissions rp ON rp.role_id = r.id AND rp.revoked_at IS NULL
         JOIN identity.permissions p ON p.id = rp.permission_id WHERE r.code = 'PLATFORM_ADMIN'`,
      )
    ).rows.map((row) => row.code);
    for (const code of ['billing.manage', 'delivery.admin', 'customer.manage', 'admin.audit.view'])
      assert.ok(administrator.includes(code), code);
  });

  it('lists the full and default roles first, with switches from their codes', async () => {
    const list = await roles.list(shop);
    assert.deepEqual(
      list.map((role) => role.kind),
      ['FULL', 'DEFAULT'],
    );
    assert.equal(list[0]?.id, null);
    assert.equal(list[0]?.grants['billing'], 'EDIT');
    assert.equal(list[1]?.grants['orders'], 'EDIT');
    assert.equal(list[1]?.grants['coupons'], 'VIEW');
    assert.equal(list[1]?.grants['shop'], 'NONE');
    assert.equal(list[1]?.members, 1);
  });

  it('creates, assigns, edits and retires a shop role', async () => {
    const { id } = await roles.create(
      shop,
      owner,
      { name: 'Préparateur', grants: { orders: 'EDIT', offers: 'VIEW' } },
      cid,
    );
    await rejects(
      roles.create(shop, owner, { name: ' préparateur ', grants: { orders: 'VIEW' } }, cid),
      'TAKEN',
    );
    await rejects(roles.create(shop, owner, { name: 'Vide', grants: {} }, cid), 'INVALID');
    await rejects(
      roles.create(shop, owner, { name: 'Inconnu', grants: { audit: 'VIEW' } }, cid),
      'INVALID',
    );
    await roles.assign(shop, owner, member, id, cid);
    assert.deepEqual(await codesOf(member), [
      'offer.read',
      'order.process',
      'order.read',
      'order.reject',
    ]);
    await roles.update(
      shop,
      owner,
      id,
      { name: 'Préparateur', grants: { orders: 'VIEW', coupons: 'EDIT' } },
      cid,
    );
    assert.deepEqual(await codesOf(member), [
      'order.read',
      'shop.coupons.manage',
      'shop.coupons.view',
    ]);
    const listed = (await roles.list(shop)).find((role) => role.id === id);
    assert.equal(listed?.kind, 'CUSTOM');
    assert.equal(listed?.members, 1);
    assert.equal(listed?.grants['coupons'], 'EDIT');
    await rejects(roles.remove(shop, owner, id, cid), 'IN_USE');
    // Back to the default team role, then the unused role can go.
    const base = (await roles.list(shop)).find((role) => role.kind === 'DEFAULT');
    await roles.assign(shop, owner, member, base?.id as string, cid);
    assert.ok((await codesOf(member)).includes('order.process'));
    await roles.remove(shop, owner, id, cid);
    assert.ok(!(await roles.list(shop)).some((role) => role.id === id));
    const audited = await pool.query(
      `SELECT action FROM platform.audit_events WHERE entity_type = 'role'`,
    );
    assert.ok(audited.rows.length >= 5);
  });

  it('never touches the owner, other teams or the fixed roles', async () => {
    const { id } = await roles.create(
      shop,
      owner,
      { name: 'Support', grants: { support: 'VIEW' } },
      cid,
    );
    await rejects(roles.assign(shop, owner, owner, id, cid), 'NOT_FOUND');
    await rejects(roles.assign(staff, actor, member, id, cid), 'NOT_FOUND');
    await rejects(roles.assign(staff, actor, staffMember, id, cid), 'NOT_FOUND');
    await rejects(
      roles.update(staff, actor, id, { name: 'X1', grants: { audit: 'VIEW' } }, cid),
      'NOT_FOUND',
    );
    const other = await pool.query<{ id: string }>(
      'SELECT id FROM sellers.sellers WHERE id <> $1 LIMIT 1',
      [sellerId],
    );
    const otherId = other.rows[0]?.id;
    if (otherId)
      await rejects(
        roles.assign({ space: 'shop', sellerId: otherId }, owner, member, id, cid),
        'NOT_FOUND',
      );
    const full = await pool.query<{ id: string }>(
      "SELECT id FROM identity.roles WHERE code = 'SELLER_OWNER'",
    );
    await rejects(
      roles.update(
        shop,
        owner,
        full.rows[0]?.id as string,
        { name: 'Tout', grants: { orders: 'EDIT' } },
        cid,
      ),
      'NOT_FOUND',
    );
    await rejects(roles.assign(shop, owner, member, full.rows[0]?.id as string, cid), 'NOT_FOUND');
  });

  it('builds Atlas DZ team roles from the staff features', async () => {
    const { id } = await roles.create(
      staff,
      actor,
      { name: 'Comptable', grants: { revenue: 'EDIT', audit: 'VIEW', orders: 'EDIT' } },
      cid,
    );
    await roles.assign(staff, actor, staffMember, id, cid);
    // « Modifier » on a view-only feature grants its view codes only.
    assert.deepEqual(await codesOf(staffMember), [
      'admin.audit.view',
      'admin.billing.view',
      'admin.orders.view',
      'billing.manage',
    ]);
    const list = await roles.list(staff);
    assert.deepEqual(
      list.map((role) => role.kind),
      ['FULL', 'DEFAULT', 'CUSTOM'],
    );
    assert.equal(list[2]?.grants['orders'], 'VIEW');
    await rejects(
      roles.create(staff, actor, { name: 'Boutique', grants: { coupons: 'VIEW' } }, cid),
      'INVALID',
    );
  });
});

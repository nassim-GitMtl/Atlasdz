import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { runMigrations } from '@atlas/database';
import { createLogger, loadRuntimeConfig } from '@atlas/platform';
import type { INestApplication } from '@nestjs/common';
import { Client, Pool } from 'pg';
import request from 'supertest';

import { createApiApplication } from '../../src/bootstrap/http.js';
import {
  base32Decode,
  TOTP_PERIOD_SECONDS,
  totpCode,
} from '../../src/identity/password/credential-crypto.js';
import { PasswordIdentityRepository } from '../../src/identity/password/password-identity.js';
import { LogMailer } from '../../src/notifications/mailer.js';

const settle = async (check: () => boolean) => {
  for (let attempt = 0; attempt < 50 && !check(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

const currentCode = (secret: string, offset = 0) =>
  totpCode(base32Decode(secret), Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS) + offset);

describe('email/password identity with PostgreSQL and HTTP', () => {
  const sourceUrl = process.env['DATABASE_URL'];
  if (sourceUrl === undefined)
    throw new Error('DATABASE_URL is required for API integration tests');
  const databaseName = `atlas_password_identity_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(sourceUrl);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(sourceUrl);
  testUrl.pathname = `/${databaseName}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let databaseCreated = false;
  let pool: Pool;
  let app: INestApplication;
  let identity: PasswordIdentityRepository;
  const mailer = new LogMailer();
  const password = 'correct horse battery 42';

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    await runMigrations(testUrl.toString());
    pool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    identity = new PasswordIdentityRepository(pool, randomBytes(32));
    const config = loadRuntimeConfig({
      NODE_ENV: 'test',
      SERVICE_NAME: 'atlas-password-identity-integration',
      HOST: '127.0.0.1',
      PORT: '0',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testUrl.toString(),
      DATABASE_SSL: 'false',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3001',
    });
    app = await createApiApplication({
      config,
      logger: createLogger({ service: config.serviceName, environment: 'test', level: 'silent' }),
      passwordIdentity: identity,
      mailer,
      // These tests cover the seller legal identity tools (switched on).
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
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    if (databaseCreated) await admin.query(`DROP DATABASE "${databaseName}"`);
    await admin.end();
  });

  const http = () => request(app.getHttpServer());

  it('registers a customer, enforces password policy and logs in with a PRIMARY session', async () => {
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'Amina@Example.dz', password: 'short', acceptedTerms: true })
      .expect(422);
    // The terms and community rules must be accepted.
    for (const acceptedTerms of [undefined, false])
      await http()
        .post('/api/v1/auth/register/customer')
        .send({ email: 'Amina@Example.dz', password, locale: 'ar', acceptedTerms })
        .expect(422);
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'Amina@Example.dz', password, locale: 'ar', acceptedTerms: true })
      .expect(201);
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'amina@example.dz', password, acceptedTerms: true })
      .expect(409);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'amina@example.dz', password: 'wrong password 123' })
      .expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.dz', password })
      .expect(401);
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email: ' AMINA@example.dz ', password })
      .expect(200);
    assert.equal(login.body.status, 'AUTHENTICATED');
    assert.equal(login.body.actorType, 'customer');
    const token = login.body.accessToken as string;
    await http().get('/api/v1/cart').set('Authorization', `Bearer ${token}`).expect(200);
    await http().get('/api/v1/admin/sellers').set('Authorization', `Bearer ${token}`).expect(403);
    await http().get('/api/v1/cart').set('Authorization', 'Bearer atlas-s1.forged').expect(401);
  });

  it('onboards a seller with TOTP enrollment, refuses code replay and requires staff approval', async () => {
    // Store names cannot carry bidi overrides, zero-width or control characters; descriptions
    // keep line breaks but no other control characters.
    const seller = (fields: Record<string, string>) =>
      http()
        .post('/api/v1/auth/register/seller')
        .send({
          email: 'spoof@example.dz',
          password,
          storeName: 'Boutique',
          phone: '0555 12 34 56',
          descriptionFr: 'Produits — produits choisis, emballés avec soin.',
          descriptionAr: 'منتجات — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
          legal: {
            legalName: 'Épicerie Atlas SARL',
            registerKind: 'COMMERCE',
            registerNumber: '16/00-1234567B21',
            taxId: '000216001234567',
            address: '12 rue Didouche Mourad, Alger',
            phone: '+213550000001',
            email: 'contact@epicerie.example.dz',
          },
          ...fields,
        });
    for (const storeName of ['Shop‮etuqi', 'Shop​name', 'Shop\nname', 'Shop\u0000'])
      await seller({ storeName }).expect(422);
    await seller({ descriptionFr: 'Produits\u0000' }).expect(422);
    // Shop descriptions need 40 characters (owner, 2026-12-11).
    await seller({ descriptionFr: 'Produits' }).expect(422);
    await http()
      .post('/api/v1/auth/register/seller')
      .send({
        email: 'shop@example.dz',
        password,
        storeName: 'Épicerie Atlas',
        phone: '0555 12 34 56',
        descriptionFr: 'Produits locaux — produits choisis, emballés avec soin.',
        descriptionAr: 'منتجات محلية — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
        legal: {
          legalName: 'Épicerie Atlas SARL',
          registerKind: 'COMMERCE',
          registerNumber: '16/00-1234567B21',
          taxId: '000216001234567',
          address: '12 rue Didouche Mourad, Alger',
          phone: '+213550000001',
          email: 'contact@epicerie.example.dz',
        },
      })
      .expect(201);
    // The shop comes with its client account (owner, 2026-12-21): sign-in asks which space.
    const choose = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password })
      .expect(200);
    assert.equal(choose.body.status, 'SPACE_REQUIRED');
    assert.deepEqual([...choose.body.spaces].sort(), ['customer', 'seller_user']);
    const shopping = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, space: 'customer' })
      .expect(200);
    assert.equal(shopping.body.status, 'AUTHENTICATED');
    assert.equal(shopping.body.actorType, 'customer');
    const enrollment = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, space: 'seller_user' })
      .expect(200);
    assert.equal(enrollment.body.status, 'MFA_ENROLLMENT_REQUIRED');
    assert.match(enrollment.body.otpauthUri, /^otpauth:\/\/totp\//);
    const secret = enrollment.body.secret as string;
    // Re-requesting before confirmation returns the same pending secret.
    const again = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, space: 'seller_user' })
      .expect(200);
    assert.equal(again.body.secret, secret);

    const code = currentCode(secret);
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, totpCode: code, space: 'seller_user' })
      .expect(200);
    assert.equal(login.body.status, 'AUTHENTICATED');
    assert.equal(login.body.actorType, 'seller_user');
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, totpCode: code, space: 'seller_user' })
      .expect(401);
    const confirmed = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'shop@example.dz', password, space: 'seller_user' })
      .expect(200);
    assert.deepEqual(confirmed.body, { status: 'MFA_REQUIRED' });

    const sellerToken = login.body.accessToken as string;
    const account = await http()
      .get('/api/v1/seller/account')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    assert.equal(account.body.status, 'PENDING_REVIEW');

    assert.equal((await identity.createStaff('staff@example.dz', password)).status, 'CREATED');
    const staffEnrollment = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'staff@example.dz', password })
      .expect(200);
    const staffLogin = await http()
      .post('/api/v1/auth/login')
      .send({
        email: 'staff@example.dz',
        password,
        totpCode: currentCode(staffEnrollment.body.secret as string),
      })
      .expect(200);
    const staffToken = staffLogin.body.accessToken as string;
    const pending = await http()
      .get('/api/v1/admin/sellers')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    assert.equal(pending.body.items.length, 1);
    assert.equal(pending.body.items[0].email, 'shop@example.dz');
    assert.equal(pending.body.items[0].slug, 'epicerie-atlas');
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'REJECT' })
      .expect(422);
    // A seller whose law 18-05 identity is incomplete cannot be approved.
    const address = (
      await pool.query<{ legal_address: string }>(
        'SELECT legal_address FROM sellers.sellers WHERE id = $1',
        [account.body.sellerId],
      )
    ).rows[0]?.legal_address;
    await pool.query('UPDATE sellers.sellers SET legal_address = NULL WHERE id = $1', [
      account.body.sellerId,
    ]);
    const incomplete = await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVE', checks: { register: true, taxId: true } })
      .expect(422);
    assert.equal(incomplete.body.details.fields[0].reason, 'LEGAL_MISSING');
    await pool.query('UPDATE sellers.sellers SET legal_address = $2 WHERE id = $1', [
      account.body.sellerId,
      address,
    ]);
    // Approval needs staff to confirm both document checks; the confirmation is audited.
    for (const checks of [undefined, { register: true }, { register: true, taxId: false }]) {
      await http()
        .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ decision: 'APPROVE', ...(checks ? { checks } : {}) })
        .expect(422);
    }
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVE', checks: { register: true, taxId: true } })
      .expect(200);
    const reviewed = await pool.query<{ after_data: { checks?: unknown } }>(
      `SELECT after_data FROM platform.audit_events
       WHERE action = 'seller.reviewed' AND entity_id = $1 ORDER BY occurred_at DESC LIMIT 1`,
      [account.body.sellerId],
    );
    assert.deepEqual(reviewed.rows[0]?.after_data.checks, { register: true, taxId: true });
    await settle(() =>
      mailer.sent.some((mail) => mail.to === 'shop@example.dz' && /validée/.test(mail.subject)),
    );
    assert.ok(
      mailer.sent.some(
        (mail) => mail.to === 'shop@example.dz' && /boutique est validée/.test(mail.subject),
      ),
    );
    await http()
      .post(`/api/v1/admin/sellers/${account.body.sellerId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVE', checks: { register: true, taxId: true } })
      .expect(404);
    const approved = await http()
      .get('/api/v1/seller/account')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    assert.equal(approved.body.status, 'APPROVED');
    // Seller sessions cannot call staff routes.
    await http()
      .get('/api/v1/admin/sellers')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);

    // « Agir comme cette boutique » (owner, 2026-12-22): staff open the shop's space for 1 hour.
    const sellerId = account.body.sellerId as string;
    const actAs = () =>
      http()
        .post(`/api/v1/admin/sellers/${sellerId}/act-as`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({});
    await http()
      .post(`/api/v1/admin/sellers/${sellerId}/act-as`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({})
      .expect(403);
    const started = await actAs().expect(200);
    const supportToken = started.body.accessToken as string;
    const minutes = (Date.parse(started.body.endsAt as string) - Date.now()) / 60_000;
    assert.ok(minutes > 58 && minutes <= 60, `ends in ${minutes} min`);
    const supportAccount = await http()
      .get('/api/v1/seller/account')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    assert.equal(supportAccount.body.sellerId, sellerId);
    assert.equal(supportAccount.body.role, 'OWNER');
    // The staff member is not a team member, never the shop's contact, never a login space.
    const team = await http()
      .get('/api/v1/seller/team')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    assert.ok(
      !JSON.stringify(team.body).includes('staff@example.dz'),
      'support access is not listed in the team',
    );
    assert.equal((await identity.sellerContacts([sellerId]))[0]?.email, 'shop@example.dz');
    // The shop is told, in « Aide Atlas ».
    const notices = await pool.query<{ subject: string }>(
      'SELECT subject FROM sellers.team_tickets WHERE seller_id = $1',
      [sellerId],
    );
    assert.equal(notices.rows.length, 1);
    // Leaving ends it at once; ending again is harmless (the token is already refused).
    await http()
      .post('/api/v1/seller/act-as/end')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({})
      .expect(200);
    await http()
      .get('/api/v1/seller/account')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(401);
    await http()
      .post('/api/v1/seller/act-as/end')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({})
      .expect(401);
    const closedNotice = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM sellers.team_tickets WHERE seller_id = $1`,
      [sellerId],
    );
    assert.equal(Number(closedNotice.rows[0]?.n), 2);
    // A second start closes the first; an hour later the sweep closes the open one.
    const first = (await actAs().expect(200)).body.accessToken as string;
    const second = (await actAs().expect(200)).body.accessToken as string;
    await http().get('/api/v1/seller/account').set('Authorization', `Bearer ${first}`).expect(401);
    await http().get('/api/v1/seller/account').set('Authorization', `Bearer ${second}`).expect(200);
    await pool.query(
      `UPDATE identity.support_sessions SET started_at = started_at - interval '2 hours',
         ends_at = clock_timestamp() - interval '1 minute'
       WHERE ended_at IS NULL`,
    );
    const closed = await identity.closeExpiredSupportSessions();
    assert.equal(closed.length, 1);
    assert.equal(closed[0]?.sellerId, sellerId);
    assert.equal(closed[0]?.staffEmail, 'staff@example.dz');
    await http().get('/api/v1/seller/account').set('Authorization', `Bearer ${second}`).expect(401);
    assert.deepEqual(await identity.closeExpiredSupportSessions(), []);
    // A permission given to shop owners later is given to the support role too (trigger).
    await pool.query(
      `INSERT INTO identity.permissions (code, sensitivity, description)
       VALUES ('test.owner_later', 'STANDARD', 'Test permission added after migration 000124')`,
    );
    const mirrored = async () =>
      Number(
        (
          await pool.query<{ n: string }>(
            `SELECT count(*) AS n FROM identity.role_permissions rp
             JOIN identity.roles r ON r.id = rp.role_id AND r.code = 'SELLER_SUPPORT'
             JOIN identity.permissions p ON p.id = rp.permission_id AND p.code = 'test.owner_later'`,
          )
        ).rows[0]?.n,
      );
    await pool.query(
      `INSERT INTO identity.role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM identity.roles r, identity.permissions p
       WHERE r.code = 'SELLER_OWNER' AND p.code = 'test.owner_later'`,
    );
    assert.equal(await mirrored(), 1);
    await pool.query(
      `DELETE FROM identity.role_permissions rp USING identity.roles r, identity.permissions p
       WHERE r.id = rp.role_id AND p.id = rp.permission_id
         AND r.code = 'SELLER_OWNER' AND p.code = 'test.owner_later'`,
    );
    assert.equal(await mirrored(), 0);
  });

  it('resets a password with a single-use emailed token and revokes old sessions', async () => {
    const before = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'amina@example.dz', password })
      .expect(200);
    const oldToken = before.body.accessToken as string;
    await http()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'ghost@example.dz', origin: 'http://localhost:3001' })
      .expect(202);
    await http()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'amina@example.dz', origin: 'https://evil.example' })
      .expect(422);
    const sentBefore = mailer.sent.length;
    await http()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'Amina@example.dz', origin: 'http://localhost:3001' })
      .expect(202);
    await settle(() => mailer.sent.length > sentBefore);
    const mail = mailer.sent.at(-1);
    assert.equal(mail?.to, 'amina@example.dz');
    assert.equal(
      mailer.sent.some((m) => m.to === 'ghost@example.dz'),
      false,
    );
    const link = /http:\/\/localhost:3001\/reset-password\?token=([A-Za-z0-9_-]{43})&lang=ar/.exec(
      mail?.text ?? '',
    );
    assert.ok(link, 'reset link uses the account locale and an allowed origin');
    const token = link[1];
    await http().post('/api/v1/auth/password/reset').send({ token, password: 'short' }).expect(422);
    const newPassword = 'a brand new passphrase 7';
    await http()
      .post('/api/v1/auth/password/reset')
      .send({ token, password: newPassword })
      .expect(200);
    await http()
      .post('/api/v1/auth/password/reset')
      .send({ token, password: newPassword })
      .expect(422);
    await http().get('/api/v1/cart').set('Authorization', `Bearer ${oldToken}`).expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'amina@example.dz', password })
      .expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'amina@example.dz', password: newPassword })
      .expect(200);
  });

  it('changes a password while signed in and signs out the other devices', async () => {
    const first = 'river stone compass 31';
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'change@example.dz', password: first, acceptedTerms: true })
      .expect(201);
    const signIn = async (secret: string) =>
      (
        await http()
          .post('/api/v1/auth/login')
          .send({ email: 'change@example.dz', password: secret })
          .expect(200)
      ).body.accessToken as string;
    const phone = await signIn(first);
    const laptop = await signIn(first);
    const change = (token: string, body: Record<string, unknown>) =>
      http()
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    await http()
      .post('/api/v1/auth/password/change')
      .send({ currentPassword: first, password: 'x' })
      .expect(401);
    await change(laptop, {
      currentPassword: 'wrong guess here 9',
      password: 'fresh meadow lantern 52',
    }).expect(401);
    await change(laptop, { currentPassword: first, password: 'short' }).expect(422);
    await change(laptop, { currentPassword: first, password: first }).expect(422);
    const next = 'fresh meadow lantern 52';
    const done = await change(laptop, { currentPassword: first, password: next }).expect(200);
    assert.equal(done.body.status, 'CHANGED');
    assert.equal(done.body.signedOutDevices, 1);
    await http().get('/api/v1/account').set('Authorization', `Bearer ${laptop}`).expect(200);
    await http().get('/api/v1/account').set('Authorization', `Bearer ${phone}`).expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'change@example.dz', password: first })
      .expect(401);
    await signIn(next);
  });

  it('locks password confirmation after repeated wrong guesses, like sign-in', async () => {
    const secret = 'harbor lantern meadow 64';
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'guess@example.dz', password: secret, acceptedTerms: true })
      .expect(201);
    const token = (
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'guess@example.dz', password: secret })
        .expect(200)
    ).body.accessToken as string;
    const change = (current: string) =>
      http()
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: current, password: 'brand new phrase 77' });
    for (let attempt = 0; attempt < 5; attempt += 1)
      await change(`wrong guess ${attempt}`).expect(401);
    // Locked: even the right password is refused for now, and sign-in is locked too (the
    // right password hears it; owner, 2026-12-18).
    await change(secret).expect(429);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'guess@example.dz', password: secret })
      .expect(423);
    await http()
      .post('/api/v1/account/delete')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: secret })
      .expect(429);
  });

  it('exports and deletes a customer account (law 18-07) and frees the email', async () => {
    const privacyPassword = 'quiet harbor lantern 26';
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'privacy@example.dz', password: privacyPassword, acceptedTerms: true })
      .expect(201);
    const token = (
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'privacy@example.dz', password: privacyPassword })
        .expect(200)
    ).body.accessToken as string;
    const auth = { Authorization: `Bearer ${token}` };
    const account = await http().get('/api/v1/account').set(auth).expect(200);
    assert.deepEqual(account.body, {
      email: 'privacy@example.dz',
      locale: 'fr',
      emailVerified: false,
      guest: false,
      signInPhone: null,
    });
    const exported = await http().get('/api/v1/account/export').set(auth).expect(200);
    assert.equal(exported.body.account.email, 'privacy@example.dz');
    assert.deepEqual(exported.body.orders, []);
    await http()
      .post('/api/v1/account/delete')
      .set(auth)
      .send({ password: 'not my password 1' })
      .expect(401);
    await http()
      .post('/api/v1/account/delete')
      .set(auth)
      .send({ password: privacyPassword })
      .expect(200);
    await http().get('/api/v1/account').set(auth).expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'privacy@example.dz', password: privacyPassword })
      .expect(401);
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'privacy@example.dz', password: privacyPassword, acceptedTerms: true })
      .expect(201);
  });

  it('locks an account after repeated failures; only the right password hears it', async () => {
    await http()
      .post('/api/v1/auth/register/customer')
      .send({ email: 'lock@example.dz', password, acceptedTerms: true })
      .expect(201);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'lock@example.dz', password: 'not the password 1' })
        .expect(401);
    }
    // The right password learns the account is locked, and for how long (owner, 2026-12-18).
    const locked = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.dz', password })
      .expect(423);
    assert.equal(locked.body.code, 'ACCOUNT_LOCKED');
    assert.ok(locked.body.details.retryAfterSeconds > 14 * 60);
    // A wrong one learns nothing: the same answer as for an unknown email.
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.dz', password: 'not the password 2' })
      .expect(401);
    const audit = await pool.query<{ count: string }>(
      "SELECT count(*) FROM platform.audit_events WHERE action = 'identity.login' AND outcome = 'DENIED'",
    );
    assert.ok(Number(audit.rows[0]?.count) >= 6);
  });
});

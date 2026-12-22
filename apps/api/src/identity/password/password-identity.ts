import {
  ONBOARDING_SHOP_DESCRIPTION_MIN,
  phoneAccountEmail,
  SafeApplicationError,
  type SellerLegal,
  type SellerSocials,
} from '@atlas/contracts';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  AccessCredentialVerifierPort,
  CredentialVerificationResult,
  VerifiedAccessClaims,
} from '@atlas/identity';
import type { Pool, PoolClient } from 'pg';

import {
  DUMMY_PASSWORD_HASH,
  generateTotpSecret,
  hashPassword,
  openSecret,
  otpauthUri,
  passwordPolicyViolation,
  base32Encode,
  sealSecret,
  verifyPassword,
  verifyTotp,
} from './credential-crypto.js';

export const SESSION_TOKEN_PREFIX = 'atlas-s1.';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
/**
 * Phones stay signed in, as in an app (owner's request, 2026-12-09); signing out and « sign out
 * other devices » end a session at any time. Staff, who can act on every shop, stay shorter.
 */
const SESSION_LIFETIME = {
  customer: '30 days',
  seller_user: '30 days',
  staff: '7 days',
} as const;

type ActorType = keyof typeof SESSION_LIFETIME;
type Locale = 'fr' | 'ar' | 'en';
const asLocale = (value: string): Locale => (value === 'ar' || value === 'en' ? value : 'fr');

export interface IssuedSession {
  readonly accessToken: string;
  readonly expiresAt: string;
  readonly actorType: ActorType;
}

export type LoginResult =
  | ({
      readonly status: 'AUTHENTICATED';
      /** Every space of the account (to offer switching), the signed-in one included. */
      readonly spaces: readonly LoginSpace[];
    } & IssuedSession)
  | { readonly status: 'MFA_REQUIRED' }
  | {
      readonly status: 'MFA_ENROLLMENT_REQUIRED';
      readonly secret: string;
      readonly otpauthUri: string;
    }
  | { readonly status: 'INVALID_CREDENTIALS' }
  /** Only with the right password: a stranger guessing learns nothing (owner, 2026-12-18). */
  | { readonly status: 'LOCKED'; readonly retryAfterSeconds: number }
  /** The account has several spaces: sign in again naming one (after a correct password). */
  | { readonly status: 'SPACE_REQUIRED'; readonly spaces: readonly LoginSpace[] }
  /** The requested space is not one of this account's (after a correct password). */
  | { readonly status: 'SPACE_UNAVAILABLE'; readonly spaces: readonly LoginSpace[] };

/** One account can be a customer, a seller (owner or team) and marketplace staff. */
export type LoginSpace = 'customer' | 'seller_user' | 'staff';
const LOGIN_SPACES: readonly string[] = ['customer', 'seller_user', 'staff'];

export type RegistrationResult =
  { readonly status: 'CREATED'; readonly userId: string } | { readonly status: 'CONFLICT' };

/** A buyer who orders without signing up: signed in now, sets a password from the email later. */
export type GuestRegistrationResult =
  | {
      readonly status: 'CREATED';
      readonly userId: string;
      readonly setPasswordToken: string;
      readonly session: IssuedSession;
    }
  | { readonly status: 'CONFLICT' };

export interface SellerApplication {
  readonly sellerId: string;
  readonly slug: string;
  readonly name: string;
  readonly descriptionFr: string;
  readonly descriptionAr: string;
  readonly email: string;
  readonly createdAt: string;
  /** Declared legal identity, checked by staff before approval (null for older sellers). */
  readonly legal: SellerLegal | null;
}

/** Columns -> legal identity, or null while incomplete. */
const LEGAL_JSON = (alias: string) => `CASE WHEN ${alias}.legal_name IS NOT NULL
  AND ${alias}.register_kind IS NOT NULL AND ${alias}.register_number IS NOT NULL
  AND ${alias}.tax_id IS NOT NULL AND ${alias}.legal_address IS NOT NULL
  AND ${alias}.contact_phone IS NOT NULL AND ${alias}.contact_email IS NOT NULL
  THEN jsonb_build_object('legalName', ${alias}.legal_name, 'registerKind', ${alias}.register_kind,
    'registerNumber', ${alias}.register_number, 'taxId', ${alias}.tax_id,
    'address', ${alias}.legal_address, 'phone', ${alias}.contact_phone,
    'email', ${alias}.contact_email) END`;

export interface AuditContext {
  readonly correlationId: string;
}

interface AssignmentRow {
  user_id: string;
  password_hash: string;
  failed_attempts: number;
  locked: boolean;
  user_status: string;
  actor_type: ActorType;
  scope_type: 'GLOBAL' | 'SELLER';
  scope_id: string | null;
  session_epoch: string;
}

/** A closed « Agir comme cette boutique » session, for the shop's notice. */
export interface SupportSessionClosed {
  readonly id: string;
  readonly staffUserId: string;
  readonly staffEmail: string;
  readonly sellerId: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly actions: readonly string[];
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest();

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return base.length >= 2 ? base : 'shop';
}

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';

async function audit(
  client: PoolClient,
  input: {
    actorType: 'anonymous' | ActorType;
    actorId: string | null;
    action: string;
    outcome: 'SUCCEEDED' | 'DENIED';
    entityType: string;
    entityId: string | null;
    correlationId: string;
    after?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO platform.audit_events
       (actor_type, actor_id, action, outcome, entity_type, entity_id, correlation_id, after_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.actorType,
      input.actorId,
      input.action,
      input.outcome,
      input.entityType,
      input.entityId,
      input.correlationId,
      input.after ?? null,
    ],
  );
}

/**
 * Production email/password identity. Sessions are written to the same authoritative
 * session tables the principal resolver already checks on every request.
 */
export class PasswordIdentityRepository {
  public constructor(
    private readonly pool: Pool,
    private readonly secretKey: Buffer | null,
    private readonly now: () => number = Date.now,
    /**
     * Authenticator codes for sellers and staff (default on). Off (ATLAS_MFA_REQUIRED=false, an
     * owner decision for testing): the password alone completes their sign-in, at the level
     * the rest of the system expects; turning it back on asks codes again at the next sign-in.
     */
    private readonly mfaRequired = true,
  ) {}

  private requireKey(): Buffer {
    if (this.secretKey === null) throw new Error('IDENTITY_SECRET_KEY is not configured');
    return this.secretKey;
  }

  private async createUser(
    client: PoolClient,
    email: string,
    passwordHash: string,
    locale: Locale,
  ): Promise<string> {
    const user = await client.query<{ id: string }>(
      "INSERT INTO identity.users (status, preferred_locale) VALUES ('ACTIVE', $1) RETURNING id",
      [locale],
    );
    const userId = user.rows[0]?.id;
    if (userId === undefined) throw new Error('User was not created');
    await client.query(
      'INSERT INTO identity.password_credentials (user_id, email, password_hash) VALUES ($1, $2, $3)',
      [userId, email, passwordHash],
    );
    return userId;
  }

  private async assignRole(
    client: PoolClient,
    userId: string,
    roleCode: 'CUSTOMER' | 'SELLER_OWNER' | 'MARKETPLACE_STAFF' | 'PLATFORM_ADMIN',
    scopeId: string | null,
    reason: string,
  ): Promise<void> {
    const assigned = await client.query(
      `INSERT INTO identity.user_role_assignments
         (user_id, role_id, actor_type, scope_type, scope_id, granted_reason)
       SELECT $1, r.id, r.actor_type, r.assignment_scope_type, $3, $4
       FROM identity.roles r WHERE r.code = $2 AND r.status = 'ACTIVE' AND r.is_system`,
      [userId, roleCode, scopeId, reason],
    );
    if (assigned.rowCount !== 1) throw new Error(`System role ${roleCode} is unavailable`);
  }

  /**
   * The sign-in address of a mobile (owner, 2026-12-18): the e-mail of the account that added
   * it as its sign-in mobile, otherwise the mobile's own phone-account address.
   */
  public async addressForPhone(phone: string): Promise<string> {
    const found = await this.pool.query<{ email: string }>(
      `SELECT c.email FROM identity.sign_in_phones s
       JOIN identity.password_credentials c ON c.user_id = s.user_id WHERE s.phone = $1`,
      [phone],
    );
    return found.rows[0]?.email ?? phoneAccountEmail(phone);
  }

  /** Whether a mobile already signs in to an account (its own phone account or an added one). */
  public async phoneTaken(phone: string): Promise<boolean> {
    const found = await this.pool.query(
      `SELECT 1 FROM identity.sign_in_phones WHERE phone = $1
       UNION ALL SELECT 1 FROM identity.password_credentials WHERE email = $2`,
      [phone, phoneAccountEmail(phone)],
    );
    return (found.rowCount ?? 0) > 0;
  }

  /**
   * Orders placed without signing in with this account's verified e-mail or mobile move into it
   * (owner, 2026-12-18). Best effort: the sign-in or the list never fails because of it.
   */
  public async adoptGuestOrders(userId: string): Promise<number> {
    try {
      const moved = await this.pool.query<{ moved: number }>(
        'SELECT commerce.adopt_guest_orders($1) AS moved',
        [userId],
      );
      return moved.rows[0]?.moved ?? 0;
    } catch {
      return 0;
    }
  }

  /** Whether the signed-in customer is a guest, and the mobile it signs in with if any. */
  public async guestState(userId: string): Promise<{ guest: boolean; signInPhone: string | null }> {
    const found = await this.pool.query<{ guest: boolean; phone: string | null }>(
      `SELECT u.guest, s.phone FROM identity.users u
       LEFT JOIN identity.sign_in_phones s ON s.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    return { guest: found.rows[0]?.guest ?? false, signInPhone: found.rows[0]?.phone ?? null };
  }

  /**
   * The guest account of this address, if it is one: a new 7-day link to choose its password
   * (sent by the caller to that address, which proves it), instead of « account exists ».
   */
  public async guestLinkFor(email: string): Promise<{ token: string; locale: Locale } | null> {
    const found = await this.pool.query<{ user_id: string; locale: string }>(
      `SELECT c.user_id, u.preferred_locale AS locale FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id AND u.guest AND u.status = 'ACTIVE'
       WHERE c.email = $1`,
      [email],
    );
    const row = found.rows[0];
    if (row === undefined) return null;
    const recent = await this.pool.query<{ count: string }>(
      `SELECT count(*) FROM identity.password_reset_tokens
       WHERE user_id = $1 AND created_at > clock_timestamp() - interval '1 hour'`,
      [row.user_id],
    );
    if (Number(recent.rows[0]?.count ?? 0) >= 5) return null;
    const token = randomBytes(32).toString('base64url');
    await this.pool.query(
      `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, clock_timestamp() + interval '7 days')`,
      [row.user_id, tokenHash(token)],
    );
    return { token, locale: asLocale(row.locale) };
  }

  /**
   * « Finaliser mon compte » (owner, 2026-12-18): the signed-in guest chooses a password and
   * signs in from now on with its e-mail and/or mobile; earlier orders stay on the account.
   * The e-mail (when given) becomes the sign-in address and must be confirmed again; the mobile
   * is added as a second way in (or is the sign-in address when there is no e-mail).
   */
  public async completeGuest(
    userId: string,
    input: { password: string; email: string | null; phone: string | null },
    context: AuditContext,
  ): Promise<'COMPLETED' | 'NOT_GUEST' | 'CONFLICT'> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await inTransaction(this.pool, async (client) => {
        const user = await client.query<{ guest: boolean }>(
          'SELECT guest FROM identity.users WHERE id = $1 FOR UPDATE',
          [userId],
        );
        if (user.rows[0]?.guest !== true) return 'NOT_GUEST' as const;
        if (input.phone !== null) {
          const taken = await client.query(
            `SELECT 1 FROM identity.password_credentials WHERE email = $1 AND user_id <> $2
             UNION ALL SELECT 1 FROM identity.sign_in_phones WHERE phone = $3 AND user_id <> $2`,
            [phoneAccountEmail(input.phone), userId, input.phone],
          );
          if ((taken.rowCount ?? 0) > 0) return 'CONFLICT' as const;
        }
        const address =
          input.email ?? (input.phone === null ? null : phoneAccountEmail(input.phone));
        await client.query(
          `UPDATE identity.password_credentials
           SET password_hash = $2, failed_attempts = 0, locked_until = NULL,
               email = COALESCE($3, email),
               email_verified_at = CASE WHEN $3::text IS NULL OR $3 = email
                 THEN email_verified_at ELSE NULL END,
               password_changed_at = clock_timestamp(), updated_at = clock_timestamp()
           WHERE user_id = $1`,
          [userId, passwordHash, address],
        );
        if (input.phone !== null && input.email !== null)
          await client.query(
            'INSERT INTO identity.sign_in_phones (phone, user_id) VALUES ($1, $2)',
            [input.phone, userId],
          );
        await client.query(
          `UPDATE identity.users SET guest = false, terms_accepted_at = clock_timestamp(),
             row_version = row_version + 1, updated_at = clock_timestamp() WHERE id = $1`,
          [userId],
        );
        await client.query(
          `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
           WHERE user_id = $1 AND used_at IS NULL`,
          [userId],
        );
        await audit(client, {
          actorType: 'customer',
          actorId: userId,
          action: 'identity.guest_completed',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: context.correlationId,
          after: { email: input.email !== null, phone: input.phone !== null },
        });
        return 'COMPLETED' as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'CONFLICT';
      throw error;
    }
  }

  public async registerCustomer(
    input: { email: string; password: string; locale: Locale },
    context: AuditContext,
  ): Promise<RegistrationResult> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await inTransaction(this.pool, async (client) => {
        const userId = await this.createUser(client, input.email, passwordHash, input.locale);
        // The controller refuses a sign-up without the terms and community rules accepted.
        await client.query(
          'UPDATE identity.users SET terms_accepted_at = clock_timestamp() WHERE id = $1',
          [userId],
        );
        await this.assignRole(
          client,
          userId,
          'CUSTOMER',
          null,
          'Self-service customer registration',
        );
        await audit(client, {
          actorType: 'anonymous',
          actorId: null,
          action: 'identity.customer_registered',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: context.correlationId,
        });
        return { status: 'CREATED', userId } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  /**
   * Guest checkout: creates a customer account with an unusable random password, signs it in
   * and returns a single-use set-password token valid 7 days (sent by email by the caller).
   */
  public async registerGuest(
    input: { email: string; locale: Locale; claimEmail?: string },
    context: AuditContext,
  ): Promise<GuestRegistrationResult> {
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    const token = randomBytes(32).toString('base64url');
    try {
      return await inTransaction(this.pool, async (client) => {
        const userId = await this.createUser(client, input.email, unusable, input.locale);
        // A guest until a password is chosen (owner, 2026-12-18).
        // The e-mail it gave when that one has an account: its orders move there (000106).
        await client.query(
          'UPDATE identity.users SET guest = true, claim_email = $2 WHERE id = $1',
          [userId, input.claimEmail ?? null],
        );
        await this.assignRole(client, userId, 'CUSTOMER', null, 'Guest checkout');
        await client.query(
          `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, clock_timestamp() + interval '7 days')`,
          [userId, tokenHash(token)],
        );
        const user = await client.query<{ session_epoch: string }>(
          'SELECT session_epoch FROM identity.users WHERE id = $1',
          [userId],
        );
        const session = await this.issueSession(
          client,
          {
            user_id: userId,
            password_hash: unusable,
            failed_attempts: 0,
            locked: false,
            user_status: 'ACTIVE',
            actor_type: 'customer',
            scope_type: 'GLOBAL',
            scope_id: null,
            session_epoch: user.rows[0]?.session_epoch ?? '0',
          },
          false,
        );
        await audit(client, {
          actorType: 'anonymous',
          actorId: null,
          action: 'identity.guest_registered',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: context.correlationId,
        });
        return { status: 'CREATED', userId, setPasswordToken: token, session } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  /**
   * A new shop, awaiting staff approval. The address may belong to an existing account (a
   * customer, or an administrator): with that account's password, the shop is added to it and
   * the account chooses its space at sign-in. An account already in a shop cannot open another.
   */
  public async registerSeller(
    input: {
      email: string;
      password: string;
      locale: Locale;
      storeName: string;
      descriptionFr: string;
      descriptionAr: string;
      /** Null when the legal identity is switched off (see seller-legal.ts). */
      legal: SellerLegal | null;
      /** The shop's phone (213…), asked at sign-up since 2026-12-12. */
      phone?: string | null;
    },
    context: AuditContext,
  ): Promise<RegistrationResult> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await inTransaction(this.pool, async (client) => {
        const userId = await this.createUser(client, input.email, passwordHash, input.locale);
        await this.createSeller(client, userId, input, context);
        return { status: 'CREATED', userId } as const;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    const found = await this.pool.query<{
      user_id: string;
      password_hash: string;
      usable: boolean;
      in_shop: boolean;
    }>(
      `SELECT c.user_id, c.password_hash,
         (u.status = 'ACTIVE' AND (c.locked_until IS NULL OR c.locked_until <= clock_timestamp())) AS usable,
         EXISTS (SELECT 1 FROM identity.user_role_assignments a
           WHERE a.user_id = c.user_id AND a.actor_type = 'seller_user' AND a.revoked_at IS NULL) AS in_shop
       FROM identity.password_credentials c JOIN identity.users u ON u.id = c.user_id
       WHERE c.email = $1`,
      [input.email],
    );
    const account = found.rows[0];
    if (account === undefined || !account.usable || account.in_shop) return { status: 'CONFLICT' };
    if (!(await verifyPassword(input.password, account.password_hash))) {
      await this.recordFailure(account.user_id, context);
      return { status: 'CONFLICT' };
    }
    try {
      return await inTransaction(this.pool, async (client) => {
        await this.createSeller(client, account.user_id, input, context);
        return { status: 'CREATED', userId: account.user_id } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  private async createSeller(
    client: PoolClient,
    userId: string,
    input: {
      storeName: string;
      descriptionFr: string;
      descriptionAr: string;
      /** Null when the legal identity is switched off (see seller-legal.ts). */
      legal: SellerLegal | null;
      phone?: string | null;
    },
    context: AuditContext,
  ): Promise<void> {
    const base = slugify(input.storeName);
    const taken = await client.query<{ slug: string }>(
      `SELECT slug FROM sellers.sellers WHERE slug = $1 OR slug LIKE $1 || '-%'`,
      [base],
    );
    const used = new Set(taken.rows.map((row) => row.slug));
    let slug = base;
    for (let suffix = 2; used.has(slug); suffix += 1) slug = `${base}-${suffix}`;
    const seller = await client.query<{ id: string }>(
      `INSERT INTO sellers.sellers (slug, name, description_fr, description_ar, status,
         legal_name, register_kind, register_number, tax_id, legal_address, contact_phone, contact_email,
         phone_1)
       VALUES ($1, $2, $3, $4, 'PENDING_REVIEW', $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [
        slug,
        input.storeName.trim(),
        input.descriptionFr.trim(),
        input.descriptionAr.trim(),
        input.legal?.legalName ?? null,
        input.legal?.registerKind ?? null,
        input.legal?.registerNumber ?? null,
        input.legal?.taxId ?? null,
        input.legal?.address ?? null,
        input.legal?.phone ?? null,
        input.legal?.email ?? null,
        input.phone ?? null,
      ],
    );
    const sellerId = seller.rows[0]?.id;
    if (sellerId === undefined) throw new Error('Seller was not created');
    await this.assignRole(client, userId, 'SELLER_OWNER', sellerId, 'Seller self-registration');
    // Every new shop comes with its client account (owner, 2026-12-21): the same sign-in can
    // shop at once. An account that already shops keeps its client space.
    await client.query(
      `INSERT INTO identity.user_role_assignments
         (user_id, role_id, actor_type, scope_type, granted_reason)
       SELECT $1, r.id, r.actor_type, r.assignment_scope_type, 'Client account opened with the shop'
       FROM identity.roles r WHERE r.code = 'CUSTOMER' AND r.status = 'ACTIVE' AND r.is_system
       ON CONFLICT DO NOTHING`,
      [userId],
    );
    await audit(client, {
      actorType: 'anonymous',
      actorId: null,
      action: 'identity.seller_registered',
      outcome: 'SUCCEEDED',
      entityType: 'seller',
      entityId: sellerId,
      correlationId: context.correlationId,
      after: { slug, status: 'PENDING_REVIEW' },
    });
  }

  /** Operator-only bootstrap (CLI); there is no public staff registration. */
  public async createStaff(email: string, password: string): Promise<RegistrationResult> {
    const passwordHash = await hashPassword(password);
    try {
      return await inTransaction(this.pool, async (client) => {
        const userId = await this.createUser(client, email, passwordHash, 'fr');
        // The operator's command creates administrators; staff members are invited by them.
        await this.assignRole(
          client,
          userId,
          'PLATFORM_ADMIN',
          null,
          'Operator-created administrator',
        );
        await audit(client, {
          actorType: 'anonymous',
          actorId: null,
          action: 'identity.admin_created',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: randomUUID(),
        });
        return { status: 'CREATED', userId } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  /**
   * Signs in to one space of the account: `space` names it (the shop asks for `customer`, which
   * any account may open); without it, an account with a single space opens that one, and one
   * with several answers SPACE_REQUIRED. Seller and staff spaces need the authenticator code.
   */
  /**
   * Operator command on an existing account: adds the administrator role once the account's own
   * password is given (so the role lands on the intended account). The account keeps its other
   * spaces (shop, seller) and chooses one at sign-in.
   */
  public async grantAdministrator(
    email: string,
    password: string,
  ): Promise<'GRANTED' | 'ALREADY' | 'NOT_FOUND' | 'WRONG_PASSWORD'> {
    const found = await this.pool.query<{ user_id: string; password_hash: string }>(
      `SELECT c.user_id, c.password_hash FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id AND u.status = 'ACTIVE'
       WHERE c.email = $1`,
      [email],
    );
    const row = found.rows[0];
    if (row === undefined) return 'NOT_FOUND';
    if (!(await verifyPassword(password, row.password_hash))) return 'WRONG_PASSWORD';
    return inTransaction(this.pool, async (client) => {
      const added = await client.query(
        `INSERT INTO identity.user_role_assignments
           (user_id, role_id, actor_type, scope_type, granted_reason)
         SELECT $1, r.id, r.actor_type, r.assignment_scope_type, 'Operator: existing account made administrator'
         FROM identity.roles r WHERE r.code = 'PLATFORM_ADMIN' AND r.status = 'ACTIVE' AND r.is_system
         ON CONFLICT DO NOTHING`,
        [row.user_id],
      );
      if (added.rowCount !== 1) return 'ALREADY';
      await audit(client, {
        actorType: 'anonymous',
        actorId: null,
        action: 'identity.admin_granted',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: row.user_id,
        correlationId: randomUUID(),
      });
      return 'GRANTED';
    });
  }

  public async login(
    input: {
      email: string;
      password: string;
      totpCode?: string | undefined;
      space?: LoginSpace | undefined;
    },
    context: AuditContext,
  ): Promise<LoginResult> {
    const found = await this.pool.query<
      Omit<AssignmentRow, 'actor_type' | 'scope_type' | 'scope_id'> & {
        assignments: Pick<AssignmentRow, 'actor_type' | 'scope_type' | 'scope_id'>[];
        lock_seconds: number | null;
      }
    >(
      `SELECT c.user_id, c.password_hash, c.failed_attempts,
         (c.locked_until IS NOT NULL AND c.locked_until > clock_timestamp()) AS locked,
         GREATEST(1, ceil(extract(epoch FROM c.locked_until - clock_timestamp())))::int
           AS lock_seconds,
         u.status AS user_status, u.session_epoch,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('actor_type', a.actor_type,
             'scope_type', a.scope_type, 'scope_id', a.scope_id) ORDER BY a.valid_from)
           FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id
           WHERE a.user_id = c.user_id AND a.revoked_at IS NULL AND r.is_system
             AND r.status = 'ACTIVE' AND a.valid_from <= clock_timestamp()
             AND (a.valid_until IS NULL OR a.valid_until > clock_timestamp())
         ), '[]'::jsonb) AS assignments
       FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id
       WHERE c.email = $1`,
      [input.email],
    );
    const account = found.rows[0];
    if (account === undefined) {
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      return { status: 'INVALID_CREDENTIALS' };
    }
    const assignments = account.assignments.filter((a) => LOGIN_SPACES.includes(a.actor_type));
    const passwordOk = await verifyPassword(input.password, account.password_hash);
    if (account.locked && passwordOk && account.user_status === 'ACTIVE' && assignments.length > 0)
      return { status: 'LOCKED', retryAfterSeconds: account.lock_seconds ?? LOCKOUT_MINUTES * 60 };
    if (
      account.locked ||
      account.user_status !== 'ACTIVE' ||
      assignments.length === 0 ||
      !passwordOk
    ) {
      if (!passwordOk && !account.locked) await this.recordFailure(account.user_id, context);
      return { status: 'INVALID_CREDENTIALS' };
    }
    const spaces = [...new Set(assignments.map((a) => a.actor_type as LoginSpace))];
    if (input.space === undefined && spaces.length > 1) return { status: 'SPACE_REQUIRED', spaces };
    const chosen =
      input.space === undefined
        ? assignments[0]
        : assignments.find((a) => a.actor_type === input.space);
    // Any account may shop: the customer space is opened on first use.
    const openCustomer = chosen === undefined && input.space === 'customer';
    if (chosen === undefined && !openCustomer) return { status: 'SPACE_UNAVAILABLE', spaces };
    const row: AssignmentRow = {
      ...account,
      ...(chosen ?? { actor_type: 'customer', scope_type: 'GLOBAL', scope_id: null }),
    };
    // A client connecting gets the orders placed without signing in with its e-mail or mobile.
    if (row.actor_type === 'customer') await this.adoptGuestOrders(row.user_id);

    const workSpace = row.actor_type === 'seller_user' || row.actor_type === 'staff';
    const needsMfa = workSpace && this.mfaRequired;
    let mfaStep: number | null = null;
    if (needsMfa) {
      const key = this.requireKey();
      const factor = await this.pool.query<{
        secret_ciphertext: Buffer;
        confirmed_at: Date | null;
        last_used_step: string | null;
      }>(
        'SELECT secret_ciphertext, confirmed_at, last_used_step FROM identity.totp_factors WHERE user_id = $1',
        [row.user_id],
      );
      let current = factor.rows[0];
      if (current === undefined) {
        const sealed = sealSecret(key, generateTotpSecret());
        await this.pool.query(
          `INSERT INTO identity.totp_factors (user_id, secret_ciphertext) VALUES ($1, $2)
           ON CONFLICT (user_id) DO NOTHING`,
          [row.user_id, sealed],
        );
        const reread = await this.pool.query<{
          secret_ciphertext: Buffer;
          confirmed_at: Date | null;
          last_used_step: string | null;
        }>(
          'SELECT secret_ciphertext, confirmed_at, last_used_step FROM identity.totp_factors WHERE user_id = $1',
          [row.user_id],
        );
        current = reread.rows[0];
        if (current === undefined) throw new Error('TOTP factor was not stored');
      }
      const secret = openSecret(key, current.secret_ciphertext);
      if (input.totpCode === undefined || input.totpCode === '') {
        if (current.confirmed_at !== null) return { status: 'MFA_REQUIRED' };
        return {
          status: 'MFA_ENROLLMENT_REQUIRED',
          secret: base32Encode(secret),
          otpauthUri: otpauthUri(secret, input.email),
        };
      }
      const lastStep = current.last_used_step === null ? null : Number(current.last_used_step);
      mfaStep = verifyTotp(secret, input.totpCode, this.now(), lastStep);
      if (mfaStep === null) {
        await this.recordFailure(row.user_id, context);
        return { status: 'INVALID_CREDENTIALS' };
      }
    }

    const session = await inTransaction(this.pool, async (client) => {
      if (mfaStep !== null) {
        // Compare-and-set on the step prevents a concurrent replay of the same code.
        const used = await client.query(
          `UPDATE identity.totp_factors
           SET last_used_step = $2, confirmed_at = COALESCE(confirmed_at, clock_timestamp())
           WHERE user_id = $1 AND (last_used_step IS NULL OR last_used_step < $2)`,
          [row.user_id, mfaStep],
        );
        if (used.rowCount !== 1) return null;
      }
      await client.query(
        `UPDATE identity.password_credentials
         SET failed_attempts = 0, locked_until = NULL, updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [row.user_id],
      );
      if (openCustomer)
        await client.query(
          `INSERT INTO identity.user_role_assignments
             (user_id, role_id, actor_type, scope_type, granted_reason)
           SELECT $1, r.id, r.actor_type, r.assignment_scope_type, 'Shopping with an existing account'
           FROM identity.roles r WHERE r.code = 'CUSTOMER' AND r.status = 'ACTIVE' AND r.is_system
           ON CONFLICT DO NOTHING`,
          [row.user_id],
        );
      const issued = await this.issueSession(
        client,
        row,
        mfaStep !== null || (workSpace && !this.mfaRequired),
      );
      await audit(client, {
        actorType: row.actor_type,
        actorId: row.user_id,
        action: 'identity.login',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: row.user_id,
        correlationId: context.correlationId,
      });
      return issued;
    });
    if (session === null) return { status: 'INVALID_CREDENTIALS' };
    return {
      status: 'AUTHENTICATED',
      ...session,
      spaces: openCustomer ? [...spaces, 'customer'] : spaces,
    };
  }

  private async recordFailure(
    userId: string,
    context: AuditContext,
    action = 'identity.login',
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query(
        `UPDATE identity.password_credentials
         SET failed_attempts = CASE WHEN failed_attempts + 1 >= $2 THEN 0 ELSE failed_attempts + 1 END,
             locked_until = CASE WHEN failed_attempts + 1 >= $2
               THEN clock_timestamp() + make_interval(mins => $3) ELSE locked_until END,
             updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [userId, MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES],
      );
      await audit(client, {
        actorType: 'anonymous',
        actorId: null,
        action,
        outcome: 'DENIED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
    });
  }

  private async issueSession(
    client: PoolClient,
    row: AssignmentRow,
    mfa: boolean,
  ): Promise<IssuedSession> {
    const clock = await client.query<{ issued_at: Date; expires_at: Date }>(
      `SELECT now AS issued_at, now + $1::interval AS expires_at
       FROM (SELECT date_trunc('milliseconds', clock_timestamp()) AS now) t`,
      [SESSION_LIFETIME[row.actor_type]],
    );
    const time = clock.rows[0];
    if (time === undefined) throw new Error('Session clock unavailable');
    const accessToken = `${SESSION_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
    const familyId = randomUUID();
    await client.query(
      `INSERT INTO identity.session_families
         (id, user_id, issued_session_epoch, actor_type, scope_type, scope_id, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        familyId,
        row.user_id,
        row.session_epoch,
        row.actor_type,
        row.scope_type,
        row.scope_id,
        time.issued_at,
        time.expires_at,
      ],
    );
    await client.query(
      `INSERT INTO identity.sessions
         (id, user_id, family_id, token_hash, assurance_level, issued_at, expires_at,
          mfa_completed_at, issued_session_epoch, actor_type, scope_type, scope_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        randomUUID(),
        row.user_id,
        familyId,
        tokenHash(accessToken),
        mfa ? 'MFA' : 'PRIMARY',
        time.issued_at,
        time.expires_at,
        mfa ? time.issued_at : null,
        row.session_epoch,
        row.actor_type,
        row.scope_type,
        row.scope_id,
      ],
    );
    return { accessToken, expiresAt: time.expires_at.toISOString(), actorType: row.actor_type };
  }

  /**
   * Stay signed in (owner, 2026-12-18): a client or shop session used again at least a day after
   * it was issued is swapped for a fresh 30-day one. Lifetimes stay immutable (migration 000003):
   * the new sign-in replaces the old one, which is revoked, and phone notifications follow it.
   * Null when the session is too recent, not renewable (staff) or no longer valid.
   */
  /**
   * « Changer d'espace » (owner, 2026-12-18): a signed-in user opens another of their spaces
   * (client, shop, Atlas DZ team) without signing out. A shop or the team needs the two-step
   * code unless this sign-in already gave one. The old sign-in ends; the phone's notifications
   * follow the new one. Null when the current sign-in is no longer valid.
   */
  public async switchSpace(
    sessionId: string,
    userId: string,
    input: { space: LoginSpace; totpCode?: string | undefined },
    context: AuditContext,
  ): Promise<
    | ({ readonly status: 'AUTHENTICATED'; readonly spaces: readonly LoginSpace[] } & IssuedSession)
    | { readonly status: 'MFA_REQUIRED' }
    | { readonly status: 'CODE_INVALID' }
    | { readonly status: 'SPACE_UNAVAILABLE'; readonly spaces: readonly LoginSpace[] }
    | null
  > {
    const current = await this.pool.query<{
      family_id: string;
      assurance_level: 'PRIMARY' | 'MFA';
      session_epoch: string;
      assignments: Pick<AssignmentRow, 'actor_type' | 'scope_type' | 'scope_id'>[];
    }>(
      `SELECT s.family_id, s.assurance_level, u.session_epoch,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('actor_type', a.actor_type,
             'scope_type', a.scope_type, 'scope_id', a.scope_id) ORDER BY a.valid_from)
           FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id
           WHERE a.user_id = u.id AND a.revoked_at IS NULL AND r.is_system
             AND r.status = 'ACTIVE' AND a.valid_from <= clock_timestamp()
             AND (a.valid_until IS NULL OR a.valid_until > clock_timestamp())
         ), '[]'::jsonb) AS assignments
       FROM identity.sessions s
       JOIN identity.users u ON u.id = s.user_id AND u.status = 'ACTIVE'
       JOIN identity.session_families f ON f.id = s.family_id AND f.revoked_at IS NULL
       WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.rotated_at IS NULL
         AND s.expires_at > clock_timestamp() AND s.issued_session_epoch = u.session_epoch`,
      [sessionId, userId],
    );
    const old = current.rows[0];
    if (old === undefined) return null;
    const assignments = old.assignments.filter((a) => LOGIN_SPACES.includes(a.actor_type));
    const spaces = [...new Set(assignments.map((a) => a.actor_type as LoginSpace))];
    const chosen = assignments.find((a) => a.actor_type === input.space);
    const openCustomer = chosen === undefined && input.space === 'customer';
    if (chosen === undefined && !openCustomer) return { status: 'SPACE_UNAVAILABLE', spaces };
    const row: AssignmentRow = {
      user_id: userId,
      password_hash: '',
      failed_attempts: 0,
      locked: false,
      user_status: 'ACTIVE',
      session_epoch: old.session_epoch,
      ...(chosen ?? { actor_type: 'customer', scope_type: 'GLOBAL', scope_id: null }),
    };
    const workSpace = row.actor_type === 'seller_user' || row.actor_type === 'staff';
    let mfaStep: number | null = null;
    if (workSpace && this.mfaRequired && old.assurance_level !== 'MFA') {
      const factor = await this.pool.query<{
        secret_ciphertext: Buffer;
        confirmed_at: Date | null;
        last_used_step: string | null;
      }>(
        'SELECT secret_ciphertext, confirmed_at, last_used_step FROM identity.totp_factors WHERE user_id = $1',
        [userId],
      );
      const stored = factor.rows[0];
      // The code is set up at a full sign-in to that space, never here.
      if (stored === undefined || stored.confirmed_at === null)
        return { status: 'SPACE_UNAVAILABLE', spaces };
      if (input.totpCode === undefined || input.totpCode === '') return { status: 'MFA_REQUIRED' };
      const secret = openSecret(this.requireKey(), stored.secret_ciphertext);
      const lastStep = stored.last_used_step === null ? null : Number(stored.last_used_step);
      mfaStep = verifyTotp(secret, input.totpCode, this.now(), lastStep);
      if (mfaStep === null) {
        await this.recordFailure(userId, context);
        return { status: 'CODE_INVALID' };
      }
    }
    const issued = await inTransaction(this.pool, async (client) => {
      const locked = await client.query(
        `SELECT 1 FROM identity.session_families WHERE id = $1 AND revoked_at IS NULL FOR UPDATE`,
        [old.family_id],
      );
      if (locked.rowCount !== 1) return null;
      if (mfaStep !== null) {
        const used = await client.query(
          `UPDATE identity.totp_factors SET last_used_step = $2
           WHERE user_id = $1 AND (last_used_step IS NULL OR last_used_step < $2)`,
          [userId, mfaStep],
        );
        if (used.rowCount !== 1) return 'CODE_INVALID' as const;
      }
      if (openCustomer)
        await client.query(
          `INSERT INTO identity.user_role_assignments
             (user_id, role_id, actor_type, scope_type, granted_reason)
           SELECT $1, r.id, r.actor_type, r.assignment_scope_type, 'Shopping with an existing account'
           FROM identity.roles r WHERE r.code = 'CUSTOMER' AND r.status = 'ACTIVE' AND r.is_system
           ON CONFLICT DO NOTHING`,
          [userId],
        );
      const session = await this.issueSession(
        client,
        row,
        mfaStep !== null || old.assurance_level === 'MFA' || (workSpace && !this.mfaRequired),
      );
      const fresh = await client.query<{ family_id: string }>(
        'SELECT family_id FROM identity.sessions WHERE token_hash = $1',
        [tokenHash(session.accessToken)],
      );
      const newFamily = fresh.rows[0]?.family_id;
      if (newFamily === undefined) throw new Error('Switched session was not stored');
      await client.query(
        'UPDATE identity.push_devices SET session_family_id = $1 WHERE session_family_id = $2',
        [newFamily, old.family_id],
      );
      const at = (await client.query<{ t: Date }>('SELECT clock_timestamp() AS t')).rows[0]?.t;
      await client.query(
        `UPDATE identity.session_families SET revoked_at = $2, revoked_reason = 'Space switched'
         WHERE id = $1 AND revoked_at IS NULL`,
        [old.family_id, at],
      );
      await client.query(
        `UPDATE identity.sessions SET revoked_at = $2, revoked_reason = 'Space switched'
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [old.family_id, at],
      );
      await audit(client, {
        actorType: row.actor_type,
        actorId: userId,
        action: 'identity.space_switched',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
      return session;
    });
    if (issued === null) return null;
    if (issued === 'CODE_INVALID') return { status: 'CODE_INVALID' };
    return {
      status: 'AUTHENTICATED',
      ...issued,
      spaces: openCustomer ? [...spaces, 'customer'] : spaces,
    };
  }

  public async renewSession(sessionId: string, userId: string): Promise<IssuedSession | null> {
    return inTransaction(this.pool, async (client) => {
      const found = await client.query<
        Pick<
          AssignmentRow,
          'user_id' | 'actor_type' | 'scope_type' | 'scope_id' | 'session_epoch'
        > & {
          family_id: string;
          assurance_level: 'PRIMARY' | 'MFA';
        }
      >(
        `SELECT s.user_id, s.family_id, s.actor_type, s.scope_type, s.scope_id,
           s.assurance_level, u.session_epoch
         FROM identity.sessions s
         JOIN identity.users u ON u.id = s.user_id AND u.status = 'ACTIVE'
         JOIN identity.session_families f ON f.id = s.family_id AND f.revoked_at IS NULL
         WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.rotated_at IS NULL
           AND s.expires_at > clock_timestamp()
           AND s.issued_at < clock_timestamp() - interval '1 day'
           AND s.issued_session_epoch = u.session_epoch
           AND s.actor_type IN ('customer', 'seller_user')
         FOR UPDATE OF s, f`,
        [sessionId, userId],
      );
      const old = found.rows[0];
      if (old === undefined) return null;
      const issued = await this.issueSession(
        client,
        {
          ...old,
          password_hash: '',
          failed_attempts: 0,
          locked: false,
          user_status: 'ACTIVE',
        },
        old.assurance_level === 'MFA',
      );
      const fresh = await client.query<{ family_id: string }>(
        'SELECT family_id FROM identity.sessions WHERE token_hash = $1',
        [tokenHash(issued.accessToken)],
      );
      const newFamily = fresh.rows[0]?.family_id;
      if (newFamily === undefined) throw new Error('Renewed session was not stored');
      await client.query(
        'UPDATE identity.push_devices SET session_family_id = $1 WHERE session_family_id = $2',
        [newFamily, old.family_id],
      );
      const at = (await client.query<{ t: Date }>('SELECT clock_timestamp() AS t')).rows[0]?.t;
      await client.query(
        `UPDATE identity.session_families SET revoked_at = $2, revoked_reason = 'Renewed'
         WHERE id = $1 AND revoked_at IS NULL`,
        [old.family_id, at],
      );
      await client.query(
        `UPDATE identity.sessions SET revoked_at = $2, revoked_reason = 'Renewed'
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [old.family_id, at],
      );
      return issued;
    });
  }

  public readonly credentialVerifier: AccessCredentialVerifierPort = {
    verify: async (rawCredential: string): Promise<CredentialVerificationResult> => {
      const rejected = { ok: false, code: 'CREDENTIAL_REJECTED' } as const;
      if (!rawCredential.startsWith(SESSION_TOKEN_PREFIX)) return rejected;
      const secret = rawCredential.slice(SESSION_TOKEN_PREFIX.length);
      if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) return rejected;
      try {
        const result = await this.pool.query<{
          id: string;
          user_id: string;
          family_id: string;
          issued_session_epoch: string;
          actor_type: ActorType;
          scope_type: 'GLOBAL' | 'SELLER';
          scope_id: string | null;
          assurance_level: 'PRIMARY' | 'MFA';
          issued_at: Date;
          expires_at: Date;
        }>(
          `SELECT s.id, s.user_id, s.family_id, s.issued_session_epoch, s.actor_type,
             s.scope_type, s.scope_id, s.assurance_level, s.issued_at, s.expires_at
           FROM identity.sessions s
           JOIN identity.password_credentials c ON c.user_id = s.user_id
           WHERE s.token_hash = $1 AND s.device_hash IS NULL
             AND s.revoked_at IS NULL AND s.rotated_at IS NULL
             AND s.expires_at > clock_timestamp()`,
          [tokenHash(rawCredential)],
        );
        const row = result.rows[0];
        if (result.rows.length !== 1 || row === undefined) return rejected;
        const epoch = Number(row.issued_session_epoch);
        if (!Number.isSafeInteger(epoch) || epoch < 1) return rejected;
        // The principal resolver re-validates user status, epoch, family, assignments and MFA.
        const claims: VerifiedAccessClaims = {
          tokenId: `session:${row.id}`,
          userId: row.user_id,
          sessionId: row.id,
          sessionFamilyId: row.family_id,
          sessionEpoch: epoch,
          actorType: row.actor_type,
          scope:
            row.scope_type === 'SELLER' && row.scope_id !== null
              ? { type: 'SELLER', id: row.scope_id }
              : { type: 'GLOBAL' },
          assuranceLevel: row.assurance_level,
          issuedAt: row.issued_at,
          expiresAt: row.expires_at,
        };
        return { ok: true, claims };
      } catch {
        // The database could not be asked (e.g. no free connection): the session may well be
        // valid, so this is not « signed out » — the app keeps the session and can retry.
        throw new SafeApplicationError('SERVICE_UNAVAILABLE');
      }
    },
  };

  public async listPendingSellers(): Promise<readonly SellerApplication[]> {
    const result = await this.pool.query<{
      id: string;
      slug: string;
      name: string;
      description_fr: string;
      description_ar: string;
      email: string;
      created_at: Date;
      legal: SellerLegal | null;
    }>(
      `SELECT s.id, s.slug, s.name, s.description_fr, s.description_ar, s.created_at,
         COALESCE(c.email, '') AS email, ${LEGAL_JSON('s')} AS legal
       FROM sellers.sellers s
       LEFT JOIN LATERAL (
         SELECT pc.email FROM identity.user_role_assignments a
         JOIN identity.password_credentials pc ON pc.user_id = a.user_id
         WHERE a.scope_type = 'SELLER' AND a.scope_id = s.id AND a.revoked_at IS NULL
         ORDER BY a.valid_from LIMIT 1
       ) c ON true
       WHERE s.status = 'PENDING_REVIEW' AND NOT s.is_synthetic
       ORDER BY s.created_at, s.id LIMIT 100`,
    );
    return result.rows.map((row) => ({
      sellerId: row.id,
      slug: row.slug,
      name: row.name,
      descriptionFr: row.description_fr,
      descriptionAr: row.description_ar,
      email: row.email,
      createdAt: row.created_at.toISOString(),
      legal: row.legal,
    }));
  }

  public async reviewSeller(
    input: {
      sellerId: string;
      decision: 'APPROVE' | 'REJECT';
      reason: string | null;
      staffUserId: string;
      /** Approval only: staff saw the register extract and the tax (NIF) document. */
      checks?: { register: true; taxId: true };
      /** Whether approval needs the complete legal identity (the switch; default yes). */
      legalRequired?: boolean;
    },
    context: AuditContext,
  ): Promise<'UPDATED' | 'CONFLICT' | 'LEGAL_MISSING' | 'PROFILE_MISSING'> {
    return inTransaction(this.pool, async (client) => {
      const status = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      if (input.decision === 'APPROVE' && input.legalRequired !== false) {
        // Law 18-05: a seller goes live only with its complete legal identity on file.
        const legal = await client.query<{ complete: boolean }>(
          `SELECT (legal_name IS NOT NULL AND register_kind IS NOT NULL AND register_number IS NOT NULL
             AND tax_id IS NOT NULL AND legal_address IS NOT NULL AND contact_phone IS NOT NULL
             AND contact_email IS NOT NULL) AS complete
           FROM sellers.sellers WHERE id = $1 AND status = 'PENDING_REVIEW' FOR UPDATE`,
          [input.sellerId],
        );
        if (legal.rows[0] === undefined) return 'CONFLICT';
        if (!legal.rows[0].complete) return 'LEGAL_MISSING';
      }
      if (input.decision === 'APPROVE') {
        // Short sign-up (2026-12-11): the shop's presentation is written before it goes live.
        const described = await client.query<{ ok: boolean }>(
          `SELECT char_length(btrim(description_fr)) >= $2
             AND char_length(btrim(description_ar)) >= $2 AS ok
           FROM sellers.sellers WHERE id = $1 AND status = 'PENDING_REVIEW'`,
          [input.sellerId, ONBOARDING_SHOP_DESCRIPTION_MIN],
        );
        if (described.rows[0] === undefined) return 'CONFLICT';
        if (!described.rows[0].ok) return 'PROFILE_MISSING';
      }
      const updated = await client.query<{ row_version: number }>(
        `UPDATE sellers.sellers
         SET status = $2, review_reason = $3, reviewed_by = $4, reviewed_at = clock_timestamp(),
             row_version = row_version + 1
         WHERE id = $1 AND status = 'PENDING_REVIEW' AND NOT is_synthetic
         RETURNING row_version`,
        [input.sellerId, status, input.reason, input.staffUserId],
      );
      if (updated.rowCount !== 1) return 'CONFLICT';
      // The approval checks are the register and NIF check: record what was checked, for the
      // verified badge (migration 000056).
      if (input.checks)
        await client.query(
          `INSERT INTO sellers.legal_verifications
             (seller_id, legal_name, register_kind, register_number, tax_id, verified_by)
           SELECT id, legal_name, register_kind, register_number, tax_id, $2
           FROM sellers.sellers WHERE id = $1
           ON CONFLICT (seller_id) DO UPDATE SET legal_name = EXCLUDED.legal_name,
             register_kind = EXCLUDED.register_kind, register_number = EXCLUDED.register_number,
             tax_id = EXCLUDED.tax_id, verified_by = EXCLUDED.verified_by,
             verified_at = clock_timestamp()`,
          [input.sellerId, input.staffUserId],
        );
      await audit(client, {
        actorType: 'staff',
        actorId: input.staffUserId,
        action: 'seller.reviewed',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: input.sellerId,
        correlationId: context.correlationId,
        after: { status, reason: input.reason, ...(input.checks ? { checks: input.checks } : {}) },
      });
      return 'UPDATED';
    });
  }

  /** The shop's own WhatsApp (digits with 213), or null (owner, 2026-12-11). */
  public async sellerWhatsapp(sellerId: string): Promise<string | null> {
    const result = await this.pool.query<{ whatsapp_phone: string | null }>(
      'SELECT whatsapp_phone FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return result.rows[0]?.whatsapp_phone ?? null;
  }

  public async setSellerWhatsapp(
    sellerId: string,
    phone: string | null,
    context: { actorUserId: string; correlationId: string; actorType?: 'seller_user' | 'staff' },
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query('UPDATE sellers.sellers SET whatsapp_phone = $2 WHERE id = $1', [
        sellerId,
        phone,
      ]);
      await audit(client, {
        actorType: context.actorType ?? 'seller_user',
        actorId: context.actorUserId,
        action: 'seller.whatsapp_set',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
      });
    });
  }

  /** The shop's social account names (owner, 2026-12-22), null when not filled in. */
  public async sellerSocials(sellerId: string): Promise<SellerSocials> {
    const result = await this.pool.query<SellerSocials>(
      'SELECT instagram, facebook, tiktok FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    const row = result.rows[0];
    return {
      instagram: row?.instagram ?? null,
      facebook: row?.facebook ?? null,
      tiktok: row?.tiktok ?? null,
    };
  }

  public async setSellerSocials(
    sellerId: string,
    socials: SellerSocials,
    context: { actorUserId: string; correlationId: string },
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query(
        'UPDATE sellers.sellers SET instagram = $2, facebook = $3, tiktok = $4 WHERE id = $1',
        [sellerId, socials.instagram, socials.facebook, socials.tiktok],
      );
      await audit(client, {
        actorType: 'seller_user',
        actorId: context.actorUserId,
        action: 'seller.socials_set',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
      });
    });
  }

  /** The shop's phone numbers (owner, 2026-12-12): the first, and an optional second. */
  public async sellerPhones(
    sellerId: string,
  ): Promise<{ phone1: string | null; phone2: string | null }> {
    const result = await this.pool.query<{ phone_1: string | null; phone_2: string | null }>(
      'SELECT phone_1, phone_2 FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return { phone1: result.rows[0]?.phone_1 ?? null, phone2: result.rows[0]?.phone_2 ?? null };
  }

  public async setSellerPhones(
    sellerId: string,
    phones: { phone1: string; phone2: string | null },
    context: { actorUserId: string; correlationId: string; actorType?: 'seller_user' | 'staff' },
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query('UPDATE sellers.sellers SET phone_1 = $2, phone_2 = $3 WHERE id = $1', [
        sellerId,
        phones.phone1,
        phones.phone2,
      ]);
      await audit(client, {
        actorType: context.actorType ?? 'seller_user',
        actorId: context.actorUserId,
        action: 'seller.phones_set',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
      });
    });
  }

  /** The shop's public address on the shop website (/store/<slug>). */
  public async sellerSlug(sellerId: string): Promise<string | null> {
    const result = await this.pool.query<{ slug: string }>(
      'SELECT slug FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return result.rows[0]?.slug ?? null;
  }

  public async sellerStatus(sellerId: string): Promise<string | null> {
    const result = await this.pool.query<{ status: string }>(
      'SELECT status FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return result.rows[0]?.status ?? null;
  }

  /** The seller's declared legal identity, or null while incomplete. */
  public async sellerLegal(sellerId: string): Promise<SellerLegal | null> {
    const result = await this.pool.query<{ legal: SellerLegal | null }>(
      `SELECT ${LEGAL_JSON('s')} AS legal FROM sellers.sellers s WHERE s.id = $1`,
      [sellerId],
    );
    return result.rows[0]?.legal ?? null;
  }

  /** The staff register + NIF check (verified badge), and whether it still matches. */
  public async sellerVerification(
    sellerId: string,
  ): Promise<{ verifiedAt: string; current: boolean } | null> {
    const result = await this.pool.query<{ verified_at: Date; current: boolean | null }>(
      `SELECT v.verified_at, (v.legal_name = s.legal_name AND v.register_kind = s.register_kind
         AND v.register_number = s.register_number AND v.tax_id = s.tax_id) AS current
       FROM sellers.legal_verifications v JOIN sellers.sellers s ON s.id = v.seller_id
       WHERE v.seller_id = $1`,
      [sellerId],
    );
    const row = result.rows[0];
    return row
      ? { verifiedAt: row.verified_at.toISOString(), current: row.current === true }
      : null;
  }

  /** Updates the legal identity shown to buyers; audited with the previous values. */
  public async setSellerLegal(
    sellerId: string,
    legal: SellerLegal,
    context: { actorUserId: string; correlationId: string; actorType?: 'seller_user' | 'staff' },
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      const before = await client.query<{ legal: SellerLegal | null }>(
        `SELECT ${LEGAL_JSON('s')} AS legal FROM sellers.sellers s WHERE s.id = $1 FOR UPDATE`,
        [sellerId],
      );
      await client.query(
        `UPDATE sellers.sellers SET legal_name = $2, register_kind = $3, register_number = $4,
           tax_id = $5, legal_address = $6, contact_phone = $7, contact_email = $8
         WHERE id = $1`,
        [
          sellerId,
          legal.legalName,
          legal.registerKind,
          legal.registerNumber,
          legal.taxId,
          legal.address,
          legal.phone,
          legal.email,
        ],
      );
      await audit(client, {
        actorType: context.actorType ?? 'seller_user',
        actorId: context.actorUserId,
        action: 'seller.legal_updated',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
        after: { before: before.rows[0]?.legal ?? null, after: legal },
      });
    });
  }

  /** End of the seller's holiday, or null when the shop is open (a past date counts as open). */
  /** The user's role in a seller's team: the owner, a team member, or null. */
  public async sellerRole(userId: string, sellerId: string): Promise<'OWNER' | 'STAFF' | null> {
    const result = await this.pool.query<{ code: string }>(
      `SELECT r.code FROM identity.user_role_assignments a
       JOIN identity.roles r ON r.id = a.role_id
       WHERE a.user_id = $1 AND a.scope_type = 'SELLER' AND a.scope_id = $2
         AND a.revoked_at IS NULL
         AND (r.code IN ('SELLER_OWNER', 'SELLER_STAFF', 'SELLER_SUPPORT') OR r.seller_id = $2)
       ORDER BY a.valid_from LIMIT 1`,
      [userId, sellerId],
    );
    const code = result.rows[0]?.code;
    // An Atlas DZ admin acting as the shop sees the shop as its owner does (2026-12-22).
    return code === 'SELLER_OWNER' || code === 'SELLER_SUPPORT'
      ? 'OWNER'
      : code === undefined
        ? null
        : 'STAFF';
  }

  /**
   * « Agir comme cette boutique » (owner, 2026-12-22): an Atlas DZ admin gets the shop owner's
   * rights for one hour (SELLER_SUPPORT, never SELLER_OWNER) and a seller session for that shop.
   * An admin's previous open one is closed first. Null when the shop or the admin is unusable.
   */
  public async startSupportSession(
    staffUserId: string,
    sellerId: string,
    mfa: boolean,
    context: AuditContext,
  ): Promise<{
    readonly accessToken: string;
    readonly endsAt: string;
    readonly closed: readonly SupportSessionClosed[];
  } | null> {
    return inTransaction(this.pool, async (client) => {
      const shop = await client.query(
        "SELECT 1 FROM sellers.sellers WHERE id = $1 AND status <> 'REJECTED'",
        [sellerId],
      );
      const user = await client.query<{ session_epoch: string }>(
        "SELECT session_epoch FROM identity.users WHERE id = $1 AND status = 'ACTIVE'",
        [staffUserId],
      );
      const epoch = user.rows[0]?.session_epoch;
      if (shop.rowCount !== 1 || epoch === undefined) return null;
      const closed = await this.closeSupport(client, 's.staff_user_id = $1', [staffUserId]);
      const granted = await client.query<{ id: string; valid_until: Date }>(
        `INSERT INTO identity.user_role_assignments
           (user_id, role_id, actor_type, scope_type, scope_id, valid_until, granted_by, granted_reason)
         SELECT $1, r.id, r.actor_type, 'SELLER', $2, transaction_timestamp() + interval '1 hour',
                $1, 'Agir comme cette boutique'
         FROM identity.roles r WHERE r.code = 'SELLER_SUPPORT' AND r.status = 'ACTIVE'
         RETURNING id, valid_until`,
        [staffUserId, sellerId],
      );
      const assignment = granted.rows[0];
      if (assignment === undefined) return null;
      const issued = await this.issueSession(
        client,
        {
          user_id: staffUserId,
          password_hash: '',
          failed_attempts: 0,
          locked: false,
          user_status: 'ACTIVE',
          actor_type: 'seller_user',
          scope_type: 'SELLER',
          scope_id: sellerId,
          session_epoch: epoch,
        },
        mfa,
      );
      const session = await client.query<{ id: string }>(
        'SELECT id FROM identity.sessions WHERE token_hash = $1',
        [tokenHash(issued.accessToken)],
      );
      await client.query(
        `INSERT INTO identity.support_sessions
           (staff_user_id, seller_id, assignment_id, session_id, started_at, ends_at)
         VALUES ($1, $2, $3, $4, transaction_timestamp(), $5)`,
        [staffUserId, sellerId, assignment.id, session.rows[0]?.id, assignment.valid_until],
      );
      await audit(client, {
        actorType: 'staff',
        actorId: staffUserId,
        action: 'seller.support_started',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
      });
      return {
        accessToken: issued.accessToken,
        endsAt: assignment.valid_until.toISOString(),
        closed,
      };
    });
  }

  /** « Quitter le mode »: ends the support session this sign-in belongs to. */
  public async endSupportSession(
    sessionId: string,
    context: AuditContext,
  ): Promise<SupportSessionClosed | null> {
    return inTransaction(this.pool, async (client) => {
      const closed = await this.closeSupport(client, 's.session_id = $1', [sessionId]);
      for (const row of closed)
        await audit(client, {
          actorType: 'staff',
          actorId: row.staffUserId,
          action: 'seller.support_ended',
          outcome: 'SUCCEEDED',
          entityType: 'seller',
          entityId: row.sellerId,
          correlationId: context.correlationId,
        });
      return closed[0] ?? null;
    });
  }

  /** Support sessions past their hour (already refused by the API): closed and reported. */
  public async closeExpiredSupportSessions(): Promise<readonly SupportSessionClosed[]> {
    return inTransaction(this.pool, async (client) => {
      const closed = await this.closeSupport(client, 's.ends_at <= clock_timestamp()', []);
      for (const row of closed)
        await audit(client, {
          actorType: 'staff',
          actorId: row.staffUserId,
          action: 'seller.support_ended',
          outcome: 'SUCCEEDED',
          entityType: 'seller',
          entityId: row.sellerId,
          correlationId: randomUUID(),
        });
      return closed;
    });
  }

  private async closeSupport(
    client: PoolClient,
    filter: string,
    params: readonly unknown[],
  ): Promise<SupportSessionClosed[]> {
    const ended = await client.query<{
      id: string;
      staff_user_id: string;
      seller_id: string;
      assignment_id: string;
      session_id: string;
      started_at: Date;
      ended_at: Date;
      email: string | null;
    }>(
      `UPDATE identity.support_sessions s SET ended_at = clock_timestamp()
       WHERE s.ended_at IS NULL AND ${filter}
       RETURNING s.id, s.staff_user_id, s.seller_id, s.assignment_id, s.session_id,
         s.started_at, s.ended_at,
         (SELECT c.email FROM identity.password_credentials c WHERE c.user_id = s.staff_user_id)
           AS email`,
      [...params],
    );
    const result: SupportSessionClosed[] = [];
    for (const row of ended.rows) {
      await client.query(
        `UPDATE identity.user_role_assignments
         SET revoked_at = greatest(clock_timestamp(), valid_from), revoked_by = $2,
             revoke_reason = 'Fin du mode admin'
         WHERE id = $1 AND revoked_at IS NULL`,
        [row.assignment_id, row.staff_user_id],
      );
      await client.query(
        `UPDATE identity.session_families f SET revoked_at = clock_timestamp(),
           revoked_reason = 'Support ended'
         FROM identity.sessions s
         WHERE s.id = $1 AND f.id = s.family_id AND f.revoked_at IS NULL`,
        [row.session_id],
      );
      await client.query(
        `UPDATE identity.sessions SET revoked_at = clock_timestamp(), revoked_reason = 'Support ended'
         WHERE family_id = (SELECT family_id FROM identity.sessions WHERE id = $1)
           AND revoked_at IS NULL`,
        [row.session_id],
      );
      // What the admin did as the shop: audited seller actions during the session.
      const actions = await client.query<{ action: string }>(
        `SELECT action FROM platform.audit_events
         WHERE actor_id = $1 AND actor_type = 'seller_user'
           AND occurred_at >= $2 AND occurred_at <= $3 AND action NOT LIKE 'identity.%'
         ORDER BY occurred_at`,
        [row.staff_user_id, row.started_at, row.ended_at],
      );
      result.push({
        id: row.id,
        staffUserId: row.staff_user_id,
        staffEmail: row.email ?? '',
        sellerId: row.seller_id,
        startedAt: row.started_at.toISOString(),
        endedAt: row.ended_at.toISOString(),
        actions: actions.rows.map((action) => action.action),
      });
    }
    return result;
  }

  /** Owner and team members of a seller; `pending` until the member has set up two-step login. */
  public async listTeam(sellerId: string): Promise<
    readonly {
      userId: string;
      email: string;
      role: 'OWNER' | 'STAFF';
      /** The member's role (custom or the default team role); null for the owner. */
      roleId: string | null;
      roleName: string | null;
      since: string;
      pending: boolean;
    }[]
  > {
    const result = await this.pool.query<{
      user_id: string;
      email: string;
      code: string;
      role_id: string;
      label: string | null;
      since: Date;
      pending: boolean;
    }>(
      `SELECT a.user_id, c.email, r.code, r.id AS role_id, r.label, a.valid_from AS since,
         NOT EXISTS (SELECT 1 FROM identity.totp_factors f
                     WHERE f.user_id = a.user_id AND f.confirmed_at IS NOT NULL) AS pending
       FROM identity.user_role_assignments a
       JOIN identity.roles r ON r.id = a.role_id
       JOIN identity.password_credentials c ON c.user_id = a.user_id
       WHERE a.scope_type = 'SELLER' AND a.scope_id = $1 AND a.revoked_at IS NULL
         AND (r.code IN ('SELLER_OWNER', 'SELLER_STAFF') OR r.seller_id = $1)
       ORDER BY a.valid_from`,
      [sellerId],
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      role: row.code === 'SELLER_OWNER' ? 'OWNER' : 'STAFF',
      roleId: row.code === 'SELLER_OWNER' ? null : row.role_id,
      roleName: row.label,
      since: row.since.toISOString(),
      pending: row.pending,
    }));
  }

  /**
   * Creates a team member account (no usable password yet) for an approved seller and returns
   * a single-use, 7-day link token to choose the password. At most 10 team members.
   */
  public async inviteTeamMember(
    input: { sellerId: string; ownerId: string; email: string; locale: Locale },
    context: AuditContext,
  ): Promise<
    | { status: 'INVITED'; userId: string; setPasswordToken: string }
    | { status: 'CONFLICT' | 'TEAM_FULL' | 'NOT_APPROVED' }
  > {
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    const token = randomBytes(32).toString('base64url');
    try {
      return await inTransaction(this.pool, async (client) => {
        const seller = await client.query<{ status: string }>(
          'SELECT status FROM sellers.sellers WHERE id = $1 FOR UPDATE',
          [input.sellerId],
        );
        if (seller.rows[0]?.status !== 'APPROVED') return { status: 'NOT_APPROVED' } as const;
        const members = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id
           WHERE a.scope_type = 'SELLER' AND a.scope_id = $1 AND a.revoked_at IS NULL
             AND (r.code = 'SELLER_STAFF' OR r.seller_id = $1)`,
          [input.sellerId],
        );
        if ((members.rows[0]?.n ?? 0) >= 10) return { status: 'TEAM_FULL' } as const;
        const userId = await this.createUser(client, input.email, unusable, input.locale);
        const assigned = await client.query(
          `INSERT INTO identity.user_role_assignments
             (user_id, role_id, actor_type, scope_type, scope_id, granted_by, granted_reason)
           SELECT $1, r.id, r.actor_type, r.assignment_scope_type, $2, $3, 'Invited by the seller owner'
           FROM identity.roles r WHERE r.code = 'SELLER_STAFF' AND r.status = 'ACTIVE' AND r.is_system`,
          [userId, input.sellerId, input.ownerId],
        );
        if (assigned.rowCount !== 1) throw new Error('System role SELLER_STAFF is unavailable');
        await client.query(
          `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, clock_timestamp() + interval '7 days')`,
          [userId, tokenHash(token)],
        );
        await audit(client, {
          actorType: 'seller_user',
          actorId: input.ownerId,
          action: 'seller.team_member_invited',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: context.correlationId,
          after: { sellerId: input.sellerId },
        });
        return { status: 'INVITED', userId, setPasswordToken: token } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  /**
   * Removes a team member (never the owner): access ends at once, open links stop working and
   * the member's account (created for this team) is erased, so the address can be invited again.
   */
  public async removeTeamMember(
    sellerId: string,
    ownerId: string,
    memberId: string,
    context: AuditContext,
  ): Promise<boolean> {
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    return inTransaction(this.pool, async (client) => {
      const revoked = await client.query(
        `UPDATE identity.user_role_assignments a
         SET revoked_at = clock_timestamp(), revoked_by = $3, revoke_reason = 'Removed by the seller owner'
         FROM identity.roles r
         WHERE r.id = a.role_id AND (r.code = 'SELLER_STAFF' OR r.seller_id = $2)
           AND a.user_id = $1 AND a.scope_type = 'SELLER' AND a.scope_id = $2
           AND a.revoked_at IS NULL`,
        [memberId, sellerId, ownerId],
      );
      if (revoked.rowCount !== 1) return false;
      await client.query(
        `UPDATE identity.password_credentials
         SET email = 'deleted-' || user_id::text || '@deleted.invalid', password_hash = $2,
             phone_e164 = NULL, phone_verified_at = NULL, email_verified_at = NULL,
             updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [memberId, unusable],
      );
      await client.query('DELETE FROM identity.totp_factors WHERE user_id = $1', [memberId]);
      await client.query('DELETE FROM identity.push_devices WHERE user_id = $1', [memberId]);
      await client.query(
        `UPDATE identity.users
         SET status = 'DISABLED', disabled_at = clock_timestamp(),
             pseudonymized_at = clock_timestamp(), session_epoch = session_epoch + 1,
             row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE id = $1`,
        [memberId],
      );
      await client.query(
        `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
         WHERE user_id = $1 AND used_at IS NULL`,
        [memberId],
      );
      await audit(client, {
        actorType: 'seller_user',
        actorId: ownerId,
        action: 'seller.team_member_removed',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: memberId,
        correlationId: context.correlationId,
        after: { sellerId },
      });
      return true;
    });
  }

  /** The marketplace team: administrators first, then staff members (oldest first). */
  public async listStaff(): Promise<
    readonly {
      userId: string;
      email: string;
      role: 'ADMIN' | 'STAFF';
      /** The member's role (custom or the default staff role); null for administrators. */
      roleId: string | null;
      roleName: string | null;
      since: string;
      /** Signed in once: password chosen and authenticator app enrolled. */
      active: boolean;
    }[]
  > {
    const result = await this.pool.query<{
      user_id: string;
      email: string;
      role: string;
      role_id: string;
      label: string | null;
      since: Date;
      active: boolean;
    }>(
      `SELECT u.id AS user_id, c.email, r.code AS role, r.id AS role_id, r.label,
         a.valid_from AS since,
         EXISTS (SELECT 1 FROM identity.totp_factors t
           WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS active
       FROM identity.user_role_assignments a
       JOIN identity.roles r ON r.id = a.role_id
         AND (r.code = 'PLATFORM_ADMIN' OR (r.code = 'MARKETPLACE_STAFF' OR (r.actor_type = 'staff' AND r.label IS NOT NULL AND NOT r.is_system)))
       JOIN identity.users u ON u.id = a.user_id AND u.status = 'ACTIVE'
       JOIN identity.password_credentials c ON c.user_id = u.id
       WHERE a.revoked_at IS NULL
       ORDER BY r.code = 'PLATFORM_ADMIN' DESC, a.valid_from, u.id
       LIMIT 200`,
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      role: row.role === 'PLATFORM_ADMIN' ? ('ADMIN' as const) : ('STAFF' as const),
      roleId: row.role === 'PLATFORM_ADMIN' ? null : row.role_id,
      roleName: row.label,
      since: row.since.toISOString(),
      active: row.active,
    }));
  }

  /**
   * An administrator invites a staff member (approval work only). The account has no usable
   * password: the returned one-time token (7 days) lets the member choose one, then enroll an
   * authenticator app at first sign-in.
   */
  public async inviteStaff(
    input: { adminId: string; email: string; locale: Locale },
    context: AuditContext,
  ): Promise<
    | { status: 'INVITED'; userId: string; setPasswordToken: string; expiresAt: string }
    | { status: 'CONFLICT' | 'TEAM_FULL' }
  > {
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    const token = randomBytes(32).toString('base64url');
    try {
      return await inTransaction(this.pool, async (client) => {
        // Serializes concurrent invitations (the team size check below).
        await client.query("SELECT pg_advisory_xact_lock(hashtext('atlas.staff-invite'))");
        const members = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id AND (r.code = 'MARKETPLACE_STAFF' OR (r.actor_type = 'staff' AND r.label IS NOT NULL AND NOT r.is_system))
           WHERE a.revoked_at IS NULL`,
        );
        if ((members.rows[0]?.n ?? 0) >= 50) return { status: 'TEAM_FULL' } as const;
        const userId = await this.createUser(client, input.email, unusable, input.locale);
        const assigned = await client.query(
          `INSERT INTO identity.user_role_assignments
             (user_id, role_id, actor_type, scope_type, granted_by, granted_reason)
           SELECT $1, r.id, r.actor_type, r.assignment_scope_type, $2, 'Invited by an administrator'
           FROM identity.roles r WHERE r.code = 'MARKETPLACE_STAFF' AND r.status = 'ACTIVE' AND r.is_system`,
          [userId, input.adminId],
        );
        if (assigned.rowCount !== 1)
          throw new Error('System role MARKETPLACE_STAFF is unavailable');
        const expires = await client.query<{ expires_at: Date }>(
          `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, clock_timestamp() + interval '7 days') RETURNING expires_at`,
          [userId, tokenHash(token)],
        );
        await audit(client, {
          actorType: 'staff',
          actorId: input.adminId,
          action: 'staff.member_invited',
          outcome: 'SUCCEEDED',
          entityType: 'user',
          entityId: userId,
          correlationId: context.correlationId,
        });
        return {
          status: 'INVITED',
          userId,
          setPasswordToken: token,
          expiresAt: (expires.rows[0]?.expires_at ?? new Date()).toISOString(),
        } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'CONFLICT' };
      throw error;
    }
  }

  /**
   * Removes a staff member (never an administrator): access ends at once (sessions, open links)
   * and the account, created for this job, is erased so the address can be invited again.
   */
  public async removeStaff(
    adminId: string,
    memberId: string,
    context: AuditContext,
  ): Promise<boolean> {
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    return inTransaction(this.pool, async (client) => {
      const revoked = await client.query(
        `UPDATE identity.user_role_assignments a
         SET revoked_at = clock_timestamp(), revoked_by = $2, revoke_reason = 'Removed by an administrator'
         FROM identity.roles r
         WHERE r.id = a.role_id AND (r.code = 'MARKETPLACE_STAFF' OR (r.actor_type = 'staff' AND r.label IS NOT NULL AND NOT r.is_system)) AND a.user_id = $1
           AND a.revoked_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM identity.user_role_assignments b
             JOIN identity.roles admin ON admin.id = b.role_id AND admin.code = 'PLATFORM_ADMIN'
             WHERE b.user_id = $1 AND b.revoked_at IS NULL)`,
        [memberId, adminId],
      );
      if (revoked.rowCount !== 1) return false;
      await client.query(
        `UPDATE identity.password_credentials
         SET email = 'deleted-' || user_id::text || '@deleted.invalid', password_hash = $2,
             phone_e164 = NULL, phone_verified_at = NULL, email_verified_at = NULL,
             updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [memberId, unusable],
      );
      await client.query('DELETE FROM identity.totp_factors WHERE user_id = $1', [memberId]);
      await client.query('DELETE FROM identity.push_devices WHERE user_id = $1', [memberId]);
      await client.query(
        `UPDATE identity.users
         SET status = 'DISABLED', disabled_at = clock_timestamp(),
             pseudonymized_at = clock_timestamp(), session_epoch = session_epoch + 1,
             row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE id = $1`,
        [memberId],
      );
      await client.query(
        `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
         WHERE user_id = $1 AND used_at IS NULL`,
        [memberId],
      );
      await audit(client, {
        actorType: 'staff',
        actorId: adminId,
        action: 'staff.member_removed',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: memberId,
        correlationId: context.correlationId,
      });
      return true;
    });
  }

  public async sellerLogo(sellerId: string): Promise<string | null> {
    const result = await this.pool.query<{ logo_url: string | null }>(
      'SELECT logo_url FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return result.rows[0]?.logo_url ?? null;
  }

  public async sellerHoliday(sellerId: string): Promise<string | null> {
    const result = await this.pool.query<{ until: Date | null }>(
      `SELECT CASE WHEN holiday_until > now() THEN holiday_until END AS until
       FROM sellers.sellers WHERE id = $1`,
      [sellerId],
    );
    return result.rows[0]?.until?.toISOString() ?? null;
  }

  /** Starts (until a time) or ends (null) the seller's holiday; audited. */
  public async setSellerHoliday(
    sellerId: string,
    until: string | null,
    context: { actorUserId: string; correlationId: string; actorType?: 'seller_user' | 'staff' },
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE sellers.sellers SET holiday_until = $2 WHERE id = $1', [
        sellerId,
        until,
      ]);
      await audit(client, {
        actorType: context.actorType ?? 'seller_user',
        actorId: context.actorUserId,
        action: 'seller.holiday_set',
        outcome: 'SUCCEEDED',
        entityType: 'seller',
        entityId: sellerId,
        correlationId: context.correlationId,
        after: { holidayUntil: until },
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Owner email/locale/name for seller notifications (approval, new orders). */
  public async sellerContacts(
    sellerIds: readonly string[],
  ): Promise<readonly { sellerId: string; email: string; locale: Locale; name: string }[]> {
    if (sellerIds.length === 0) return [];
    const result = await this.pool.query<{
      seller_id: string;
      email: string;
      locale: string;
      name: string;
    }>(
      `SELECT DISTINCT ON (s.id) s.id AS seller_id, c.email, u.preferred_locale AS locale, s.name
       FROM sellers.sellers s
       JOIN identity.user_role_assignments a
         ON a.scope_type = 'SELLER' AND a.scope_id = s.id AND a.revoked_at IS NULL
       JOIN identity.password_credentials c ON c.user_id = a.user_id
       JOIN identity.users u ON u.id = a.user_id AND u.status = 'ACTIVE'
       WHERE s.id = ANY($1::uuid[])
       ORDER BY s.id, a.valid_from`,
      [sellerIds],
    );
    return result.rows.map((row) => ({
      sellerId: row.seller_id,
      email: row.email,
      locale: asLocale(row.locale),
      name: row.name,
    }));
  }

  /**
   * Creates a 30-minute single-use reset token. Returns null for unknown or inactive accounts;
   * callers must respond identically either way.
   */
  public async requestPasswordReset(
    email: string,
    context: AuditContext,
  ): Promise<{ token: string; locale: Locale; actorType: ActorType } | null> {
    const found = await this.pool.query<{ user_id: string; locale: string; actor_type: ActorType }>(
      `SELECT c.user_id, u.preferred_locale AS locale, a.actor_type
       FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id AND u.status = 'ACTIVE'
       JOIN LATERAL (
         SELECT a.actor_type FROM identity.user_role_assignments a
         WHERE a.user_id = c.user_id AND a.revoked_at IS NULL ORDER BY a.valid_from LIMIT 1
       ) a ON true
       WHERE c.email = $1`,
      [email],
    );
    const row = found.rows[0];
    if (row === undefined) return null;
    const token = randomBytes(32).toString('base64url');
    let stored = true;
    await inTransaction(this.pool, async (client) => {
      // At most 5 outstanding requests per hour per account.
      const recent = await client.query<{ count: string }>(
        `SELECT count(*) FROM identity.password_reset_tokens
         WHERE user_id = $1 AND created_at > clock_timestamp() - interval '1 hour'`,
        [row.user_id],
      );
      if (Number(recent.rows[0]?.count ?? 0) >= 5) throw new ResetThrottled();
      await client.query(
        `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, clock_timestamp() + interval '30 minutes')`,
        [row.user_id, tokenHash(token)],
      );
      await audit(client, {
        actorType: 'anonymous',
        actorId: null,
        action: 'identity.password_reset_requested',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: row.user_id,
        correlationId: context.correlationId,
      });
    }).catch((error: unknown) => {
      if (!(error instanceof ResetThrottled)) throw error;
      stored = false;
    });
    if (!stored) return null;
    return { token, locale: asLocale(row.locale), actorType: row.actor_type };
  }

  /** Consumes a reset token, sets the new password and revokes every existing session. */
  public async resetPassword(
    token: string,
    newPassword: string,
    context: AuditContext,
  ): Promise<'RESET' | 'INVALID' | 'WEAK'> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return 'INVALID';
    const passwordHash = await hashPassword(newPassword);
    const weak = new Error('staff password too weak');
    return inTransaction(this.pool, async (client) => {
      const used = await client.query<{ user_id: string }>(
        `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > clock_timestamp()
         RETURNING user_id`,
        [tokenHash(token)],
      );
      const userId = used.rows[0]?.user_id;
      if (userId === undefined) return 'INVALID';
      // Staff keep the stronger rule (10 varied characters); the token stays usable.
      const staff = await client.query<{ email: string }>(
        `SELECT c.email FROM identity.password_credentials c
         WHERE c.user_id = $1 AND EXISTS (SELECT 1 FROM identity.user_role_assignments a
           JOIN identity.roles r ON r.id = a.role_id AND r.actor_type = 'staff'
           WHERE a.user_id = c.user_id AND a.revoked_at IS NULL)`,
        [userId],
      );
      const staffEmail = staff.rows[0]?.email;
      if (staffEmail !== undefined && passwordPolicyViolation(newPassword, staffEmail, true))
        throw weak;
      await client.query(
        // Opening the emailed link proves the inbox: the address counts as confirmed.
        `UPDATE identity.password_credentials
         SET password_hash = $2, failed_attempts = 0, locked_until = NULL,
             email_verified_at = COALESCE(email_verified_at, clock_timestamp()),
             password_changed_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [userId, passwordHash],
      );
      // Invalidate other outstanding tokens and every session (epoch bump).
      await client.query(
        `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
         WHERE user_id = $1 AND used_at IS NULL`,
        [userId],
      );
      // A guest who chose a password from the link has a full account now.
      await client.query(
        `UPDATE identity.users SET guest = false, session_epoch = session_epoch + 1,
           row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE id = $1`,
        [userId],
      );
      await audit(client, {
        actorType: 'anonymous',
        actorId: null,
        action: 'identity.password_reset',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
      return 'RESET' as const;
    }).catch((error: unknown) => {
      if (error === weak) return 'WEAK' as const;
      throw error;
    });
  }

  /**
   * Confirms a signed-in user's current password. Wrong guesses count towards the same lockout as
   * sign-in (5 failures lock it for 15 minutes), so a stolen session cannot brute-force it.
   */
  private async confirmCurrentPassword(
    userId: string,
    password: string,
    context: AuditContext,
    action: string,
  ): Promise<'OK' | 'INVALID_PASSWORD' | 'LOCKED'> {
    const credential = await this.pool.query<{ password_hash: string; locked: boolean }>(
      `SELECT password_hash, (locked_until IS NOT NULL AND locked_until > clock_timestamp()) AS locked
       FROM identity.password_credentials WHERE user_id = $1`,
      [userId],
    );
    const row = credential.rows[0];
    if (row === undefined) return 'INVALID_PASSWORD';
    if (row.locked) return 'LOCKED';
    if (await verifyPassword(password, row.password_hash)) return 'OK';
    await this.recordFailure(userId, context, action);
    return 'INVALID_PASSWORD';
  }

  /**
   * Signed-in password change: the current password must match. Clears lockouts and stores the
   * new hash; the caller signs out the account's other devices. Audited.
   */
  public async changePassword(
    userId: string,
    actorType: ActorType,
    currentPassword: string,
    newPassword: string,
    context: AuditContext,
  ): Promise<'CHANGED' | 'INVALID_PASSWORD' | 'LOCKED'> {
    const confirmed = await this.confirmCurrentPassword(
      userId,
      currentPassword,
      context,
      'identity.password_changed',
    );
    if (confirmed !== 'OK') return confirmed;
    const passwordHash = await hashPassword(newPassword);
    return inTransaction(this.pool, async (client) => {
      await client.query(
        `UPDATE identity.password_credentials
         SET password_hash = $2, failed_attempts = 0, locked_until = NULL,
             password_changed_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [userId, passwordHash],
      );
      // Any reset link still in an inbox stops working.
      await client.query(
        `UPDATE identity.password_reset_tokens SET used_at = clock_timestamp()
         WHERE user_id = $1 AND used_at IS NULL`,
        [userId],
      );
      await audit(client, {
        actorType,
        actorId: userId,
        action: 'identity.password_changed',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
      return 'CHANGED' as const;
    });
  }

  public async emailForUser(userId: string): Promise<{ email: string; locale: Locale } | null> {
    const result = await this.pool.query<{ email: string; locale: string }>(
      `SELECT c.email, u.preferred_locale AS locale
       FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id WHERE c.user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return row ? { email: row.email, locale: asLocale(row.locale) } : null;
  }
  /**
   * Where a customer's order e-mails go: the account's address, or for a guest that gave the
   * e-mail of an existing account (owner, 2026-12-18), that e-mail.
   */
  public async mailAddressForUser(
    userId: string,
  ): Promise<{ email: string; locale: Locale } | null> {
    const result = await this.pool.query<{ email: string; locale: string }>(
      `SELECT coalesce(u.claim_email, c.email) AS email, u.preferred_locale AS locale
       FROM identity.password_credentials c
       JOIN identity.users u ON u.id = c.user_id WHERE c.user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return row ? { email: row.email, locale: asLocale(row.locale) } : null;
  }

  /** Customer contact for a seller order (used for order status emails). */
  public async customerForSellerOrder(
    sellerOrderId: string,
  ): Promise<{ email: string; locale: Locale; orderId: string; sellerName: string } | null> {
    const result = await this.pool.query<{
      email: string;
      locale: string;
      order_id: string;
      seller_name: string;
    }>(
      `SELECT coalesce(u.claim_email, c.email) AS email, u.preferred_locale AS locale,
         o.id AS order_id, so.snapshot->>'sellerName' AS seller_name
       FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       JOIN identity.password_credentials c ON c.user_id = o.customer_id
       JOIN identity.users u ON u.id = o.customer_id AND u.status = 'ACTIVE'
       WHERE so.id = $1`,
      [sellerOrderId],
    );
    const row = result.rows[0];
    return row
      ? {
          email: row.email,
          locale: asLocale(row.locale),
          orderId: row.order_id,
          sellerName: row.seller_name,
        }
      : null;
  }

  public async isEmailVerified(userId: string): Promise<boolean> {
    const result = await this.pool.query<{ verified: boolean }>(
      `SELECT email_verified_at IS NOT NULL AS verified
       FROM identity.password_credentials WHERE user_id = $1`,
      [userId],
    );
    return result.rows[0]?.verified === true;
  }

  /** Issues a 24-hour verification token unless the email is already verified (max 5/hour). */
  public async createEmailVerification(
    userId: string,
  ): Promise<{ token: string; email: string; locale: Locale } | null> {
    const contact = await this.pool.query<{ email: string; locale: string; verified: boolean }>(
      `SELECT c.email, u.preferred_locale AS locale, c.email_verified_at IS NOT NULL AS verified
       FROM identity.password_credentials c JOIN identity.users u ON u.id = c.user_id
       WHERE c.user_id = $1 AND u.status = 'ACTIVE'`,
      [userId],
    );
    const row = contact.rows[0];
    if (row === undefined || row.verified) return null;
    const recent = await this.pool.query<{ count: string }>(
      `SELECT count(*) FROM identity.email_verification_tokens
       WHERE user_id = $1 AND created_at > clock_timestamp() - interval '1 hour'`,
      [userId],
    );
    if (Number(recent.rows[0]?.count ?? 0) >= 5) return null;
    const token = randomBytes(32).toString('base64url');
    await this.pool.query(
      `INSERT INTO identity.email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, clock_timestamp() + interval '24 hours')`,
      [userId, tokenHash(token)],
    );
    return { token, email: row.email, locale: asLocale(row.locale) };
  }

  public async userIdForEmail(email: string): Promise<string | null> {
    const result = await this.pool.query<{ user_id: string }>(
      'SELECT user_id FROM identity.password_credentials WHERE email = $1',
      [email],
    );
    return result.rows[0]?.user_id ?? null;
  }

  public async verifyEmail(token: string, context: AuditContext): Promise<'VERIFIED' | 'INVALID'> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return 'INVALID';
    return inTransaction(this.pool, async (client) => {
      const used = await client.query<{ user_id: string }>(
        `UPDATE identity.email_verification_tokens SET used_at = clock_timestamp()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > clock_timestamp()
         RETURNING user_id`,
        [tokenHash(token)],
      );
      const userId = used.rows[0]?.user_id;
      if (userId === undefined) return 'INVALID';
      await client.query(
        `UPDATE identity.password_credentials
         SET email_verified_at = COALESCE(email_verified_at, clock_timestamp()),
             updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [userId],
      );
      await audit(client, {
        actorType: 'anonymous',
        actorId: null,
        action: 'identity.email_verified',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
      return 'VERIFIED';
    });
  }

  /** Right of access (law 18-07): everything held about a customer, as JSON. */
  public async exportCustomerData(userId: string): Promise<Record<string, unknown> | null> {
    const profile = await this.pool.query<{
      email: string;
      email_verified_at: Date | null;
      phone_e164: string | null;
      locale: string;
      created_at: Date;
    }>(
      `SELECT c.email, c.email_verified_at, c.phone_e164, u.preferred_locale AS locale, u.created_at
       FROM identity.password_credentials c JOIN identity.users u ON u.id = c.user_id
       WHERE c.user_id = $1`,
      [userId],
    );
    const row = profile.rows[0];
    if (row === undefined) return null;
    const orders = await this.pool.query<{ id: string; created_at: Date; quote: unknown }>(
      `SELECT o.id, o.created_at, q.snapshot AS quote FROM commerce.orders o
       JOIN commerce.checkout_quotes q ON q.id = o.quote_id
       WHERE o.customer_id = $1 ORDER BY o.created_at`,
      [userId],
    );
    const cart = await this.pool.query<{ offer_id: string; quantity: number }>(
      'SELECT offer_id, quantity FROM commerce.cart_items WHERE customer_id = $1',
      [userId],
    );
    const reviews = await this.pool.query<{
      seller_order_id: string;
      product_id: string;
      rating: number;
      body: string | null;
      status: string;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT seller_order_id, product_id, rating, body, status, created_at, updated_at
       FROM commerce.product_reviews WHERE customer_id = $1 ORDER BY created_at`,
      [userId],
    );
    const addresses = await this.pool.query(
      `SELECT recipient_name AS "recipientName", phone, destination_name AS "destination",
         wilaya_name AS "wilaya", delivery_mode AS "deliveryMode", last_used_at AS "lastUsedAt"
       FROM commerce.customer_addresses WHERE user_id = $1 ORDER BY last_used_at DESC`,
      [userId],
    );
    const location = await this.pool.query(
      `SELECT c.name_fr AS "commune", c.name_ar AS "communeAr", l.updated_at AS "updatedAt"
       FROM commerce.customer_locations l JOIN locations.communes c ON c.id = l.commune_id
       WHERE l.user_id = $1`,
      [userId],
    );
    const shopRatings = await this.pool.query(
      `SELECT seller_order_id AS "sellerOrderId", rating, updated_at AS "updatedAt"
       FROM commerce.shop_ratings WHERE customer_id = $1 ORDER BY updated_at DESC`,
      [userId],
    );
    const shopMessages = await this.pool.query(
      `SELECT s.name AS "shop", m.author, m.body, m.created_at AS "createdAt"
       FROM commerce.shop_thread_messages m JOIN commerce.shop_threads t ON t.id = m.thread_id
       JOIN sellers.sellers s ON s.id = t.seller_id
       WHERE t.customer_id = $1 ORDER BY m.created_at`,
      [userId],
    );
    const wishlists = await this.pool.query(
      `SELECT w.name, w.share_token IS NOT NULL AS "shared",
         COALESCE(array_agg(p.slug ORDER BY i.added_at DESC) FILTER (WHERE p.id IS NOT NULL), '{}')
           AS "products"
       FROM commerce.wishlists w
       LEFT JOIN commerce.wishlist_items i ON i.wishlist_id = w.id
       LEFT JOIN catalog.products p ON p.id = i.product_id
       WHERE w.customer_id = $1 GROUP BY w.id ORDER BY w.created_at`,
      [userId],
    );
    const follows = await this.pool.query(
      `SELECT s.name AS "shop", f.created_at AS "followedAt" FROM commerce.shop_follows f
       JOIN sellers.sellers s ON s.id = f.seller_id WHERE f.customer_id = $1 ORDER BY f.created_at`,
      [userId],
    );
    const sessions = await this.pool.query<{
      issued_at: Date;
      expires_at: Date;
      revoked_at: Date | null;
    }>(
      `SELECT issued_at, expires_at, revoked_at FROM identity.sessions
       WHERE user_id = $1 ORDER BY issued_at DESC LIMIT 100`,
      [userId],
    );
    return {
      exportedAt: new Date().toISOString(),
      account: {
        email: row.email,
        emailVerifiedAt: row.email_verified_at?.toISOString() ?? null,
        phone: row.phone_e164,
        preferredLocale: row.locale,
        createdAt: row.created_at.toISOString(),
      },
      orders: orders.rows.map((order) => ({
        id: order.id,
        createdAt: order.created_at.toISOString(),
        quote: order.quote,
      })),
      cart: cart.rows,
      addresses: addresses.rows,
      location: location.rows[0] ?? null,
      shopRatings: shopRatings.rows,
      shopMessages: shopMessages.rows,
      wishlists: wishlists.rows,
      followedShops: follows.rows,
      signInPhone:
        (
          await this.pool.query<{ phone: string }>(
            'SELECT phone FROM identity.sign_in_phones WHERE user_id = $1',
            [userId],
          )
        ).rows[0]?.phone ?? null,
      reviews: reviews.rows.map((review) => ({
        sellerOrderId: review.seller_order_id,
        productId: review.product_id,
        rating: review.rating,
        body: review.body,
        status: review.status,
        createdAt: review.created_at.toISOString(),
        updatedAt: review.updated_at.toISOString(),
      })),
      recentSessions: sessions.rows.map((session) => ({
        issuedAt: session.issued_at.toISOString(),
        expiresAt: session.expires_at.toISOString(),
        revokedAt: session.revoked_at?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Right to erasure: pseudonymizes the customer account. Order records are retained as
   * commercial records; the login identity, phone, cart and sessions are removed.
   */
  public async deleteCustomer(
    userId: string,
    currentPassword: string,
    context: AuditContext,
  ): Promise<'DELETED' | 'INVALID_PASSWORD' | 'OPEN_ORDERS' | 'LOCKED'> {
    const confirmed = await this.confirmCurrentPassword(
      userId,
      currentPassword,
      context,
      'identity.account_deleted',
    );
    if (confirmed !== 'OK') return confirmed;
    const unusable = await hashPassword(randomBytes(32).toString('base64url'));
    return inTransaction(this.pool, async (client) => {
      await client.query('SELECT id FROM identity.users WHERE id = $1 FOR UPDATE', [userId]);
      const open = await client.query<{ count: string }>(
        `SELECT count(*) FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
         WHERE o.customer_id = $1
           AND so.status IN ('AWAITING_SELLER','ACCEPTED','PREPARING','SHIPPED','DELIVERY_REPORTED')`,
        [userId],
      );
      if (Number(open.rows[0]?.count ?? 0) > 0) return 'OPEN_ORDERS';
      await client.query(
        `UPDATE identity.password_credentials
         SET email = 'deleted-' || user_id::text || '@deleted.invalid', password_hash = $2,
             phone_e164 = NULL, phone_verified_at = NULL, email_verified_at = NULL,
             updated_at = clock_timestamp()
         WHERE user_id = $1`,
        [userId, unusable],
      );
      await client.query('DELETE FROM identity.totp_factors WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM identity.push_devices WHERE user_id = $1', [userId]);
      // Confirmation codes carry the phone numbers the customer entered.
      await client.query('DELETE FROM identity.phone_verification_codes WHERE user_id = $1', [
        userId,
      ]);
      await client.query('DELETE FROM commerce.cart_items WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.stock_alerts WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.customer_addresses WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM commerce.customer_locations WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM identity.sign_in_phones WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM commerce.shop_ratings WHERE customer_id = $1', [userId]);
      // Conversations with shops before an order are the client's own words too.
      await client.query('DELETE FROM commerce.shop_threads WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.wishlists WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.shop_follows WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.cart_reminder_optouts WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM commerce.deals_optins WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM commerce.deals_optouts WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM commerce.customer_inbox WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM commerce.price_marks WHERE customer_id = $1', [userId]);
      // Questions are the customer's own words too: they leave with the account.
      await client.query('DELETE FROM catalog.product_questions WHERE customer_id = $1', [userId]);
      await client.query('DELETE FROM catalog.product_reports WHERE reporter_id = $1', [userId]);
      // Reviews are the customer's own words: they leave with the account.
      await client.query('DELETE FROM commerce.product_reviews WHERE customer_id = $1', [userId]);
      await client.query(
        `UPDATE identity.users
         SET status = 'DISABLED', disabled_at = clock_timestamp(),
             pseudonymized_at = clock_timestamp(), session_epoch = session_epoch + 1,
             row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE id = $1`,
        [userId],
      );
      await audit(client, {
        actorType: 'customer',
        actorId: userId,
        action: 'identity.account_deleted',
        outcome: 'SUCCEEDED',
        entityType: 'user',
        entityId: userId,
        correlationId: context.correlationId,
      });
      return 'DELETED';
    });
  }
}

class ResetThrottled extends Error {}

/** Routes each credential to the verifier that owns its token namespace. */
export function composeCredentialVerifiers(
  ...verifiers: readonly AccessCredentialVerifierPort[]
): AccessCredentialVerifierPort {
  return {
    async verify(rawCredential) {
      for (const verifier of verifiers) {
        const result = await verifier.verify(rawCredential);
        if (result.ok) return result;
      }
      return { ok: false, code: 'CREDENTIAL_REJECTED' };
    },
  };
}

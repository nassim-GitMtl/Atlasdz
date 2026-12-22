import { randomUUID } from 'node:crypto';
import {
  GUEST_PLACEHOLDER_EMAIL_DOMAIN,
  ONBOARDING_SHOP_DESCRIPTION_MIN,
  SafeApplicationError,
  SellerHolidayInputSchema,
  SellerLegalSchema,
  UuidSchema,
  isPlaceholderEmail,
  accountPhone,
  phoneAccountEmail,
  shopPhone,
  SOCIAL_NETWORKS,
  socialHandle,
  type SellerSocials,
} from '@atlas/contracts';
import type { SessionSelfService } from '@atlas/identity';
import type { RuntimeConfig } from '@atlas/platform';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import {
  AuthenticatedOnly,
  getRequestPrincipal,
  Public,
  RequirePermission,
  type AuthenticatedRequest,
} from '../../auth/index.js';
import type { CorrelatedRequest } from '../../http-types.js';
import { RateLimited } from '../../rate-limit/index.js';
import { InMemoryRateLimiter } from '../../rate-limit/in-memory-rate-limiter.js';
import {
  MARKETPLACE_NOTIFIER,
  type MarketplaceNotifier,
} from '../../notifications/marketplace-notifier.js';
import { RUNTIME_CONFIG } from '../../tokens.js';
import { SESSION_SELF_SERVICE } from '../tokens.js';
import { passwordPolicyViolation } from './credential-crypto.js';
import {
  normalizeEmail,
  type LoginSpace,
  type PasswordIdentityRepository,
} from './password-identity.js';
import { SELLER_LEGAL_REQUIRED } from '../../seller-legal.js';
import {
  supportEndNotice,
  supportStartNotice,
  type SupportNotice,
} from '../../support/support-notice.js';
import { TEAM_TICKETS, type TeamTickets } from '../../support/team-tickets.js';

export const PASSWORD_IDENTITY = Symbol('atlas.password-identity');

/** « Aide Atlas » notice to the shop; a failed notice never undoes the action. */
async function tellShop(
  tickets: TeamTickets | undefined,
  staffUserId: string,
  sellerId: string,
  notice: SupportNotice,
) {
  await tickets
    ?.create({ kind: 'STAFF', userId: staffUserId }, { ...notice, sellerId })
    .catch(() => undefined);
}

type Request = CorrelatedRequest;
type Body = Record<string, unknown>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function invalid(path: string, reason = 'INVALID'): never {
  throw new SafeApplicationError('VALIDATION_FAILED', { fields: [{ path, reason }] });
}

function object(input: unknown, allowed: readonly string[]): Body {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) invalid('body');
  const body = input as Body;
  const extra = Object.keys(body).find((key) => !allowed.includes(key));
  if (extra !== undefined) invalid(extra, 'UNKNOWN_FIELD');
  return body;
}

// Names: no control, format (bidi overrides, zero-width) or line/paragraph separator characters,
// which could spoof how a store name reads in the shop, Seller Center and emails.
const SINGLE_LINE = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u;
// Free text keeps line breaks and tabs but no other control characters (NUL breaks storage).
const MULTI_LINE = /^(?:[^\p{Cc}]|[\t\n\r])+$/u;

function text(body: Body, key: string, max: number, multiline = false): string {
  const value = body[key];
  if (typeof value !== 'string') invalid(key);
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) invalid(key);
  if (!(multiline ? MULTI_LINE : SINGLE_LINE).test(trimmed)) invalid(key);
  return trimmed;
}

function email(body: Body): string {
  const value = normalizeEmail(text(body, 'email', 254));
  // `.invalid` addresses are reserved for guests who order without an email.
  if (!EMAIL.test(value) || isPlaceholderEmail(value)) invalid('email');
  return value;
}

/**
 * The sign-in address: the email, or for a phone account (owner, 2026-12-18) the reserved
 * address of the Algerian mobile sent as `phone`. Exactly one of the two.
 */
function signInAddress(body: Body): { address: string; byPhone: boolean; phone: string | null } {
  if (body['phone'] === undefined) return { address: email(body), byPhone: false, phone: null };
  if (body['email'] !== undefined) invalid('email', 'UNKNOWN_FIELD');
  const raw = body['phone'];
  const phone = typeof raw === 'string' ? accountPhone(raw) : null;
  if (phone === null) invalid('phone');
  return { address: phoneAccountEmail(phone), byPhone: true, phone };
}

function password(body: Body): string {
  const value = body['password'];
  if (typeof value !== 'string' || value.length < 1 || value.length > 128) invalid('password');
  return value;
}

function locale(body: Body): 'fr' | 'ar' | 'en' {
  const value = body['locale'] ?? 'fr';
  if (value !== 'fr' && value !== 'ar' && value !== 'en') invalid('locale');
  return value;
}

function policyFailure(reason: string): never {
  throw new SafeApplicationError('VALIDATION_FAILED', { fields: [{ path: 'password', reason }] });
}

/** Public, IP-throttled endpoints; responses never reveal whether an email is registered at login. */
/** A shop phone (213…) from the request; refused when missing or not Algerian. */
function requiredShopPhone(raw: unknown, field: string): string {
  const phone = typeof raw === 'string' ? shopPhone(raw) : null;
  if (phone === null) invalid(field, raw === undefined || raw === '' ? 'REQUIRED' : 'INVALID');
  return phone;
}
/** Phones body: `{ phone1, phone2 }`, the second optional (null or empty). */
function phonesBody(body: unknown): { phone1: string; phone2: string | null } {
  const raw = object(body, ['phone1', 'phone2']);
  const phone1 = requiredShopPhone(raw['phone1'], 'phone1');
  const second = raw['phone2'];
  const phone2 =
    second === null || second === undefined || second === ''
      ? null
      : requiredShopPhone(second, 'phone2');
  return { phone1, phone2: phone2 === phone1 ? null : phone2 };
}

@Controller('api/v1/auth')
@Public()
export class AuthController {
  private readonly limiter = new InMemoryRateLimiter({
    login: { limit: 30, windowSeconds: 60 },
    loginEmail: { limit: 10, windowSeconds: 900 },
    register: { limit: 20, windowSeconds: 3600 },
    reset: { limit: 30, windowSeconds: 3600 },
    verify: { limit: 60, windowSeconds: 3600 },
  });

  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Inject(MARKETPLACE_NOTIFIER) private readonly notifier: MarketplaceNotifier,
    @Inject(RUNTIME_CONFIG) private readonly config: RuntimeConfig,
    @Inject(SELLER_LEGAL_REQUIRED) private readonly sellerLegalRequired: boolean,
  ) {}

  /** Optional link origin; must be one of this deployment's own web apps. */
  private allowedOrigin(value: unknown): string | null {
    if (value === undefined) return null;
    if (typeof value !== 'string' || !this.config.corsAllowedOrigins.includes(value)) {
      invalid('origin');
    }
    return value;
  }

  private throttle(
    kind: 'login' | 'loginEmail' | 'register' | 'reset' | 'verify',
    key: string,
  ): void {
    const decision = this.limiter.hit(kind, key);
    if (!decision.allowed) {
      throw new SafeApplicationError('RATE_LIMITED', {
        retryAfterSeconds: decision.resetAfterSeconds,
      });
    }
  }

  @Post('register/customer')
  @HttpCode(201)
  public async registerCustomer(@Req() request: Request, @Body() body: unknown) {
    this.throttle('register', request.ip ?? 'unknown');
    const raw = object(body, ['email', 'phone', 'password', 'locale', 'origin', 'acceptedTerms']);
    // Terms and community rules (no offensive content: App Store guideline 1.2).
    if (raw['acceptedTerms'] !== true) throw new SafeApplicationError('VALIDATION_FAILED');
    const { address, byPhone, phone } = signInAddress(raw);
    const input = { email: address, password: password(raw), locale: locale(raw) };
    const origin = this.allowedOrigin(raw['origin']);
    const violation = passwordPolicyViolation(input.password, input.email);
    if (violation) policyFailure(violation);
    // A mobile another account signs in with (owner, 2026-12-18) is taken too.
    if (phone !== null && (await this.identity.phoneTaken(phone)))
      throw new SafeApplicationError('ACCOUNT_CONFLICT');
    const result = await this.identity.registerCustomer(input, {
      correlationId: request.correlationId,
    });
    if (result.status === 'CONFLICT') {
      // The guest account of this e-mail (ordered without an account): its owner gets a link
      // to choose a password there, keeping every earlier order (owner, 2026-12-18).
      const link = byPhone ? null : await this.identity.guestLinkFor(address);
      if (link === null) throw new SafeApplicationError('ACCOUNT_CONFLICT');
      this.notifier.guestAccount(address, link.locale, link.token, origin);
      return { status: 'CREATED' };
    }
    // A phone account has no mailbox: nothing to verify by email.
    if (!byPhone) this.notifier.emailVerification(result.userId, origin);
    return { status: 'CREATED' };
  }

  /**
   * "Buy without an account": creates the customer account for this email, signs it in and
   * emails a link to choose a password. An address that already has an account must sign in.
   */
  @Post('register/guest')
  @HttpCode(201)
  public async registerGuest(@Req() request: Request, @Body() body: unknown) {
    this.throttle('register', request.ip ?? 'unknown');
    const raw = object(body, ['email', 'locale', 'origin']);
    // The email is optional: without one, the account gets a reserved address that never
    // receives mail, and the buyer follows the order through its private link.
    const withEmail = raw['email'] !== undefined && raw['email'] !== '';
    const address = withEmail ? email(raw) : `${randomUUID()}@${GUEST_PLACEHOLDER_EMAIL_DOMAIN}`;
    const requestedLocale = locale(raw);
    const origin = this.allowedOrigin(raw['origin']);
    if (withEmail) this.throttle('register', address);
    let result = await this.identity.registerGuest(
      { email: address, locale: requestedLocale },
      { correlationId: request.correlationId },
    );
    // An e-mail that already has an account (owner, 2026-12-18): the client still orders without
    // signing in; the order moves into that account when its owner connects.
    const claimed = result.status === 'CONFLICT' && withEmail;
    if (claimed)
      result = await this.identity.registerGuest(
        {
          email: `${randomUUID()}@${GUEST_PLACEHOLDER_EMAIL_DOMAIN}`,
          locale: requestedLocale,
          claimEmail: address,
        },
        { correlationId: request.correlationId },
      );
    if (result.status === 'CONFLICT') throw new SafeApplicationError('ACCOUNT_CONFLICT');
    if (withEmail && !claimed)
      this.notifier.guestAccount(address, requestedLocale, result.setPasswordToken, origin);
    return { status: 'AUTHENTICATED', ...result.session };
  }

  @Post('register/seller')
  @HttpCode(201)
  public async registerSeller(@Req() request: Request, @Body() body: unknown) {
    this.throttle('register', request.ip ?? 'unknown');
    const raw = object(body, [
      'email',
      'password',
      'locale',
      'storeName',
      'descriptionFr',
      'descriptionAr',
      'origin',
      'legal',
      'phone',
    ]);
    const origin = this.allowedOrigin(raw['origin']);
    // Law 18-05 tools (when switched on): the seller's register number, NIF, address and
    // contacts are shown to buyers. Off: nothing is asked; a legal block sent anyway is kept.
    // Short sign-up (owner, 2026-12-11): legal details may come later, from the set-up
    // steps; staff approve a shop only once they are complete (law 18-05).
    const legal =
      raw['legal'] !== undefined
        ? SellerLegalSchema.safeParse(raw['legal'])
        : { success: true as const, data: null };
    if (!legal.success) invalid('legal', 'INVALID');
    const input = {
      email: email(raw),
      password: password(raw),
      locale: locale(raw),
      storeName: text(raw, 'storeName', 160),
      // Optional at sign-up: written later in « Ma boutique » (40+ characters when given).
      descriptionFr:
        raw['descriptionFr'] === undefined ? '' : text(raw, 'descriptionFr', 8000, true),
      descriptionAr:
        raw['descriptionAr'] === undefined ? '' : text(raw, 'descriptionAr', 8000, true),
      legal: legal.data,
      // A phone to reach the shop, required at sign-up (owner, 2026-12-12).
      phone: requiredShopPhone(raw['phone'], 'phone'),
    };
    for (const key of ['descriptionFr', 'descriptionAr'] as const)
      if (input[key] !== '' && input[key].trim().length < ONBOARDING_SHOP_DESCRIPTION_MIN)
        invalid(key, 'TOO_SHORT');
    const violation = passwordPolicyViolation(input.password, input.email);
    if (violation) policyFailure(violation);
    const result = await this.identity.registerSeller(input, {
      correlationId: request.correlationId,
    });
    if (result.status === 'CONFLICT') throw new SafeApplicationError('ACCOUNT_CONFLICT');
    this.notifier.emailVerification(result.userId, origin);
    return { status: 'CREATED' };
  }

  @Post('login')
  @HttpCode(200)
  public async login(@Req() request: Request, @Body() body: unknown) {
    this.throttle('login', request.ip ?? 'unknown');
    const raw = object(body, ['email', 'phone', 'password', 'totpCode', 'space']);
    const code = raw['totpCode'];
    if (code !== undefined && (typeof code !== 'string' || !/^[0-9]{6}$/.test(code))) {
      invalid('totpCode');
    }
    const space = raw['space'];
    if (space !== undefined && space !== 'customer' && space !== 'seller_user' && space !== 'staff')
      invalid('space');
    const signIn = signInAddress(raw);
    const input = {
      // A mobile may sign in to an account whose address is an e-mail (owner, 2026-12-18).
      email:
        signIn.phone === null ? signIn.address : await this.identity.addressForPhone(signIn.phone),
      password: password(raw),
      totpCode: code,
      space: space as LoginSpace | undefined,
    };
    this.throttle('loginEmail', input.email);
    const result = await this.identity.login(input, { correlationId: request.correlationId });
    if (result.status === 'INVALID_CREDENTIALS') {
      throw new SafeApplicationError('INVALID_CREDENTIALS');
    }
    if (result.status === 'LOCKED')
      throw new SafeApplicationError('ACCOUNT_LOCKED', {
        retryAfterSeconds: Math.min(86_400, result.retryAfterSeconds),
      });
    return result;
  }

  /** Always 202, whether or not the email is registered. */
  @Post('password/forgot')
  @HttpCode(202)
  public async forgotPassword(@Req() request: Request, @Body() body: unknown) {
    this.throttle('reset', request.ip ?? 'unknown');
    const raw = object(body, ['email', 'locale', 'origin']);
    const address = email(raw);
    const requestedLocale = locale(raw);
    const origin = raw['origin'];
    // Links may only point at this deployment's own web apps.
    if (typeof origin !== 'string' || !this.config.corsAllowedOrigins.includes(origin)) {
      invalid('origin');
    }
    this.throttle('reset', address);
    const reset = await this.identity.requestPasswordReset(address, {
      correlationId: request.correlationId,
    });
    if (reset !== null) {
      const mailLocale = raw['locale'] === undefined ? reset.locale : requestedLocale;
      this.notifier.passwordReset(
        address,
        mailLocale,
        `${origin}/reset-password?token=${reset.token}&lang=${mailLocale}`,
      );
    }
    return { status: 'ACCEPTED' };
  }

  @Post('email/verify')
  @HttpCode(200)
  public async verifyEmail(@Req() request: Request, @Body() body: unknown) {
    this.throttle('verify', request.ip ?? 'unknown');
    const raw = object(body, ['token']);
    const token = raw['token'];
    if (typeof token !== 'string') invalid('token');
    const outcome = await this.identity.verifyEmail(token, {
      correlationId: request.correlationId,
    });
    if (outcome === 'INVALID') invalid('token', 'VERIFY_TOKEN_INVALID');
    return { status: 'VERIFIED' };
  }

  /** Always 202; sends a fresh link only to unverified accounts. */
  @Post('email/resend')
  @HttpCode(202)
  public async resendVerification(@Req() request: Request, @Body() body: unknown) {
    this.throttle('reset', request.ip ?? 'unknown');
    const raw = object(body, ['email', 'origin']);
    const address = email(raw);
    const origin = this.allowedOrigin(raw['origin']);
    this.throttle('reset', address);
    const userId = await this.identity.userIdForEmail(address);
    if (userId !== null) this.notifier.emailVerification(userId, origin);
    return { status: 'ACCEPTED' };
  }

  @Post('password/reset')
  @HttpCode(200)
  public async resetPassword(@Req() request: Request, @Body() body: unknown) {
    this.throttle('reset', request.ip ?? 'unknown');
    const raw = object(body, ['token', 'password']);
    const token = raw['token'];
    if (typeof token !== 'string') invalid('token');
    const newPassword = password(raw);
    const violation = passwordPolicyViolation(newPassword, '');
    if (violation) policyFailure(violation);
    const outcome = await this.identity.resetPassword(token, newPassword, {
      correlationId: request.correlationId,
    });
    if (outcome === 'INVALID') invalid('token', 'RESET_TOKEN_INVALID');
    if (outcome === 'WEAK') policyFailure('PASSWORD_TOO_SHORT');
    return { status: 'RESET' };
  }
}

/** The seller owner invites and removes team members (orders, delivery, support only). */
@Controller('api/v1/seller/team')
@RequirePermission('seller.team.manage', { minimumAssurance: 'MFA' })
export class SellerTeamController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Inject(MARKETPLACE_NOTIFIER) private readonly notifier: MarketplaceNotifier,
  ) {}

  private owner(request: AuthenticatedRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    return { sellerId: principal.scope.id, userId: principal.userId };
  }

  @Get()
  @RateLimited('authenticated', 'sellers.team.list')
  public async list(@Req() request: AuthenticatedRequest) {
    return { items: await this.identity.listTeam(this.owner(request).sellerId) };
  }

  @Post('invite')
  @HttpCode(201)
  @RateLimited('authenticated', 'sellers.team.invite')
  public async invite(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const { sellerId, userId } = this.owner(request);
    const raw = object(body, ['email', 'locale']);
    const address = email(raw);
    const language = locale(raw);
    const outcome = await this.identity.inviteTeamMember(
      { sellerId, ownerId: userId, email: address, locale: language },
      { correlationId: request.correlationId },
    );
    if (outcome.status !== 'INVITED') {
      if (outcome.status === 'CONFLICT') throw new SafeApplicationError('ACCOUNT_CONFLICT');
      if (outcome.status === 'NOT_APPROVED') throw new SafeApplicationError('FORBIDDEN');
      invalid('email', 'TEAM_FULL');
    }
    const [store] = await this.identity.sellerContacts([sellerId]);
    this.notifier.sellerInvitation(
      address,
      language,
      store?.name ?? 'Atlas DZ',
      outcome.setPasswordToken,
    );
    return { userId: outcome.userId, status: 'INVITED' };
  }

  @Post(':userId/remove')
  @HttpCode(200)
  @RateLimited('authenticated', 'sellers.team.remove')
  public async remove(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('userId') memberId: string,
  ) {
    const { sellerId, userId } = this.owner(request);
    if (!UuidSchema.safeParse(memberId).success || memberId === userId) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const removed = await this.identity.removeTeamMember(sellerId, userId, memberId, {
      correlationId: request.correlationId,
    });
    if (!removed) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { status: 'REMOVED' };
  }
}

/**
 * Stay signed in (owner, 2026-12-18): the app and the shop call this when a client or shop
 * session is a day old or more; a fresh 30-day session replaces it (`UNCHANGED` otherwise).
 */
@Controller('api/v1/auth/session')
export class SessionRenewalController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
  ) {}

  @Post('renew')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.session.renew')
  public async renew(@Req() request: AuthenticatedRequest) {
    const principal = getRequestPrincipal(request);
    const renewed = await this.identity.renewSession(principal.sessionId, principal.userId);
    return renewed === null ? { status: 'UNCHANGED' } : { status: 'RENEWED', ...renewed };
  }

  /**
   * « Changer d'espace » (owner, 2026-12-18): client ⇄ shop ⇄ Atlas DZ team without signing out.
   * `MFA_REQUIRED`: send the 6-digit code with the same request.
   */
  @Post('switch')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.session.switch')
  public async switch(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    const raw = object(body, ['space', 'totpCode']);
    const space = raw['space'];
    if (space !== 'customer' && space !== 'seller_user' && space !== 'staff') invalid('space');
    const code = raw['totpCode'];
    if (code !== undefined && (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)))
      invalid('totpCode');
    const result = await this.identity.switchSpace(
      principal.sessionId,
      principal.userId,
      { space: space as LoginSpace, totpCode: code as string | undefined },
      { correlationId: request.correlationId },
    );
    if (result === null) throw new SafeApplicationError('SESSION_REVOKED');
    if (result.status === 'CODE_INVALID') invalid('totpCode', 'TOTP_INVALID');
    if (result.status === 'SPACE_UNAVAILABLE') throw new SafeApplicationError('FORBIDDEN');
    return result;
  }
}

/** Any signed-in account changes its password; other devices are signed out. */
@Controller('api/v1/auth/password')
export class PasswordChangeController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Inject(SESSION_SELF_SERVICE) private readonly sessions: SessionSelfService,
  ) {}

  @Post('change')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.password.change')
  public async change(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    const actor = principal.actorType;
    if (actor !== 'customer' && actor !== 'seller_user' && actor !== 'staff')
      throw new SafeApplicationError('FORBIDDEN');
    const raw = object(body, ['currentPassword', 'password']);
    const current = raw['currentPassword'];
    if (typeof current !== 'string' || current.length < 1 || current.length > 128)
      invalid('currentPassword');
    const next = password(raw);
    if (next === current) policyFailure('PASSWORD_UNCHANGED');
    const account = await this.identity.emailForUser(principal.userId);
    if (account === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const violation = passwordPolicyViolation(next, account.email, actor === 'staff');
    if (violation) policyFailure(violation);
    const outcome = await this.identity.changePassword(principal.userId, actor, current, next, {
      correlationId: request.correlationId,
    });
    if (outcome === 'INVALID_PASSWORD') throw new SafeApplicationError('INVALID_CREDENTIALS');
    // Too many wrong current passwords: same 15-minute lock as sign-in.
    if (outcome === 'LOCKED') throw new SafeApplicationError('RATE_LIMITED');
    const revoked = await this.sessions.revokeOtherFamilies({
      principal,
      correlation: { correlationId: request.correlationId },
    });
    return { status: 'CHANGED', signedOutDevices: revoked.counts.revokedFamilyCount };
  }
}

/** « Quitter le mode »: an admin acting as the shop ends it at once (owner, 2026-12-22). */
@Controller('api/v1/seller/act-as')
export class SellerSupportController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Optional() @Inject(TEAM_TICKETS) private readonly tickets?: TeamTickets,
  ) {}

  @Post('end')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'seller.act_as.end')
  public async end(@Req() request: AuthenticatedRequest & CorrelatedRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const closed = await this.identity.endSupportSession(principal.sessionId, {
      correlationId: request.correlationId,
    });
    if (closed !== null)
      await tellShop(
        this.tickets,
        closed.staffUserId,
        closed.sellerId,
        supportEndNotice(closed.actions),
      );
    return { ended: closed !== null };
  }
}

/** Ends support sessions past their hour and tells each shop (run every minute). */
export async function closeExpiredSupport(
  identity: PasswordIdentityRepository,
  tickets: TeamTickets | undefined,
): Promise<number> {
  const closed = await identity.closeExpiredSupportSessions();
  for (const row of closed)
    await tellShop(tickets, row.staffUserId, row.sellerId, supportEndNotice(row.actions));
  return closed.length;
}

@Controller('api/v1/seller/account')
export class SellerAccountController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
  ) {}

  @Get()
  @AuthenticatedOnly()
  public async get(@Req() request: AuthenticatedRequest) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const status = await this.identity.sellerStatus(principal.scope.id);
    if (status === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return {
      sellerId: principal.scope.id,
      status,
      // « Voir ma boutique » in the Espace vendeur (owner, 2026-12-11).
      slug: await this.identity.sellerSlug(principal.scope.id),
      whatsapp: await this.identity.sellerWhatsapp(principal.scope.id),
      socials: await this.identity.sellerSocials(principal.scope.id),
      phones: await this.identity.sellerPhones(principal.scope.id),
      holidayUntil: await this.identity.sellerHoliday(principal.scope.id),
      legal: await this.identity.sellerLegal(principal.scope.id),
      /** Staff register + NIF check behind the verified badge; `current` false once changed. */
      verification: await this.identity.sellerVerification(principal.scope.id),
      logoUrl: await this.identity.sellerLogo(principal.scope.id),
      role: await this.identity.sellerRole(principal.userId, principal.scope.id),
      /** What the member's role allows (menus; each call is still checked). */
      permissions: [...new Set(principal.permissionGrants.map((grant) => grant.permission))].sort(),
    };
  }

  /** The seller's legal identity shown to buyers (register, NIF, address, contacts). */
  @Post('legal')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.account.legal')
  public async legal(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const parsed = SellerLegalSchema.safeParse(body);
    if (!parsed.success) invalid('legal', 'INVALID');
    await this.identity.setSellerLegal(principal.scope.id, parsed.data, {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
    });
    return { legal: parsed.data };
  }

  /**
   * Holiday mode: `{ until }` (at most 60 days ahead) hides every offer until then; `null`
   * reopens now. Orders already received stay to be handled.
   */
  @Post('holiday')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.account.holiday')
  public async holiday(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const parsed = SellerHolidayInputSchema.safeParse(body);
    if (!parsed.success) invalid('until', 'INVALID');
    const until = parsed.data.until;
    if (until !== null) {
      const at = Date.parse(until);
      if (!(at > Date.now() + 60_000) || at > Date.now() + 60 * 86_400_000)
        invalid('until', 'RANGE');
    }
    await this.identity.setSellerHoliday(principal.scope.id, until, {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
    });
    return { holidayUntil: until };
  }

  /** The shop's phones (owner, 2026-12-12): `{ phone1, phone2 }`, the second optional. */
  @Post('phones')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.account.phones')
  public async phones(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const phones = phonesBody(body);
    await this.identity.setSellerPhones(principal.scope.id, phones, {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
    });
    return { phones };
  }

  /** The shop's own WhatsApp (owner, 2026-12-11): `{ phone }`, an Algerian mobile, or null. */
  @Post('whatsapp')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.account.whatsapp')
  public async whatsapp(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const raw = object(body, ['phone'])['phone'];
    let phone: string | null = null;
    if (raw !== null) {
      if (typeof raw !== 'string') invalid('phone', 'INVALID');
      let digits = raw.replace(/\D/g, '');
      if (digits.startsWith('00')) digits = digits.slice(2);
      if (digits.startsWith('0') && digits.length === 10) digits = `213${digits.slice(1)}`;
      if (!/^213[5-7][0-9]{8}$/.test(digits)) invalid('phone', 'INVALID');
      phone = digits;
    }
    await this.identity.setSellerWhatsapp(principal.scope.id, phone, {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
    });
    return { whatsapp: phone };
  }

  /** Instagram, Facebook and TikTok on the shop's page (owner, 2026-12-22); empty removes one. */
  @Post('socials')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.account.socials')
  public async socials(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'seller_user' || principal.scope.type !== 'SELLER') {
      throw new SafeApplicationError('FORBIDDEN');
    }
    const input = object(body, [...SOCIAL_NETWORKS]);
    const socials: SellerSocials = { instagram: null, facebook: null, tiktok: null };
    for (const network of SOCIAL_NETWORKS) {
      const raw = input[network] ?? null;
      if (raw === null) continue;
      if (typeof raw !== 'string' || raw.length > 200) invalid(network);
      const handle = socialHandle(network, raw);
      if (handle === undefined) invalid(network);
      socials[network] = handle;
    }
    await this.identity.setSellerSocials(principal.scope.id, socials, {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
    });
    return { socials };
  }
}

@Controller('api/v1/admin/sellers')
export class AdminSellersController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Inject(MARKETPLACE_NOTIFIER) private readonly notifier: MarketplaceNotifier,
    @Inject(SELLER_LEGAL_REQUIRED) private readonly sellerLegalRequired: boolean,
    @Optional() @Inject(TEAM_TICKETS) private readonly tickets?: TeamTickets,
  ) {}

  /** « Agir comme cette boutique » (owner, 2026-12-22): one hour with the shop owner's rights. */
  @Post(':sellerId/act-as')
  @HttpCode(200)
  @RequirePermission('admin.sellers.act_as', {
    scope: { type: 'GLOBAL' },
    minimumAssurance: 'MFA',
  })
  @RateLimited('authenticated', 'admin.sellers.act_as')
  public async actAs(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const actor = this.staffActor(request, sellerId);
    object(body ?? {}, []);
    const principal = getRequestPrincipal(request);
    const started = await this.identity.startSupportSession(
      actor.actorUserId,
      sellerId,
      principal.assuranceLevel === 'MFA',
      actor,
    );
    if (started === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    for (const closed of started.closed)
      await tellShop(
        this.tickets,
        closed.staffUserId,
        closed.sellerId,
        supportEndNotice(closed.actions),
      );
    await tellShop(this.tickets, actor.actorUserId, sellerId, supportStartNotice(started.endsAt));
    return { accessToken: started.accessToken, endsAt: started.endsAt };
  }

  @Get()
  @RequirePermission('admin.sellers.view', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'identity.sellers.review')
  public async list(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    if (Object.keys(query).some((key) => key !== 'status')) {
      throw new SafeApplicationError('VALIDATION_FAILED');
    }
    return { items: await this.identity.listPendingSellers() };
  }

  /** Staff edit what the shop itself can edit (owner, 2026-12-11): WhatsApp, legal, holiday. */
  @Post(':sellerId/whatsapp')
  @HttpCode(200)
  @RequirePermission('seller.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.sellers.whatsapp')
  public async whatsapp(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const actor = this.staffActor(request, sellerId);
    const raw = object(body, ['phone'])['phone'];
    let phone: string | null = null;
    if (raw !== null) {
      if (typeof raw !== 'string') invalid('phone', 'INVALID');
      let digits = raw.replace(/\D/g, '');
      if (digits.startsWith('00')) digits = digits.slice(2);
      if (digits.startsWith('0') && digits.length === 10) digits = `213${digits.slice(1)}`;
      if (!/^213[5-7][0-9]{8}$/.test(digits)) invalid('phone', 'INVALID');
      phone = digits;
    }
    await this.sellerExists(sellerId);
    await this.identity.setSellerWhatsapp(sellerId, phone, actor);
    return { whatsapp: phone };
  }

  @Post(':sellerId/phones')
  @HttpCode(200)
  @RequirePermission('seller.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.sellers.phones')
  public async setPhones(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const actor = this.staffActor(request, sellerId);
    const phones = phonesBody(body);
    await this.sellerExists(sellerId);
    await this.identity.setSellerPhones(sellerId, phones, actor);
    return { phones };
  }

  @Post(':sellerId/legal')
  @HttpCode(200)
  @RequirePermission('seller.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.sellers.legal')
  public async legal(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const actor = this.staffActor(request, sellerId);
    const parsed = SellerLegalSchema.safeParse(body);
    if (!parsed.success) invalid('legal', 'INVALID');
    await this.sellerExists(sellerId);
    await this.identity.setSellerLegal(sellerId, parsed.data, actor);
    return { legal: parsed.data };
  }

  @Post(':sellerId/holiday')
  @HttpCode(200)
  @RequirePermission('seller.manage', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'admin.sellers.holiday')
  public async holiday(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const actor = this.staffActor(request, sellerId);
    const parsed = SellerHolidayInputSchema.safeParse(body);
    if (!parsed.success) invalid('until', 'INVALID');
    const until = parsed.data.until;
    if (until !== null) {
      const at = Date.parse(until);
      if (!(at > Date.now() + 60_000) || at > Date.now() + 60 * 86_400_000)
        invalid('until', 'RANGE');
    }
    await this.sellerExists(sellerId);
    await this.identity.setSellerHoliday(sellerId, until, actor);
    return { holidayUntil: until };
  }

  private staffActor(request: AuthenticatedRequest & CorrelatedRequest, sellerId: string) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(sellerId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    return {
      actorUserId: principal.userId,
      correlationId: request.correlationId,
      actorType: 'staff' as const,
    };
  }

  private async sellerExists(sellerId: string) {
    if ((await this.identity.sellerStatus(sellerId)) === null) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
  }

  @Post(':sellerId/review')
  @HttpCode(200)
  @RequirePermission('seller.approve', { scope: { type: 'GLOBAL' }, minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'identity.sellers.decide')
  public async review(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    if (!UuidSchema.safeParse(sellerId).success) {
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    }
    const raw = object(body, ['decision', 'reason', 'checks']);
    const rawDecision = raw['decision'];
    if (rawDecision !== 'APPROVE' && rawDecision !== 'REJECT') invalid('decision');
    const decision: 'APPROVE' | 'REJECT' = rawDecision;
    // Approving requires staff to confirm they checked the register extract and the NIF document.
    const checks = raw['checks'];
    const verified =
      typeof checks === 'object' &&
      checks !== null &&
      (checks as Record<string, unknown>)['register'] === true &&
      (checks as Record<string, unknown>)['taxId'] === true;
    if (decision === 'APPROVE' && !verified && this.sellerLegalRequired)
      invalid('checks', 'VERIFICATION_REQUIRED');
    const reason = raw['reason'] === undefined ? undefined : text(raw, 'reason', 1000, true);
    if (decision === 'REJECT' && reason === undefined) invalid('reason');
    const input = { decision, reason };
    const outcome = await this.identity.reviewSeller(
      {
        sellerId,
        decision: input.decision,
        reason: input.reason ?? null,
        staffUserId: principal.userId,
        // Off: approval needs no legal identity and records no register/NIF check.
        legalRequired: this.sellerLegalRequired,
        ...(decision === 'APPROVE' && this.sellerLegalRequired
          ? { checks: { register: true as const, taxId: true as const } }
          : {}),
      },
      { correlationId: request.correlationId },
    );
    if (outcome === 'CONFLICT') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    if (outcome === 'LEGAL_MISSING') invalid('legal', 'LEGAL_MISSING');
    if (outcome === 'PROFILE_MISSING') invalid('description', 'PROFILE_MISSING');
    this.notifier.sellerReviewed(sellerId, input.decision === 'APPROVE', input.reason ?? null);
    return { sellerId, status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' };
  }
}

@Controller('api/v1/account')
export class CustomerAccountController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
    @Inject(MARKETPLACE_NOTIFIER) private readonly notifier: MarketplaceNotifier,
    @Inject(RUNTIME_CONFIG) private readonly config: RuntimeConfig,
  ) {}

  private allowedOrigin(value: unknown): string | null {
    if (value === undefined) return null;
    if (typeof value !== 'string' || !this.config.corsAllowedOrigins.includes(value)) {
      invalid('origin');
    }
    return value;
  }

  private customer(request: AuthenticatedRequest): string {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'customer') throw new SafeApplicationError('FORBIDDEN');
    return principal.userId;
  }

  @Get()
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.account.read')
  public async get(@Req() request: AuthenticatedRequest) {
    const userId = this.customer(request);
    const contact = await this.identity.emailForUser(userId);
    if (contact === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const state = await this.identity.guestState(userId);
    return {
      email: contact.email,
      locale: contact.locale,
      emailVerified: await this.identity.isEmailVerified(userId),
      // Ordered without an account and no password yet (owner, 2026-12-18).
      guest: state.guest,
      signInPhone: state.signInPhone,
    };
  }

  /**
   * « Finaliser mon compte » (owner, 2026-12-18): the signed-in guest chooses a password and an
   * e-mail and/or mobile to sign in with (one is needed when the guest gave no e-mail); every
   * earlier order stays on the account. Only the guest's own session can do this.
   */
  @Post('complete')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.account.complete')
  public async complete(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const userId = this.customer(request);
    const raw = object(body, ['email', 'phone', 'password', 'acceptedTerms', 'origin']);
    if (raw['acceptedTerms'] !== true) throw new SafeApplicationError('VALIDATION_FAILED');
    const newEmail = raw['email'] === undefined || raw['email'] === '' ? null : email(raw);
    let phone: string | null = null;
    if (raw['phone'] !== undefined && raw['phone'] !== '') {
      phone = typeof raw['phone'] === 'string' ? accountPhone(raw['phone']) : null;
      if (phone === null) invalid('phone');
    }
    const current = await this.identity.emailForUser(userId);
    if (current === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    // Without an e-mail of its own, the guest needs one of the two to sign in again.
    if (newEmail === null && phone === null && isPlaceholderEmail(current.email))
      invalid('email', 'REQUIRED');
    const secret = password(raw);
    const violation = passwordPolicyViolation(
      secret,
      newEmail ?? (phone === null ? current.email : phoneAccountEmail(phone)),
    );
    if (violation) policyFailure(violation);
    const origin = this.allowedOrigin(raw['origin']);
    const outcome = await this.identity.completeGuest(
      userId,
      { password: secret, email: newEmail, phone },
      { correlationId: request.correlationId },
    );
    if (outcome === 'NOT_GUEST') throw new SafeApplicationError('FORBIDDEN');
    if (outcome === 'CONFLICT') throw new SafeApplicationError('ACCOUNT_CONFLICT');
    if (newEmail !== null && newEmail !== current.email)
      this.notifier.emailVerification(userId, origin);
    return { status: 'COMPLETED' };
  }

  /** Right of access: a JSON copy of the customer's data. */
  @Get('export')
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.account.export')
  public async export(@Req() request: AuthenticatedRequest) {
    const data = await this.identity.exportCustomerData(this.customer(request));
    if (data === null) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return data;
  }

  /** Right to erasure; requires the current password. */
  @Post('delete')
  @HttpCode(200)
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'identity.account.delete')
  public async delete(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const raw = object(body, ['password']);
    const outcome = await this.identity.deleteCustomer(this.customer(request), password(raw), {
      correlationId: request.correlationId,
    });
    if (outcome === 'INVALID_PASSWORD') throw new SafeApplicationError('INVALID_CREDENTIALS');
    // Too many wrong current passwords: same 15-minute lock as sign-in.
    if (outcome === 'LOCKED') throw new SafeApplicationError('RATE_LIMITED');
    if (outcome === 'OPEN_ORDERS') throw new SafeApplicationError('ACCOUNT_HAS_OPEN_ORDERS');
    return { status: 'DELETED' };
  }
}

const GLOBAL_MFA = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

/**
 * The marketplace team. Administrators (created by the operator's command) invite staff members
 * for the approval work, with a one-time link to hand over, and remove them.
 */
@Controller('api/v1/admin/staff')
export class MarketplaceStaffController {
  public constructor(
    @Inject(PASSWORD_IDENTITY) private readonly identity: PasswordIdentityRepository,
  ) {}

  private admin(request: AuthenticatedRequest): string {
    const principal = getRequestPrincipal(request);
    if (principal.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    return principal.userId;
  }

  /**
   * The signed-in staff account: administrator or not, and its permission codes (menus show
   * what its role allows; each call is still checked). Any staff role (sessions are two-step).
   */
  @Get('me')
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'admin.staff.me')
  public me(@Req() request: AuthenticatedRequest) {
    this.admin(request);
    const permissions = [
      ...new Set(getRequestPrincipal(request).permissionGrants.map((grant) => grant.permission)),
    ].sort();
    return { administrator: permissions.includes('staff.manage'), permissions };
  }

  @Get()
  @RequirePermission('staff.manage', GLOBAL_MFA)
  @RateLimited('authenticated', 'admin.staff.list')
  public async list(@Req() request: AuthenticatedRequest) {
    this.admin(request);
    return { items: await this.identity.listStaff() };
  }

  @Post('invite')
  @HttpCode(201)
  @RequirePermission('staff.manage', GLOBAL_MFA)
  @RateLimited('authenticated', 'admin.staff.invite')
  public async invite(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Body() body: unknown,
  ) {
    const adminId = this.admin(request);
    const raw = object(body, ['email', 'locale']);
    const outcome = await this.identity.inviteStaff(
      { adminId, email: email(raw), locale: locale(raw) },
      { correlationId: request.correlationId },
    );
    if (outcome.status !== 'INVITED') {
      if (outcome.status === 'CONFLICT') throw new SafeApplicationError('ACCOUNT_CONFLICT');
      return invalid('email', 'TEAM_FULL');
    }
    // The administrator hands the link over (no email service is needed).
    return {
      userId: outcome.userId,
      setPasswordToken: outcome.setPasswordToken,
      expiresAt: outcome.expiresAt,
    };
  }

  @Post(':userId/remove')
  @HttpCode(200)
  @RequirePermission('staff.manage', GLOBAL_MFA)
  @RateLimited('authenticated', 'admin.staff.remove')
  public async remove(
    @Req() request: AuthenticatedRequest & CorrelatedRequest,
    @Param('userId') memberId: string,
  ) {
    const adminId = this.admin(request);
    if (!UuidSchema.safeParse(memberId).success || memberId === adminId)
      throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const removed = await this.identity.removeStaff(adminId, memberId, {
      correlationId: request.correlationId,
    });
    if (!removed) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    return { removed: true };
  }
}

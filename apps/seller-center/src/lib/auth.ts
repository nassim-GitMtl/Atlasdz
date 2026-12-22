import {
  BuyerConfirmationSchema,
  SellerLegalSchema,
  SellerSocialsSchema,
  type SellerLegal,
  type SellerSocials,
} from '@atlas/contracts';
import { isIP } from 'node:net';
import { z } from 'zod';
import type { AuthError } from './auth-copy.ts';
import { apiOrigin } from './security.ts';

export class AuthApiError extends Error {
  readonly code: AuthError | 'unauthorized' | 'forbidden' | 'conflict';
  constructor(code: AuthApiError['code']) {
    super(code);
    this.code = code;
  }
}

const LoginSpacesSchema = z.array(z.enum(['customer', 'seller_user', 'staff'])).max(3);
export const LoginResponseSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('AUTHENTICATED'),
      accessToken: z.string().min(1).max(8192),
      expiresAt: z.iso.datetime(),
      actorType: z.enum(['customer', 'seller_user', 'staff']),
      spaces: z
        .array(z.enum(['customer', 'seller_user', 'staff']))
        .max(3)
        .optional(),
    })
    .strict(),
  z.object({ status: z.literal('MFA_REQUIRED') }).strict(),
  // One account can be a customer, a seller and staff: the sign-in names its space.
  z.object({ status: z.literal('SPACE_REQUIRED'), spaces: LoginSpacesSchema }).strict(),
  z.object({ status: z.literal('SPACE_UNAVAILABLE'), spaces: LoginSpacesSchema }).strict(),
  z
    .object({
      status: z.literal('MFA_ENROLLMENT_REQUIRED'),
      secret: z.string().regex(/^[A-Z2-7]{16,64}$/),
      otpauthUri: z.string().startsWith('otpauth://totp/'),
    })
    .strict(),
]);
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

const SellerApplicationSchema = z
  .object({
    sellerId: z.uuid(),
    slug: z.string(),
    name: z.string(),
    descriptionFr: z.string(),
    descriptionAr: z.string(),
    email: z.string(),
    createdAt: z.iso.datetime(),
    legal: SellerLegalSchema.nullable().optional(),
  })
  .strict();
export type SellerApplication = z.infer<typeof SellerApplicationSchema>;

async function call<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { token?: string; body?: unknown; clientIp?: string | undefined } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(new URL(path, apiOrigin(process.env)), {
      method: options.body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(options.clientIp ? { 'x-forwarded-for': options.clientIp } : {}),
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new AuthApiError('unavailable');
  }
  if (!response.ok) {
    const error = z
      .object({
        code: z.string(),
        details: z
          .object({ fields: z.array(z.object({ path: z.string(), reason: z.string() })) })
          .partial()
          .optional(),
      })
      .safeParse(await response.json().catch(() => null));
    const code = error.success ? error.data.code : '';
    const fields = error.success ? (error.data.details?.fields ?? []) : [];
    if (code === 'INVALID_CREDENTIALS') throw new AuthApiError('invalid');
    if (code === 'ACCOUNT_CONFLICT') throw new AuthApiError('exists');
    if (code === 'RATE_LIMITED') throw new AuthApiError('limited');
    if (code === 'ACCOUNT_LOCKED') throw new AuthApiError('locked');
    if (code === 'VALIDATION_FAILED') {
      if (fields.some((field) => field.reason === 'RESET_TOKEN_INVALID'))
        throw new AuthApiError('resetInvalid');
      throw new AuthApiError(
        fields.some((field) => field.reason.startsWith('PASSWORD_')) ? 'weak' : 'format',
      );
    }
    if (response.status === 401) throw new AuthApiError('unauthorized');
    if (response.status === 403) throw new AuthApiError('forbidden');
    if (response.status === 404 || response.status === 409) throw new AuthApiError('conflict');
    throw new AuthApiError('unavailable');
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new AuthApiError('unavailable');
  return parsed.data;
}

export const login = (
  email: string,
  password: string,
  totpCode?: string,
  clientIp?: string,
  space?: 'seller_user' | 'staff',
) =>
  call('/api/v1/auth/login', LoginResponseSchema, {
    body: { email, password, ...(totpCode ? { totpCode } : {}), ...(space ? { space } : {}) },
    clientIp,
  });

export const registerSeller = (
  input: {
    email: string;
    password: string;
    locale: 'fr' | 'ar' | 'en';
    storeName: string;
    phone: string;
  },
  clientIp?: string,
) =>
  call('/api/v1/auth/register/seller', z.object({ status: z.literal('CREATED') }), {
    body: { ...input, origin: process.env['SELLER_WEB_ORIGIN'] },
    clientIp,
  });

/** « Agir comme cette boutique » (owner, 2026-12-22): a one-hour seller session for staff. */
export const actAsShop = (token: string, sellerId: string) =>
  call(
    `/api/v1/admin/sellers/${encodeURIComponent(sellerId)}/act-as`,
    z.object({ accessToken: z.string().min(1), endsAt: z.string() }),
    { token, body: {} },
  );

/** « Quitter le mode »: ends the admin's session as the shop at once. */
export const endActAs = (token: string) =>
  call('/api/v1/seller/act-as/end', z.object({ ended: z.boolean() }), { token, body: {} });

export const sellerAccount = (token: string) =>
  call(
    '/api/v1/seller/account',
    z.object({
      sellerId: z.uuid(),
      status: z.enum(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED']),
      /** The shop's public address (/store/<slug>). */
      slug: z.string().nullable().optional(),
      /** End of the holiday while the shop is closed; null when open. */
      holidayUntil: z.string().nullable().optional(),
      legal: SellerLegalSchema.nullable().optional(),
      /** Staff register + NIF check (verified badge); `current` false once the identity changed. */
      verification: z
        .object({ verifiedAt: z.string(), current: z.boolean() })
        .nullable()
        .optional(),
      logoUrl: z.string().nullable().optional(),
      /** The shop's WhatsApp (213XXXXXXXXX) customers write to; null when not set. */
      whatsapp: z.string().nullable().optional(),
      socials: SellerSocialsSchema.optional(),
      /** The shop's phones (owner, 2026-12-12). */
      phones: z.object({ phone1: z.string().nullable(), phone2: z.string().nullable() }).optional(),
      /** OWNER manages the shop; STAFF (team member) handles orders, delivery and support. */
      role: z.enum(['OWNER', 'STAFF']).nullable().optional(),
    }),
    { token },
  );
const TeamMemberSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  role: z.enum(['OWNER', 'STAFF']),
  /** The member's role (null for the owner; missing from older API versions). */
  roleId: z.uuid().nullable().optional(),
  roleName: z.string().nullable().optional(),
  since: z.string(),
  pending: z.boolean(),
});
export type TeamMember = z.infer<typeof TeamMemberSchema>;
export const listTeam = (token: string) =>
  call('/api/v1/seller/team', z.object({ items: TeamMemberSchema.array() }), { token });
export const inviteTeamMember = (token: string, email: string, locale: 'fr' | 'ar' | 'en') =>
  call('/api/v1/seller/team/invite', z.object({ userId: z.uuid() }), {
    token,
    body: { email, locale },
  });
export const removeTeamMember = (token: string, userId: string) =>
  call(
    `/api/v1/seller/team/${encodeURIComponent(userId)}/remove`,
    z.object({ status: z.string() }),
    {
      token,
      body: {},
    },
  );
/** Updates the legal identity shown to buyers. */
export const setSellerLegal = (token: string, legal: SellerLegal) =>
  call('/api/v1/seller/account/legal', z.object({ legal: SellerLegalSchema }), {
    token,
    body: legal,
  });
/** Holiday mode: hide every offer until `until` (ISO), or reopen now with null. */
/** Signed-in password change; the API signs out the account's other devices. */
export const changePassword = (token: string, currentPassword: string, password: string) =>
  call('/api/v1/auth/password/change', z.object({ status: z.literal('CHANGED') }), {
    token,
    body: { currentPassword, password },
  });
/** The shop's WhatsApp number shown to customers; null removes it. */
/** The shop's phones: the first required, the second optional. */
export const setSellerPhones = (token: string, phone1: string, phone2: string | null) =>
  call(
    '/api/v1/seller/account/phones',
    z.object({ phones: z.object({ phone1: z.string(), phone2: z.string().nullable() }) }),
    { token, body: { phone1, phone2 } },
  );
/** Instagram, Facebook and TikTok account names on the shop's page (owner, 2026-12-22). */
export const setSellerSocials = (token: string, socials: SellerSocials) =>
  call('/api/v1/seller/account/socials', z.object({ socials: SellerSocialsSchema }), {
    token,
    body: socials,
  });
export const setSellerWhatsapp = (token: string, phone: string | null) =>
  call('/api/v1/seller/account/whatsapp', z.object({ whatsapp: z.string().nullable() }), {
    token,
    body: { phone },
  });
export const setSellerHoliday = (token: string, until: string | null) =>
  call('/api/v1/seller/account/holiday', z.object({ holidayUntil: z.string().nullable() }), {
    token,
    body: { until },
  });

export const listSellerApplications = (token: string) =>
  call(
    '/api/v1/admin/sellers',
    z.object({ items: SellerApplicationSchema.array().max(100) }).strict(),
    { token },
  );

export const reviewSeller = (
  token: string,
  sellerId: string,
  decision: 'APPROVE' | 'REJECT',
  reason?: string,
) =>
  call(
    `/api/v1/admin/sellers/${encodeURIComponent(sellerId)}/review`,
    z.object({ sellerId: z.uuid(), status: z.enum(['APPROVED', 'REJECTED']) }),
    {
      token,
      body: {
        decision,
        ...(reason ? { reason } : {}),
        // Only sent once staff ticked both document checks in the form.
        ...(decision === 'APPROVE' ? { checks: { register: true, taxId: true } } : {}),
      },
    },
  );

/** First X-Forwarded-For hop set by the TLS proxy; forwarded so the API can throttle per client. */
export function forwardedClientIp(value: string | null): string | undefined {
  const first = value?.split(',')[0]?.trim();
  return first && isIP(first) ? first : undefined;
}

const Accepted = z.object({ status: z.string() });
export const requestPasswordReset = (
  email: string,
  locale: 'fr' | 'ar' | 'en',
  origin: string,
  clientIp?: string,
) => call('/api/v1/auth/password/forgot', Accepted, { body: { email, locale, origin }, clientIp });
export const resetPassword = (token: string, password: string, clientIp?: string) =>
  call('/api/v1/auth/password/reset', Accepted, { body: { token, password }, clientIp });

/** Uploads the cover photo, or an extra photo with `target: 'gallery'`. */
/** Uploads (raw image) or removes the store logo. */
export async function changeSellerLogo(
  token: string,
  upload: { bytes: ArrayBuffer; contentType: string } | null,
): Promise<'ok' | 'invalid' | 'forbidden' | 'unavailable'> {
  try {
    const response = await fetch(
      new URL(
        upload ? '/api/v1/seller/logo' : '/api/v1/seller/logo/remove',
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': upload ? upload.contentType : 'application/json',
        },
        body: upload ? upload.bytes : '{}',
      },
    );
    if (response.ok || (!upload && response.status === 404)) return 'ok';
    if ([413, 415, 422].includes(response.status)) return 'invalid';
    if ([401, 403].includes(response.status)) return 'forbidden';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function uploadProductPhoto(
  token: string,
  productId: string,
  bytes: ArrayBuffer,
  contentType: string,
  target: 'image' | 'gallery' | 'proposal' = 'image',
): Promise<'ok' | 'invalid' | 'forbidden' | 'full' | 'unavailable'> {
  try {
    const response = await fetch(
      new URL(
        // `proposal`: productId is the id of a proposal awaiting review.
        target === 'proposal'
          ? `/api/v1/seller/product-submissions/${encodeURIComponent(productId)}/photos`
          : `/api/v1/seller/products/${encodeURIComponent(productId)}/${target}`,
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: { authorization: `Bearer ${token}`, 'content-type': contentType },
        body: bytes,
      },
    );
    if (response.ok) return 'ok';
    if (response.status === 409) return 'full';
    if ([413, 415, 422].includes(response.status)) return 'invalid';
    if ([401, 403, 404].includes(response.status)) return 'forbidden';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export const verifyEmail = (token: string) =>
  call('/api/v1/auth/email/verify', z.object({ status: z.literal('VERIFIED') }), {
    body: { token },
  });

const CustomerSignalSchema = z.object({
  phoneVerified: z.boolean(),
  /** False for guest orders until the buyer opens the emailed link. */
  emailVerified: z.boolean().optional(),
  deliveryPhoneVerified: z.boolean(),
  deliveredOrders: z.number().int(),
  failedDeliveries: z.number().int(),
  /** Last 90 days, account or delivery phone (2026-12-20). */
  recentFailedDeliveries: z.number().int().default(0),
  cancelledOrders: z.number().int(),
  accountAgeDays: z.number().int(),
  /** Live orders: the buyer's answer to the confirmation link (email, SMS when available). */
  buyerConfirmation: BuyerConfirmationSchema.nullish(),
});
export type CustomerSignal = z.infer<typeof CustomerSignalSchema>;
export const customerSignal = (token: string, sellerOrderId: string) =>
  call(
    `/api/v1/seller/orders/${encodeURIComponent(sellerOrderId)}/customer-signal`,
    CustomerSignalSchema,
    { token },
  ).catch(() => null);

/** Removes a photo from a proposal awaiting review. */
export async function removeProposalPhoto(
  token: string,
  submissionId: string,
  mediaId: string,
): Promise<boolean> {
  try {
    const response = await fetch(
      new URL(
        `/api/v1/seller/product-submissions/${encodeURIComponent(submissionId)}/photos/${encodeURIComponent(mediaId)}/remove`,
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { authorization: `Bearer ${token}` },
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

/** Removes an extra photo, or makes it the cover photo. */
export async function changeGalleryPhoto(
  token: string,
  productId: string,
  mediaId: string,
  change: 'remove' | 'cover',
): Promise<boolean> {
  try {
    const response = await fetch(
      new URL(
        `/api/v1/seller/products/${encodeURIComponent(productId)}/gallery/${encodeURIComponent(mediaId)}/${change}`,
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { authorization: `Bearer ${token}` },
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export async function removeProductPhoto(token: string, productId: string): Promise<boolean> {
  try {
    const response = await fetch(
      new URL(
        `/api/v1/seller/products/${encodeURIComponent(productId)}/image/remove`,
        apiOrigin(process.env),
      ),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { authorization: `Bearer ${token}` },
      },
    );
    return response.ok;
  } catch {
    return false;
  }
}

import { z } from 'zod';

import { AssuranceLevelSchema, IsoTimestampSchema, UuidSchema } from './primitives.js';

export const SessionSummarySchema = z
  .object({
    id: UuidSchema,
    deviceLabel: z.string().min(1).max(120).nullable(),
    assuranceLevel: AssuranceLevelSchema,
    issuedAt: IsoTimestampSchema,
    lastSeenAt: IsoTimestampSchema.nullable(),
    expiresAt: IsoTimestampSchema,
    current: z.boolean(),
  })
  .strict();

export const SessionListSchema = z
  .object({
    sessions: z.array(SessionSummarySchema).max(100),
  })
  .strict();

export const RevocationResultSchema = z
  .object({
    revokedCount: z.number().int().min(0),
  })
  .strict();

export const SessionRevokedV1PayloadSchema = z
  .object({
    userId: UuidSchema,
    sessionId: UuidSchema,
    revocationReason: z.string().min(1).max(120),
  })
  .strict();

export const SuspiciousLoginReasonCodeSchema = z.enum(['REFRESH_TOKEN_REUSE_DETECTED']);

export const SuspiciousLoginV1PayloadSchema = z
  .object({
    userId: UuidSchema,
    reasonCodes: z.array(SuspiciousLoginReasonCodeSchema).min(1).max(16),
    sessionId: UuidSchema,
    occurredAt: IsoTimestampSchema,
  })
  .strict();

export type SessionSummary = z.infer<typeof SessionSummarySchema>;
export type SessionList = z.infer<typeof SessionListSchema>;
export type RevocationResult = z.infer<typeof RevocationResultSchema>;
export type SessionRevokedV1Payload = z.infer<typeof SessionRevokedV1PayloadSchema>;
export type SuspiciousLoginReasonCode = z.infer<typeof SuspiciousLoginReasonCodeSchema>;
export type SuspiciousLoginV1Payload = z.infer<typeof SuspiciousLoginV1PayloadSchema>;

/**
 * Guests may order with a name and a phone only. Their account then carries a reserved address
 * under the `.invalid` top-level domain (RFC 2606): it can never receive mail, so no message is
 * ever sent to it, and screens show "no email" instead.
 */
export const GUEST_PLACEHOLDER_EMAIL_DOMAIN = 'guest.atlas-dz.invalid';
export const isPlaceholderEmail = (email: string): boolean =>
  email.toLowerCase().endsWith('.invalid');

/**
 * Phone accounts (owner, 2026-12-18): a client may sign up with an Algerian mobile instead of an
 * email. The account's sign-in address is then reserved and never mailed:
 * `213555123456@phone.atlas-dz.invalid`, unique like any email.
 */
export const PHONE_ACCOUNT_EMAIL_DOMAIN = 'phone.atlas-dz.invalid';
/** A mobile as stored for a phone account: 213 + 9 digits (05/06/07). Null when not one. */
export function accountPhone(raw: string): string | null {
  let digits = raw.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^0[5-7][0-9]{8}$/.test(digits)) digits = `213${digits.slice(1)}`;
  return /^213[5-7][0-9]{8}$/.test(digits) ? digits : null;
}
export const phoneAccountEmail = (phone: string): string =>
  `${phone}@${PHONE_ACCOUNT_EMAIL_DOMAIN}`;
/** « 0555 12 34 56 » for a phone account's sign-in address, null for any other address. */
export function phoneOfAccountEmail(email: string): string | null {
  const match = /^213([5-7][0-9]{8})@phone\.atlas-dz\.invalid$/i.exec(email);
  return match?.[1]
    ? `0${match[1]}`.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
    : null;
}

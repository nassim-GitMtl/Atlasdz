import type { Locale } from './i18n';

/**
 * « Agir comme cette boutique » (owner, 2026-12-22): an admin works in a shop's seller space for
 * one hour. Display only: the API decides what the session may do and when it ends.
 */

/** The admin's own sign-in, kept aside (httpOnly) while acting as the shop. */
export const RETURN_COOKIE = 'atlas_admin_return';
/** Which shop, its name and the end of the hour, for the red band. */
export const SUPPORT_COOKIE = 'atlas_support';

export interface SupportMode {
  readonly sellerId: string;
  readonly name: string;
  readonly endsAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const supportCookie = (mode: SupportMode) => encodeURIComponent(JSON.stringify(mode));

export function parseSupport(value: string | undefined): SupportMode | null {
  if (!value) return null;
  try {
    const raw: unknown = JSON.parse(decodeURIComponent(value));
    if (typeof raw !== 'object' || raw === null) return null;
    const { sellerId, name, endsAt } = raw as Record<string, unknown>;
    if (typeof sellerId !== 'string' || !UUID.test(sellerId)) return null;
    if (typeof name !== 'string' || name.length === 0 || name.length > 200) return null;
    if (typeof endsAt !== 'string' || Number.isNaN(Date.parse(endsAt))) return null;
    return { sellerId, name, endsAt };
  } catch {
    return null;
  }
}

export const minutesLeft = (endsAt: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 60_000));

export function supportBand(locale: Locale, name: string, minutes: number): string {
  if (minutes <= 0)
    return locale === 'ar'
      ? `وضع المسؤول انتهى — «${name}»`
      : locale === 'en'
        ? `ADMIN MODE ended — “${name}”`
        : `MODE ADMIN terminé — « ${name} »`;
  return locale === 'ar'
    ? `وضع المسؤول — أنت تعمل باسم «${name}» · ينتهي بعد ${minutes} دقيقة`
    : locale === 'en'
      ? `ADMIN MODE — you are acting as “${name}” · ends in ${minutes} min`
      : `MODE ADMIN — vous agissez comme « ${name} » · fin dans ${minutes} min`;
}

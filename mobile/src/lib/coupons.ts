import { parseDinars } from './quick-edit';
import type { SellerCoupon } from './types';

/** Validity choices offered when creating a code (days), `null` for no end date. */
export const COUPON_DURATIONS = [null, 7, 30, 90] as const;
export type CouponDuration = (typeof COUPON_DURATIONS)[number];

/** The API's cap on codes per shop (sellers.coupons, disabled ones included). */
export const COUPONS_PER_SELLER = 50;

export interface CouponDraft {
  /** « Automatique » (owner, 2026-12-11): every customer, no code; shown on the products. */
  readonly automatic?: boolean;
  readonly code: string;
  readonly percent: string;
  /** A code may take a fixed amount in dinars off instead (owner, 2026-12-18). */
  readonly amount?: string;
  readonly minimum: string;
  readonly maxUses: string;
  readonly days: CouponDuration;
  /** The last day, picked on the calendar (« yyyy-mm-dd »); it wins over `days`. */
  readonly until?: string;
}

export interface CouponInput {
  readonly automatic?: true;
  readonly code?: string;
  readonly percentOff?: number;
  readonly amountOffMinor?: number;
  readonly minSubtotalMinor: number;
  readonly maxUses?: number;
  readonly endsAt?: string;
}

/** The end of a « yyyy-mm-dd » day, Algiers time (UTC+1), as an ISO timestamp. */
export const endOfDay = (day: string) => new Date(`${day}T23:59:00+01:00`).toISOString();

/** End of the day `days` from `now`, Algiers time (UTC+1), as an ISO timestamp. */
export function endOfDayIn(days: number, now = Date.now()): string {
  return endOfDay(new Date(now + days * 86_400_000).toISOString().slice(0, 10));
}

/** The create request for a draft, or undefined when the API would refuse it. */
export function couponInput(draft: CouponDraft, now = Date.now()): CouponInput | undefined {
  const code = draft.code.trim().toUpperCase();
  if (!draft.automatic && !/^[A-Z0-9]{4,20}$/.test(code)) return undefined;
  const byAmount = !draft.automatic && (draft.amount ?? '').trim() !== '';
  const amountOffMinor = byAmount ? parseDinars(draft.amount ?? '') : undefined;
  if (byAmount && (amountOffMinor === undefined || amountOffMinor < 100)) return undefined;
  if (!byAmount && !/^\d{1,2}$/.test(draft.percent.trim())) return undefined;
  const percentOff = Number(draft.percent.trim());
  if (!byAmount && (percentOff < 1 || percentOff > 90)) return undefined;
  const minimum = draft.minimum.trim() === '' ? 0 : parseDinars(draft.minimum);
  if (minimum === undefined) return undefined;
  const uses = draft.maxUses.trim();
  if (uses !== '' && !/^\d{1,6}$/.test(uses)) return undefined;
  const maxUses = uses === '' ? undefined : Number(uses);
  if (maxUses !== undefined && (maxUses < 1 || maxUses > 100_000)) return undefined;
  return {
    ...(draft.automatic ? { automatic: true as const } : { code }),
    ...(byAmount ? { amountOffMinor } : { percentOff }),
    minSubtotalMinor: minimum,
    ...(maxUses === undefined ? {} : { maxUses }),
    ...(draft.until
      ? { endsAt: endOfDay(draft.until) }
      : draft.days === null
        ? {}
        : { endsAt: endOfDayIn(draft.days, now) }),
  };
}

/** What a customer gets when typing the code today. */
export function couponState(
  coupon: SellerCoupon,
  now = Date.now(),
): 'active' | 'disabled' | 'expired' | 'usedUp' {
  if (!coupon.active) return 'disabled';
  if (coupon.endsAt !== null && new Date(coupon.endsAt).getTime() <= now) return 'expired';
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) return 'usedUp';
  return 'active';
}

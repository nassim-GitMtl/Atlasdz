import { z } from 'zod';
import { UuidSchema } from './primitives.js';

/**
 * Shop set-up (owner, 2026-12-11): every shop, new and old, sees what is left to set up until
 * all steps are done. Computed from the shop's data on each read; nothing is stored.
 */
export const ONBOARDING_STEPS = [
  // Short sign-up: presentation and phone first, then the team approves the shop. Legal
  // details are no longer asked (owner, 2026-12-12); the shop phone took their place.
  'PROFILE',
  'PHONE',
  'APPROVED',
  'DELIVERY',
  'PRODUCTS',
  'DETAILS',
] as const;
export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number];
/** Products on sale a shop needs before its set-up counts as done. */
export const ONBOARDING_PRODUCTS_TARGET = 3;
/** Shop description length (French and Arabic) counted as filled in. */
export const ONBOARDING_SHOP_DESCRIPTION_MIN = 40;

export const OnboardingStepSchema = z
  .object({
    key: z.enum(ONBOARDING_STEPS),
    done: z.boolean(),
    /** PRODUCTS: products on sale; DETAILS: products still to complete. */
    count: z.number().int().min(0).optional(),
    /** DETAILS: the first product to complete (its proposal, opened in Mes produits). */
    fixSubmissionId: UuidSchema.nullish(),
  })
  .strict();
export const OnboardingSchema = z
  .object({
    steps: z.array(OnboardingStepSchema).length(ONBOARDING_STEPS.length),
    done: z.number().int().min(0),
    total: z.number().int().min(1),
  })
  .strict();
export type OnboardingStep = z.infer<typeof OnboardingStepSchema>;
export type Onboarding = z.infer<typeof OnboardingSchema>;

/**
 * A shop phone as stored (owner, 2026-12-12): 213 + the national number, mobile or landline.
 * « 0555 12 34 56 », « +213 21 23 45 67 » or « 00213… » are accepted; null when not Algerian.
 */
export function shopPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && (digits.length === 10 || digits.length === 9))
    digits = `213${digits.slice(1)}`;
  return /^213([5-7][0-9]{8}|[2-4][0-9]{7})$/.test(digits) ? digits : null;
}
/** « 0555 12 34 56 » / « 021 23 45 67 » from a stored shop phone. */
export function shopPhoneLocal(stored: string): string {
  const national = `0${stored.slice(3)}`;
  return national.length === 10
    ? national.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
    : national.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
}

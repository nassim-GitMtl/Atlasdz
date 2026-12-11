import { z } from 'zod';
import { UuidSchema } from './primitives.js';

/**
 * Shop set-up (owner, 2026-12-11): every shop, new and old, sees what is left to set up until
 * all steps are done. Computed from the shop's data on each read; nothing is stored.
 */
export const ONBOARDING_STEPS = [
  // Short sign-up: presentation and legal details first, then the team approves the shop.
  'PROFILE',
  'LEGAL',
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

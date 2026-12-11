import type { ProductSubmission } from '@/lib/types';

/** A description of 40+ characters in one language (same rule as the API, 2026-12-11). */
export const DESCRIPTION_MIN = 40;
/** Brand written for handmade or unbranded items. */
export const NO_BRAND = 'Sans marque';

/** What an approved product still lacks: a description of 40+ characters in one language. */
export function missingDetails(
  submission: Pick<ProductSubmission, 'specs' | 'description'>,
): 'description'[] {
  const longest = Math.max(
    submission.description.fr.trim().length,
    submission.description.ar.trim().length,
  );
  return longest < DESCRIPTION_MIN ? ['description'] : [];
}

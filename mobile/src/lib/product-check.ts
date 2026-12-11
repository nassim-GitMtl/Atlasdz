import type { ProductSubmission } from '@/lib/types';

/** French and Arabic descriptions: 80 characters or more (same rule as the API, 2026-12-11). */
export const DESCRIPTION_MIN = 80;
/** Brand written for handmade or unbranded items. */
export const NO_BRAND = 'Sans marque';

/** What an approved product still lacks: brand, model, long enough descriptions. */
export function missingDetails(
  submission: Pick<ProductSubmission, 'specs' | 'description'>,
): ('brand' | 'model' | 'description')[] {
  const stated = (key: 'brand' | 'model') =>
    (submission.specs ?? []).some((spec) => spec.key === key && spec.value.trim() !== '');
  const missing: ('brand' | 'model' | 'description')[] = [];
  if (!stated('brand')) missing.push('brand');
  if (!stated('model')) missing.push('model');
  if (
    submission.description.fr.trim().length < DESCRIPTION_MIN ||
    submission.description.ar.trim().length < DESCRIPTION_MIN
  )
    missing.push('description');
  return missing;
}

/** What the shop-review form says when Atlas DZ staff approve or refuse a shop and the API says no. */
export type ReviewError =
  'legal' | 'profile' | 'unauthorized' | 'forbidden' | 'conflict' | 'unavailable';

/**
 * An approval refused as incomplete (`format`) names only what is asked: the legal details and the
 * presentation while the legal switch is on, otherwise the presentation alone (owner, 2026-12-22).
 */
export function reviewError(code: string, decision: string, legalRequired: boolean): ReviewError {
  if (code === 'format' && decision === 'APPROVE') return legalRequired ? 'legal' : 'profile';
  if (code === 'unauthorized' || code === 'forbidden' || code === 'conflict') return code;
  return 'unavailable';
}

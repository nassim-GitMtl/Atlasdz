/**
 * Whether sellers must declare their legal identity (register, NIF, address, contacts) and
 * staff must check it before approval, with the "verified seller" badge (law 18-05 tools).
 * Off by default (owner decision, 2026-12-02: simple sign-up); kept, not deleted:
 * `ATLAS_SELLER_LEGAL_REQUIRED=true` on the API and Seller Center turns it all back on.
 */
export const SELLER_LEGAL_REQUIRED = Symbol('atlas.seller-legal-required');
export const sellerLegalRequiredFromEnv = (env: NodeJS.ProcessEnv = process.env) =>
  env['ATLAS_SELLER_LEGAL_REQUIRED'] === 'true';

/** Public catalogue replies without the legal block and the verified badge (feature hidden). */
export function withoutSellerLegal<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (key, field: unknown) =>
      key === 'legal' || key === 'verifiedAt' ? undefined : field,
    ),
  ) as T;
}

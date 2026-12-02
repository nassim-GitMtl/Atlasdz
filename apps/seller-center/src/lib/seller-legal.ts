/**
 * Server-only: whether sellers declare their legal identity (register, NIF, address, contacts)
 * and staff check it before approval, with the verified badge. Off by default (owner decision,
 * 2026-12-02: simple sign-up); `ATLAS_SELLER_LEGAL_REQUIRED=true` on the Seller Center and the
 * API turns it all back on.
 */
export const sellerLegalRequired = () => process.env['ATLAS_SELLER_LEGAL_REQUIRED'] === 'true';

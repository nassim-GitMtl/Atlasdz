-- Verified seller badge: staff record that they checked the seller's register document
-- (commerce register, craft or auto-entrepreneur card) and its tax number (NIF) against the
-- identity the seller declared. The checked values are kept, so the badge shows only while the
-- declared identity still matches them: a change of identity needs a new check. One row per
-- seller (the latest check); removing the badge deletes it, the audit log keeps the history.
CREATE TABLE sellers.legal_verifications (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  legal_name text NOT NULL,
  register_kind text COLLATE "C" NOT NULL,
  register_number text NOT NULL,
  tax_id text COLLATE "C" NOT NULL,
  verified_by uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

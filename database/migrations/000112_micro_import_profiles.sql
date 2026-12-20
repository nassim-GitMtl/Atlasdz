-- Micro-importation (decree 25-170, owner 2026-12-20): a shop that brings goods back from its
-- own trips declares its auto-entrepreneur card, NIF, ministry authorisation and BEA currency
-- account; staff check them before the "verified micro-importer" badge and trip pre-orders.
-- The card photo stays in this table (never a public /media URL): only staff can open it.

CREATE TABLE sellers.micro_import_profiles (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  card_number text CHECK (card_number IS NULL OR card_number ~ '^[A-Za-z0-9/ .-]{4,40}$'),
  tax_id text CHECK (tax_id IS NULL OR tax_id ~ '^[0-9]{15,20}$'),
  authorisation text CHECK (authorisation IS NULL OR char_length(btrim(authorisation)) BETWEEN 3 AND 60),
  bea_last4 text CHECK (bea_last4 IS NULL OR bea_last4 ~ '^[0-9]{4}$'),
  card_photo bytea CHECK (card_photo IS NULL OR octet_length(card_photo) BETWEEN 1 AND 3000000),
  -- DRAFT: being filled in; PENDING: sent to staff; VERIFIED / REFUSED: staff decision.
  status text COLLATE "C" NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING', 'VERIFIED', 'REFUSED')),
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 3 AND 500),
  submitted_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  submitted_at timestamptz,
  decided_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  decided_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (
    status = 'DRAFT'
    OR (card_number IS NOT NULL AND tax_id IS NOT NULL AND authorisation IS NOT NULL
        AND bea_last4 IS NOT NULL AND card_photo IS NOT NULL AND submitted_at IS NOT NULL)
  ),
  CHECK ((status IN ('VERIFIED', 'REFUSED')) = (decided_at IS NOT NULL)),
  CHECK (status <> 'REFUSED' OR reason IS NOT NULL)
);
CREATE INDEX micro_import_profiles_queue_idx
  ON sellers.micro_import_profiles (submitted_at) WHERE status = 'PENDING';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON sellers.micro_import_profiles TO atlas_app;
  END IF;
END $$;

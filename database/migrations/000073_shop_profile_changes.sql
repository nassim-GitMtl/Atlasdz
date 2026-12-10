-- Shops change their name, descriptions and logo themselves; customers see the change only
-- once staff approve it (the shop page keeps the current version meanwhile).

ALTER TABLE sellers.sellers
  ADD COLUMN description_en text
    CHECK (description_en IS NULL OR char_length(btrim(description_en)) BETWEEN 1 AND 8000);

CREATE TABLE sellers.profile_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  description_fr text NOT NULL CHECK (char_length(btrim(description_fr)) BETWEEN 1 AND 8000),
  description_ar text NOT NULL CHECK (char_length(btrim(description_ar)) BETWEEN 1 AND 8000),
  description_en text CHECK (description_en IS NULL OR char_length(btrim(description_en)) BETWEEN 1 AND 8000),
  -- KEEP the current logo, REPLACE it with logo_url (uploaded, not public until approved),
  -- or REMOVE it.
  logo_action text COLLATE "C" NOT NULL DEFAULT 'KEEP'
    CHECK (logo_action IN ('KEEP', 'REPLACE', 'REMOVE')),
  logo_url text CHECK (
    logo_url IS NULL
    OR logo_url ~ '^/media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
  ),
  status text COLLATE "C" NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REFUSED', 'CANCELLED')),
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 3 AND 500),
  submitted_by uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  decided_at timestamptz,
  CHECK ((logo_action = 'REPLACE') = (logo_url IS NOT NULL)),
  CHECK ((status = 'PENDING') = (decided_at IS NULL)),
  CHECK (status <> 'REFUSED' OR reason IS NOT NULL)
);
-- One waiting change per shop; a new one replaces it.
CREATE UNIQUE INDEX profile_changes_pending_idx
  ON sellers.profile_changes (seller_id) WHERE status = 'PENDING';
CREATE INDEX profile_changes_queue_idx
  ON sellers.profile_changes (submitted_at) WHERE status = 'PENDING';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON sellers.profile_changes TO atlas_app;
  END IF;
END $$;

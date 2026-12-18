-- Addresses on the account (owner, 2026-12-18): each order remembers its delivery details on the
-- client's account, so the app, the shop and a new phone offer them again, with the last commune
-- and delivery way first. At most 10 per client; deleted with the account.
CREATE TABLE commerce.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  recipient_name text NOT NULL CHECK (char_length(recipient_name) BETWEEN 2 AND 120),
  phone text COLLATE "C" NOT NULL CHECK (phone ~ '^\+?[0-9]{7,15}$'),
  -- The commune (or wilaya) as quoted; the list hides one that no longer exists.
  destination_id uuid NOT NULL,
  destination_name jsonb NOT NULL,
  wilaya_id uuid,
  wilaya_name jsonb,
  delivery_mode text COLLATE "C" NOT NULL CHECK (delivery_mode IN ('HOME', 'STOP_DESK')),
  last_used_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (user_id, recipient_name, phone, destination_id)
);
CREATE INDEX customer_addresses_recent_idx
  ON commerce.customer_addresses (user_id, last_used_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customer_addresses TO atlas_app;
  END IF;
END $$;

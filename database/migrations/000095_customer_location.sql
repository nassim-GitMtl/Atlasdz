-- The commune on the account (owner, 2026-12-18, feature 1): the commune a signed-in client picks
-- anywhere (header, product page, cart, checkout) is kept on the account, so a new browser, phone
-- or the app shows each shop's delivery price for it at once. One per client; only the commune.
CREATE TABLE commerce.customer_locations (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id) ON DELETE CASCADE,
  commune_id uuid NOT NULL REFERENCES locations.communes (id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customer_locations TO atlas_app;
  END IF;
END $$;

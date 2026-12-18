-- Wishlists on the account (owner, 2026-12-18, features 7 and 8): a client keeps several named
-- product lists (up to 20, 200 products each) and may share one through a private link (a random
-- token, switched off at any time). The heart on products stays a quick list on the device.
CREATE TABLE commerce.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  -- Set while the list is shared: whoever has the link can see its name and products.
  share_token text COLLATE "C" UNIQUE CHECK (share_token IS NULL OR share_token ~ '^[A-Za-z0-9_-]{22,64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX wishlists_customer_idx ON commerce.wishlists (customer_id, created_at);

CREATE TABLE commerce.wishlist_items (
  wishlist_id uuid NOT NULL REFERENCES commerce.wishlists (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (wishlist_id, product_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.wishlists TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.wishlist_items TO atlas_app;
  END IF;
END $$;

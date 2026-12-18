-- Follow shops (owner, 2026-12-18, feature 9): a client follows the shops they like and finds
-- their new products and current promotions on « Boutiques suivies », with how many products are
-- new since they last looked. The shop sees only its number of followers. Leaves with the account.
CREATE TABLE commerce.shop_follows (
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- When the client last opened « Boutiques suivies » (new products are counted after it).
  seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (customer_id, seller_id)
);
CREATE INDEX shop_follows_seller_idx ON commerce.shop_follows (seller_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.shop_follows TO atlas_app;
  END IF;
END $$;

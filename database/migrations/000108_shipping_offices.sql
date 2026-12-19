-- Shipping offices (owner, 2026-12-19): a shop keeps its courier offices (name, address, Google
-- Maps link). For an order collected at an office, the shop picks one; a copy is kept on the
-- order so the client sees the office and its map even if the shop edits its list later.
CREATE TABLE sellers.shipping_offices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  address text CHECK (address IS NULL OR char_length(btrim(address)) BETWEEN 2 AND 300),
  maps_url text CHECK (maps_url IS NULL OR (char_length(maps_url) <= 500
    AND maps_url ~ '^https://')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX shipping_offices_seller_idx ON sellers.shipping_offices (seller_id, created_at);

CREATE TABLE commerce.seller_order_offices (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  address text CHECK (address IS NULL OR char_length(btrim(address)) BETWEEN 2 AND 300),
  maps_url text CHECK (maps_url IS NULL OR (char_length(maps_url) <= 500
    AND maps_url ~ '^https://')),
  chosen_by uuid NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='atlas_app') THEN
    GRANT SELECT, INSERT, DELETE ON sellers.shipping_offices TO atlas_app;
    GRANT SELECT, INSERT, UPDATE ON commerce.seller_order_offices TO atlas_app;
  END IF;
END $$;

-- Managing revenue (approved canvas N4YeoSeMT77SwJbGX7eade): staff set how many promotions each
-- paid place takes at once (per category for category, similar products and banners), instead
-- of fixed numbers in the code. NULL: no limit (search shows 2 per search at random).
CREATE TABLE billing.place_limits (
  kind text PRIMARY KEY
    CHECK (kind IN ('SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER')),
  max_active integer CHECK (max_active IS NULL OR max_active BETWEEN 0 AND 1000),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT
);
INSERT INTO billing.place_limits (kind, max_active) VALUES
  ('SEARCH', NULL), ('CATEGORY', 4), ('HOME', 12), ('SHOP', 6), ('PRODUCT', 4), ('CART', 8),
  ('BANNER', 1);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, UPDATE ON billing.place_limits TO atlas_app;
  END IF;
END $$;

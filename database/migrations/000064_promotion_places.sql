-- Advertising, step A2 (approved canvas YEVnbbDVTb8z5Pbt2DvmNk): three new paid places, with
-- starting prices the owner changes in Admin > Revenus: similar products on product pages, "you
-- may also like" in the cart, and one category banner per category (by the week, reviewed by
-- staff for its headline).
ALTER TABLE billing.settings
  ADD COLUMN product_day_minor bigint NOT NULL DEFAULT 25000
    CHECK (product_day_minor BETWEEN 0 AND 100000000),
  ADD COLUMN cart_day_minor bigint NOT NULL DEFAULT 15000
    CHECK (cart_day_minor BETWEEN 0 AND 100000000),
  ADD COLUMN banner_week_minor bigint NOT NULL DEFAULT 500000
    CHECK (banner_week_minor BETWEEN 0 AND 100000000);

ALTER TABLE billing.promotions
  DROP CONSTRAINT promotions_kind_check,
  ADD CONSTRAINT promotions_kind_check
    CHECK (kind IN ('SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER')),
  -- The banner's line of text, written by the seller and checked by staff.
  ADD COLUMN headline text CHECK (headline IS NULL OR char_length(headline) BETWEEN 3 AND 80),
  ADD CONSTRAINT promotions_banner_headline CHECK ((kind = 'BANNER') = (headline IS NOT NULL));

-- A month with no billable sellers must still be closed exactly once.
CREATE TABLE billing.closed_months (
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO billing.closed_months (month) SELECT DISTINCT month FROM billing.statements;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT ON billing.closed_months TO atlas_app;
  END IF;
END $$;

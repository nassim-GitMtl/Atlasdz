-- Automatic shop discounts (owner, 2026-12-11): a discount the shop marks automatic applies to
-- every customer without a code (the best one when several), and is shown on its products.
ALTER TABLE sellers.coupons ADD COLUMN automatic boolean NOT NULL DEFAULT false;
CREATE INDEX coupons_automatic_idx ON sellers.coupons (seller_id) WHERE automatic AND active;

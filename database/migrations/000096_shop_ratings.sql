-- Shop ratings (owner, 2026-12-18, feature 5): after a delivered order the client rates the shop
-- itself (service, delivery, answers), 1 to 5 stars, once per shop order and changeable. Shown
-- with the count on the shop page and next to the shop on product pages. Leaves with the account.
CREATE TABLE commerce.shop_ratings (
  seller_order_id uuid PRIMARY KEY,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (seller_order_id, seller_id)
    REFERENCES commerce.seller_orders (id, seller_id) ON DELETE CASCADE,
  CHECK (updated_at >= created_at)
);
CREATE INDEX shop_ratings_seller_idx ON commerce.shop_ratings (seller_id);
CREATE INDEX shop_ratings_customer_idx ON commerce.shop_ratings (customer_id);

-- Only the buyer of a delivered shop order may rate it (as for product reviews).
CREATE FUNCTION commerce.check_shop_rating_eligibility() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM commerce.seller_orders so JOIN commerce.orders o ON o.id = so.order_id
    WHERE so.id = NEW.seller_order_id AND so.seller_id = NEW.seller_id
      AND o.customer_id = NEW.customer_id
      AND so.status IN ('DELIVERY_REPORTED', 'DELIVERED')
  ) THEN
    RAISE EXCEPTION 'Only the buyer of a delivered order can rate the shop';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER shop_rating_eligibility BEFORE INSERT ON commerce.shop_ratings
  FOR EACH ROW EXECUTE FUNCTION commerce.check_shop_rating_eligibility();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.shop_ratings TO atlas_app;
  END IF;
END $$;

-- Seller discount codes: a percentage off one seller's items in an order, optionally above a
-- minimum, capped in uses and ending at a date. Funded by the seller; counted when an order is
-- placed.
CREATE TABLE sellers.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  code text COLLATE "C" NOT NULL CHECK (code ~ '^[A-Z0-9]{4,20}$'),
  percent_off smallint NOT NULL CHECK (percent_off BETWEEN 1 AND 90),
  min_subtotal_minor bigint NOT NULL DEFAULT 0 CHECK (min_subtotal_minor BETWEEN 0 AND 2000000000),
  max_uses integer CHECK (max_uses IS NULL OR max_uses BETWEEN 1 AND 100000),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (seller_id, code),
  CHECK (max_uses IS NULL OR used_count <= max_uses),
  CHECK (ends_at IS NULL OR ends_at > created_at)
);

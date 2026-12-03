-- Revenue (owner request, 2026-12-03). With cash on delivery the seller collects the money, so
-- Atlas DZ bills sellers once a month: commission on delivered sales (0 % at launch), the Pro
-- plan, and paid promotions (sponsored products, featured shops). Sellers pay offline (CCP,
-- BaridiMob, transfer) and staff record the payment. A statement still unpaid after the grace
-- period pauses the shop's offers (billing_paused, hidden like holiday mode) until it is paid.
CREATE SCHEMA billing;

CREATE TABLE billing.settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  -- Basis points of the item price (100 = 1 %); delivery is never included.
  commission_bps integer NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 5000),
  pro_commission_bps integer NOT NULL DEFAULT 0 CHECK (pro_commission_bps BETWEEN 0 AND 5000),
  pro_price_minor bigint NOT NULL DEFAULT 250000 CHECK (pro_price_minor BETWEEN 0 AND 100000000),
  free_offer_limit integer NOT NULL DEFAULT 30 CHECK (free_offer_limit BETWEEN 1 AND 100000),
  search_day_minor bigint NOT NULL DEFAULT 20000 CHECK (search_day_minor BETWEEN 0 AND 100000000),
  category_day_minor bigint NOT NULL DEFAULT 15000
    CHECK (category_day_minor BETWEEN 0 AND 100000000),
  home_day_minor bigint NOT NULL DEFAULT 40000 CHECK (home_day_minor BETWEEN 0 AND 100000000),
  featured_week_minor bigint NOT NULL DEFAULT 300000
    CHECK (featured_week_minor BETWEEN 0 AND 100000000),
  grace_days integer NOT NULL DEFAULT 15 CHECK (grace_days BETWEEN 1 AND 90),
  -- Where sellers pay (CCP and key, RIP for BaridiMob, bank): shown on every statement.
  payment_details text NOT NULL DEFAULT '' CHECK (char_length(payment_details) <= 1000),
  updated_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO billing.settings (singleton) VALUES (true);

-- A category's own rate (instead of the marketplace one); a seller's own rate wins over both.
CREATE TABLE billing.category_commissions (
  category_id uuid PRIMARY KEY REFERENCES catalog.categories (id) ON DELETE CASCADE,
  commission_bps integer NOT NULL CHECK (commission_bps BETWEEN 0 AND 5000)
);

ALTER TABLE sellers.sellers
  ADD COLUMN plan text NOT NULL DEFAULT 'FREE' CHECK (plan IN ('FREE', 'PRO')),
  ADD COLUMN commission_bps integer CHECK (commission_bps IS NULL OR commission_bps BETWEEN 0 AND 5000),
  ADD COLUMN billing_paused boolean NOT NULL DEFAULT false;

-- Paid visibility: a product at the top of search, of its category or on the home page, or the
-- shop among the featured shops. Requested by the seller, priced at request time, started by
-- staff; always shown with the word "Sponsorisé".
CREATE TABLE billing.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('SEARCH', 'CATEGORY', 'HOME', 'SHOP')),
  offer_id uuid REFERENCES offers.offers (id) ON DELETE CASCADE,
  days integer NOT NULL CHECK (days BETWEEN 1 AND 90),
  price_minor bigint NOT NULL CHECK (price_minor BETWEEN 0 AND 1000000000),
  status text NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'ACTIVE', 'REJECTED', 'ENDED', 'CANCELLED')),
  starts_at timestamptz,
  ends_at timestamptz,
  views integer NOT NULL DEFAULT 0 CHECK (views >= 0),
  clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  decided_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  decided_at timestamptz,
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind = 'SHOP') = (offer_id IS NULL)),
  CHECK (status NOT IN ('ACTIVE', 'ENDED') OR (starts_at IS NOT NULL AND ends_at > starts_at))
);
CREATE INDEX promotions_live ON billing.promotions (kind, status, ends_at);
CREATE INDEX promotions_seller ON billing.promotions (seller_id, created_at DESC);

-- One statement per seller and month, written when the month closes; paid offline.
CREATE TABLE billing.statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  reference text COLLATE "C" NOT NULL UNIQUE CHECK (reference ~ '^ATL-[0-9]{4}-[0-9]{2}-[A-Z0-9]{6}$'),
  delivered_orders integer NOT NULL CHECK (delivered_orders >= 0),
  sales_minor bigint NOT NULL CHECK (sales_minor >= 0),
  commission_minor bigint NOT NULL CHECK (commission_minor >= 0),
  promotions_minor bigint NOT NULL CHECK (promotions_minor >= 0),
  plan_minor bigint NOT NULL CHECK (plan_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor = commission_minor + promotions_minor + plan_minor),
  status text NOT NULL CHECK (status IN ('DUE', 'PAID', 'NOTHING_DUE')),
  due_at timestamptz NOT NULL,
  paid_at timestamptz,
  paid_method text CHECK (paid_method IS NULL OR paid_method IN ('CCP', 'BARIDIMOB', 'TRANSFER', 'CASH', 'OTHER')),
  recorded_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (seller_id, month),
  CHECK ((status = 'PAID') = (paid_at IS NOT NULL)),
  CHECK (status <> 'NOTHING_DUE' OR total_minor = 0)
);

-- The API's data role (VPS and test copy) uses the new schema; absent locally.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT USAGE ON SCHEMA billing TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA billing TO atlas_app;
  END IF;
END $$;

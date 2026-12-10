-- Billing restructure (approved 2026-12-10): staff approve every Pro subscription and
-- promotion; bills count the days used (Pro: monthly price × days / days in the month;
-- promotions: their daily price × days running in the month), one line per item with dates.
-- Per shop, staff set their own place prices, a promotion discount, the places allowed.

-- Pro subscriptions: requested by the shop, active from the day staff approve, ended on the
-- day staff approve going back to Free. sellers.plan stays the plan in force (other rules use it).
CREATE TABLE billing.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  plan text COLLATE "C" NOT NULL DEFAULT 'PRO' CHECK (plan = 'PRO'),
  status text COLLATE "C" NOT NULL
    CHECK (status IN ('REQUESTED', 'ACTIVE', 'ENDED', 'REJECTED', 'CANCELLED')),
  monthly_price_minor bigint NOT NULL CHECK (monthly_price_minor BETWEEN 0 AND 100000000),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  requested_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  starts_at timestamptz,
  ends_at timestamptz,
  -- The shop asked to go back to Free; staff decide.
  end_requested_at timestamptz,
  decided_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  decided_at timestamptz,
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 300),
  CHECK ((status IN ('ACTIVE', 'ENDED')) = (starts_at IS NOT NULL)),
  CHECK ((status = 'ENDED') = (ends_at IS NOT NULL)),
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CHECK (end_requested_at IS NULL OR status = 'ACTIVE')
);
CREATE UNIQUE INDEX subscriptions_one_open_idx
  ON billing.subscriptions (seller_id) WHERE status IN ('REQUESTED', 'ACTIVE');
CREATE INDEX subscriptions_period_idx ON billing.subscriptions (seller_id, starts_at, ends_at);
CREATE INDEX subscriptions_waiting_idx ON billing.subscriptions (requested_at)
  WHERE status = 'REQUESTED' OR end_requested_at IS NOT NULL;

-- A shop's own promotion terms (missing: standard prices, every place allowed).
CREATE TABLE billing.seller_terms (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  promo_discount_bps integer NOT NULL DEFAULT 0 CHECK (promo_discount_bps BETWEEN 0 AND 10000),
  updated_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE billing.seller_places (
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  kind text COLLATE "C" NOT NULL
    CHECK (kind IN ('SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER')),
  allowed boolean NOT NULL DEFAULT true,
  -- The shop's own price for the place's unit (a day; a week for SHOP and BANNER); null: standard.
  price_minor bigint CHECK (price_minor IS NULL OR price_minor BETWEEN 0 AND 100000000),
  PRIMARY KEY (seller_id, kind)
);

-- One line per billed item, written with the monthly bill.
CREATE TABLE billing.statement_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id uuid NOT NULL REFERENCES billing.statements (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  kind text COLLATE "C" NOT NULL CHECK (kind IN ('PLAN', 'PROMOTION', 'COMMISSION', 'CREDIT')),
  ref_id uuid,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 300),
  starts_on date,
  ends_on date,
  days integer CHECK (days IS NULL OR days >= 0),
  unit_minor bigint CHECK (unit_minor IS NULL OR unit_minor >= 0),
  amount_minor bigint NOT NULL,
  UNIQUE (statement_id, position)
);

-- Promotions approved from now on are billed by the days they run in each month; those
-- approved before keep the old rule (their whole price in the month approved), never twice.
ALTER TABLE billing.settings ADD COLUMN days_billing_from timestamptz;
UPDATE billing.settings SET days_billing_from = clock_timestamp();
ALTER TABLE billing.settings ALTER COLUMN days_billing_from SET NOT NULL;

-- Shops already on Pro: an active subscription from the start of this month (Algiers), so
-- this month's bill stays what it was.
INSERT INTO billing.subscriptions (seller_id, status, monthly_price_minor, starts_at, decided_at,
  requested_at)
SELECT s.id, 'ACTIVE', b.pro_price_minor,
  date_trunc('month', clock_timestamp() AT TIME ZONE 'Africa/Algiers') AT TIME ZONE 'Africa/Algiers',
  clock_timestamp(),
  date_trunc('month', clock_timestamp() AT TIME ZONE 'Africa/Algiers') AT TIME ZONE 'Africa/Algiers'
FROM sellers.sellers s CROSS JOIN billing.settings b
WHERE s.plan = 'PRO';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON billing.subscriptions, billing.seller_terms,
      billing.statement_lines TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON billing.seller_places TO atlas_app;
  END IF;
END $$;

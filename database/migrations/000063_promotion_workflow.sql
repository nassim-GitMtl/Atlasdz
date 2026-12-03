-- Advertising, step A1 (approved canvas YEVnbbDVTb8z5Pbt2DvmNk): promotions can start by
-- themselves (staff switch), on a chosen day, renew at the end, come in packs, pause while the
-- product is sold out, and orders placed after a sponsored click are credited to them.
ALTER TABLE billing.settings
  -- Months before billing began (this migration) are never billed: the plan fee is taken from
  -- the plan at month end, which says nothing about earlier months.
  ADD COLUMN billing_starts_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Algiers')::date,
  ADD COLUMN auto_start boolean NOT NULL DEFAULT true,
  ADD COLUMN pack_discount_bps integer NOT NULL DEFAULT 2000
    CHECK (pack_discount_bps BETWEEN 0 AND 9000);

ALTER TABLE billing.promotions
  DROP CONSTRAINT promotions_status_check,
  ADD CONSTRAINT promotions_status_check
    CHECK (status IN ('REQUESTED', 'SCHEDULED', 'ACTIVE', 'REJECTED', 'ENDED', 'CANCELLED')),
  -- Requested first day (Algiers); null: as soon as possible.
  ADD COLUMN starts_on date,
  ADD COLUMN auto_renew boolean NOT NULL DEFAULT false,
  -- The promotions bought together in one pack share this id.
  ADD COLUMN pack_id uuid,
  ADD COLUMN renewed_from uuid REFERENCES billing.promotions (id) ON DELETE SET NULL,
  -- Set while the product is sold out: the days stop counting until it is back.
  ADD COLUMN paused_at timestamptz,
  ADD COLUMN ending_notified boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT promotions_paused_active CHECK (paused_at IS NULL OR status = 'ACTIVE');

CREATE INDEX promotions_pack ON billing.promotions (pack_id) WHERE pack_id IS NOT NULL;

-- One row per click on a sponsored link; the shop keeps only its id in a cookie.
CREATE TABLE billing.promotion_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id uuid NOT NULL REFERENCES billing.promotions (id) ON DELETE CASCADE,
  clicked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attributed boolean NOT NULL DEFAULT false
);
CREATE INDEX promotion_clicks_time ON billing.promotion_clicks (clicked_at);

-- A seller order placed within 7 days of a click, with the promoted items' value.
CREATE TABLE billing.promotion_orders (
  promotion_id uuid NOT NULL REFERENCES billing.promotions (id) ON DELETE CASCADE,
  seller_order_id uuid NOT NULL REFERENCES commerce.seller_orders (id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 0 AND 100000000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (promotion_id, seller_order_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON billing.promotion_clicks, billing.promotion_orders
      TO atlas_app;
  END IF;
END $$;

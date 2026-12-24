-- « Bilan » (owner, 2026-12-24): what a shop really earns. Its purchase prices and expenses are
-- private to the shop: never on offers, orders or public pages.
CREATE TABLE sellers.offer_costs (
  offer_id uuid NOT NULL REFERENCES offers.offers (id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  -- Paid by the shop for one piece. A new price only counts for the orders placed after it.
  valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
  cost_minor bigint NOT NULL CHECK (cost_minor BETWEEN 0 AND 2000000000),
  PRIMARY KEY (offer_id, valid_from)
);
CREATE INDEX offer_costs_seller_idx ON sellers.offer_costs (seller_id);

CREATE TABLE sellers.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  category text COLLATE "C" NOT NULL
    CHECK (category IN ('ADS', 'PACKAGING', 'DELIVERY', 'SALARY', 'RENT', 'TAX', 'OTHER')),
  amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 1 AND 100000000000),
  spent_on date NOT NULL,
  -- Rent, salary…: counted every month from `spent_on`, until `ends_before` (first day not counted).
  monthly boolean NOT NULL DEFAULT false,
  ends_before date CHECK (ends_before IS NULL OR (monthly AND ends_before > spent_on)),
  note text CHECK (char_length(btrim(note)) BETWEEN 1 AND 200),
  created_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX expenses_seller_idx ON sellers.expenses (seller_id, spent_on);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON sellers.offer_costs, sellers.expenses TO atlas_app;
  END IF;
END $$;

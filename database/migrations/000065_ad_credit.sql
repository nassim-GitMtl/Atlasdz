-- Offline prepaid advertising credit. A declaration is not money: staff must confirm receipt.
CREATE TABLE billing.ad_wallets (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers(id) ON DELETE RESTRICT,
  balance_minor bigint NOT NULL DEFAULT 0 CHECK (balance_minor BETWEEN 0 AND 100000000000)
);
CREATE TABLE billing.ad_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 100 AND 100000000),
  method text NOT NULL CHECK (method IN ('CCP','BARIDIMOB','TRANSFER')),
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','CONFIRMED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid REFERENCES identity.users(id) ON DELETE RESTRICT,
  UNIQUE (seller_id, method, reference),
  CHECK ((status='REQUESTED') = (decided_at IS NULL))
);
ALTER TABLE billing.statements ADD COLUMN ad_credit_minor bigint NOT NULL DEFAULT 0
  CHECK (ad_credit_minor >= 0 AND ad_credit_minor <= promotions_minor);
ALTER TABLE billing.statements DROP CONSTRAINT statements_check,
  ADD CONSTRAINT statements_total_minor_check CHECK (
    total_minor = commission_minor + promotions_minor + plan_minor - ad_credit_minor
  );
CREATE TABLE billing.ad_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  topup_id uuid UNIQUE REFERENCES billing.ad_topups(id) ON DELETE RESTRICT,
  statement_id uuid UNIQUE REFERENCES billing.statements(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((amount_minor > 0 AND topup_id IS NOT NULL AND statement_id IS NULL)
    OR (amount_minor < 0 AND topup_id IS NULL AND statement_id IS NOT NULL))
);
CREATE INDEX ad_topups_pending ON billing.ad_topups(created_at) WHERE status='REQUESTED';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON billing.ad_wallets, billing.ad_topups TO atlas_app;
    GRANT SELECT, INSERT ON billing.ad_credit_ledger TO atlas_app;
  END IF;
END $$;

-- Shops collect cash on delivery (owner, 2026-12-10): a parcel goes out on the shop's own
-- courier account, so the courier pays the shop. At checkout each shop offers the couriers it
-- connected, priced from its own account (from its pickup wilaya) plus the Atlas DZ fee.
-- The shop's connection (sellers.courier_accounts) gets a twin here, owned by the shop, so the
-- same price reader serves it; Atlas DZ's own accounts (seller_id null) stay as a reference.
ALTER TABLE platform.courier_accounts
  ADD COLUMN seller_id uuid REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  -- The shop connection this twin mirrors (re-mirrored when the shop reconnects).
  ADD COLUMN source_connected_at timestamptz,
  ADD CONSTRAINT courier_accounts_twin_check
    CHECK ((seller_id IS NULL) = (source_connected_at IS NULL));

DROP INDEX platform.courier_accounts_one_idx;
-- One account per courier for Atlas DZ, and one per courier per shop.
CREATE UNIQUE INDEX courier_accounts_one_idx
  ON platform.courier_accounts (
    coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid),
    provider,
    coalesce(host, '')
  );
CREATE INDEX courier_accounts_seller_idx ON platform.courier_accounts (seller_id)
  WHERE seller_id IS NOT NULL;

-- The Atlas DZ fee is in the delivery price the customer pays the shop with the cash: the shop
-- owes it back, on its monthly bill (one line: delivered parcels with an Atlas DZ courier price).
ALTER TABLE billing.statements
  ADD COLUMN courier_fees_minor bigint NOT NULL DEFAULT 0 CHECK (courier_fees_minor >= 0);
ALTER TABLE billing.statements DROP CONSTRAINT statements_total_minor_check,
  ADD CONSTRAINT statements_total_minor_check CHECK (
    total_minor = commission_minor + promotions_minor + plan_minor + courier_fees_minor
      - ad_credit_minor
  );
ALTER TABLE billing.statement_lines DROP CONSTRAINT statement_lines_kind_check,
  ADD CONSTRAINT statement_lines_kind_check
    CHECK (kind IN ('PLAN', 'PROMOTION', 'COMMISSION', 'COURIER_FEE', 'CREDIT'));

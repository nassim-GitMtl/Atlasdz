-- The shop chooses the courier when it accepts an order (owner, 2026-12-12); the client only
-- picks home or office. A shop keeps a default courier, preselected at acceptance.
-- A choice: {"kind":"OWN","provider":"yalidine"|"ecotrack"} (the shop's own account),
-- {"kind":"ATLAS","accountId":…} (an Atlas DZ courier), {"kind":"SHOP"} (the shop delivers) or
-- {"kind":"OTHER","name":…} (another company).
ALTER TABLE sellers.sellers ADD COLUMN default_carrier jsonb
  CHECK (default_carrier IS NULL OR (jsonb_typeof(default_carrier) = 'object'
    AND default_carrier->>'kind' IN ('OWN', 'ATLAS', 'SHOP', 'OTHER')));

CREATE TABLE commerce.seller_order_carriers (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id),
  choice jsonb NOT NULL CHECK (jsonb_typeof(choice) = 'object'
    AND choice->>'kind' IN ('OWN', 'ATLAS', 'SHOP', 'OTHER')),
  -- The name shown to the shop and the client (« Yalidine », « Livraison par la boutique »…).
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 80),
  chosen_by uuid NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON commerce.seller_order_carriers TO atlas_app;
  END IF;
END $$;

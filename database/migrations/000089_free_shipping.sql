-- Free shipping (owner, 2026-12-12): a shop offers « Livraison gratuite dès X DA » on home
-- delivery, office (stop desk) delivery or both, in every wilaya or chosen ones. The shipping
-- fee of that shop's part of a quote is 0 once its items reach the amount.
CREATE TABLE sellers.free_shipping (
  seller_id uuid PRIMARY KEY REFERENCES sellers.sellers (id),
  enabled boolean NOT NULL DEFAULT true,
  min_subtotal_minor bigint NOT NULL CHECK (min_subtotal_minor BETWEEN 0 AND 2000000000),
  modes text COLLATE "C" NOT NULL DEFAULT 'BOTH' CHECK (modes IN ('BOTH', 'HOME', 'DESK')),
  -- Empty: every wilaya.
  wilaya_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(wilaya_ids) <= 69),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON sellers.free_shipping TO atlas_app;
  END IF;
END $$;

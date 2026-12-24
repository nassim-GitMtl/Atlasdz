-- « Retours » (owner, 2026-12-24): a parcel the customer did not take comes back to the shop. The
-- shop says why, follows it until it is back (or lost), puts the good pieces back in stock and
-- notes what the return cost. The order itself stays « Échec de livraison ».
CREATE TABLE commerce.parcel_returns (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  reason text COLLATE "C" NOT NULL
    CHECK (reason IN ('REFUSED', 'UNREACHABLE', 'WRONG_ADDRESS', 'CARRIER', 'OTHER')),
  stage text COLLATE "C" NOT NULL DEFAULT 'RETURNING'
    CHECK (stage IN ('RETURNING', 'RECEIVED', 'LOST')),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  closed_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  -- What the courier charged the shop for the return.
  fee_minor bigint CHECK (fee_minor BETWEEN 0 AND 100000000),
  note text CHECK (char_length(btrim(note)) BETWEEN 1 AND 300),
  -- Pieces put back in stock, per offer: [{"offerId": …, "restocked": n}].
  items jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array'),
  -- The shop was reminded that the parcel is still not back.
  reminded_at timestamptz,
  CHECK ((stage = 'RETURNING') = (closed_at IS NULL))
);
CREATE INDEX parcel_returns_shop_idx ON commerce.parcel_returns (seller_id, stage, opened_at);
CREATE INDEX parcel_returns_open_idx ON commerce.parcel_returns (opened_at) WHERE stage = 'RETURNING';

-- Stock goes back once: a received parcel is final.
CREATE FUNCTION commerce.protect_parcel_return() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Parcel returns cannot be deleted'; END IF;
  IF OLD.stage = 'RECEIVED' AND (to_jsonb(NEW) - 'closed_by') <> (to_jsonb(OLD) - 'closed_by') THEN
    RAISE EXCEPTION 'A received parcel is final';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER parcel_return_final BEFORE UPDATE OR DELETE ON commerce.parcel_returns
  FOR EACH ROW EXECUTE FUNCTION commerce.protect_parcel_return();

-- Parcels that failed before this: still to be received, so their stock is not lost.
INSERT INTO commerce.parcel_returns (seller_order_id, seller_id, reason, opened_at)
SELECT id, seller_id, 'OTHER', COALESCE(closed_at, clock_timestamp())
FROM commerce.seller_orders WHERE status = 'DELIVERY_FAILED';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON commerce.parcel_returns TO atlas_app;
  END IF;
END $$;

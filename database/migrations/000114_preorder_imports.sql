-- Pre-orders with a deposit and an import list (owner, 2026-12-20, mockups approved):
-- a pre-order offer asks for a deposit (% of the price); the shop accepts a pre-order once it
-- has received the deposit (it collects it itself: Atlas DZ receives no money) and types the
-- amount. The accepted pre-order goes on the shop's import list: TO_BUY, then BOUGHT, then
-- ARRIVED in Algeria; only then does it follow the usual order flow (prepare, ship, deliver).
-- The client may cancel an accepted pre-order until the shop marks it bought.

ALTER TABLE offers.offers
  ADD COLUMN preorder_deposit_percent smallint
    CHECK (preorder_deposit_percent IS NULL OR preorder_deposit_percent BETWEEN 5 AND 100);

CREATE TABLE commerce.preorder_imports (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  deposit_minor integer NOT NULL CHECK (deposit_minor BETWEEN 1 AND 2000000000),
  stage text COLLATE "C" NOT NULL DEFAULT 'TO_BUY'
    CHECK (stage IN ('TO_BUY', 'BOUGHT', 'ARRIVED')),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  bought_at timestamptz,
  arrived_at timestamptz,
  CHECK ((stage = 'TO_BUY') = (bought_at IS NULL)),
  CHECK ((stage = 'ARRIVED') = (arrived_at IS NOT NULL))
);
CREATE INDEX preorder_imports_seller_idx ON commerce.preorder_imports (seller_id, stage);

-- Stages only move forward; the deposit and owner never change.
CREATE FUNCTION commerce.protect_preorder_import() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Pre-order imports cannot be deleted'; END IF;
  IF NEW.seller_order_id IS DISTINCT FROM OLD.seller_order_id
    OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
    OR NEW.deposit_minor IS DISTINCT FROM OLD.deposit_minor
    OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
    OR NOT ((OLD.stage = 'TO_BUY' AND NEW.stage = 'BOUGHT')
      OR (OLD.stage = 'BOUGHT' AND NEW.stage = 'ARRIVED')) THEN
    RAISE EXCEPTION 'Invalid pre-order import change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER preorder_import_lifecycle BEFORE UPDATE OR DELETE ON commerce.preorder_imports
  FOR EACH ROW EXECUTE FUNCTION commerce.protect_preorder_import();

-- Seller orders (from 000106) gain two rules: an accepted pre-order may be cancelled while it is
-- still to buy, and a pre-order is prepared only once it arrived.
CREATE OR REPLACE FUNCTION commerce.protect_order_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME IN ('checkout_quotes','orders') THEN
    -- The one change allowed: a guest's order moving to the account it belongs to (000106).
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'customer_id') = (to_jsonb(OLD) - 'customer_id')
      AND EXISTS (SELECT 1 FROM identity.users g WHERE g.id = OLD.customer_id AND g.guest)
      AND EXISTS (SELECT 1 FROM identity.users a WHERE a.id = NEW.customer_id AND NOT a.guest) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Order/quote snapshots are immutable';
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Order history cannot be deleted'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.order_id IS DISTINCT FROM OLD.order_id
    OR NEW.seller_id IS DISTINCT FROM OLD.seller_id OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
    OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.acceptance_deadline IS DISTINCT FROM OLD.acceptance_deadline
    OR (OLD.shipment IS NOT NULL AND NEW.shipment IS DISTINCT FROM OLD.shipment)
    OR (OLD.rejection_reason IS NOT NULL AND NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason) THEN
    RAISE EXCEPTION 'Seller-order snapshots are immutable';
  END IF;
  IF NEW.row_version <> OLD.row_version+1 OR NOT (
    (OLD.status='AWAITING_SELLER' AND NEW.status IN ('ACCEPTED','REJECTED','CANCELLED','EXPIRED')) OR
    (OLD.status='ACCEPTED' AND NEW.status='PREPARING') OR
    (OLD.status='ACCEPTED' AND NEW.status='CANCELLED' AND EXISTS (SELECT 1
      FROM commerce.preorder_imports p WHERE p.seller_order_id=OLD.id AND p.stage='TO_BUY')) OR
    (OLD.status='PREPARING' AND NEW.status='SHIPPED') OR
    (OLD.status='SHIPPED' AND NEW.status IN ('DELIVERY_REPORTED','DELIVERY_FAILED')) OR
    (OLD.status='DELIVERY_REPORTED' AND NEW.status='DELIVERED')) THEN
    RAISE EXCEPTION 'Invalid seller-order transition';
  END IF;
  IF NEW.status='PREPARING' AND EXISTS (SELECT 1 FROM commerce.preorder_imports p
    WHERE p.seller_order_id=OLD.id AND p.stage<>'ARRIVED') THEN
    RAISE EXCEPTION 'Pre-order not arrived yet';
  END IF;
  IF NEW.status='ACCEPTED' AND OLD.acceptance_deadline <= clock_timestamp() THEN
    RAISE EXCEPTION 'Acceptance deadline has expired';
  END IF;
  RETURN NEW;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON commerce.preorder_imports TO atlas_app;
  END IF;
END $$;

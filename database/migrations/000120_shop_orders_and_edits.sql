-- Orders the shop creates and edits (owner, 2026-12-22, canvas WtQkxBs8XARXud9ALwRAL2 approved).
-- A shop records a sale it received by phone, WhatsApp, Instagram, Facebook or in its shop: the
-- order is accepted at once, its stock reserved, and it follows the usual flow. No commission is
-- charged on these orders. A shop may change an order's products, prices, packs, discount and
-- delivery fee until it ships, and its address and phone at any time before delivery; every
-- change keeps the previous version (who, when, why). The client is told; nothing is erased.

-- Where the sale came from: ONLINE for orders placed on Atlas DZ.
ALTER TABLE commerce.seller_orders
  ADD COLUMN source text COLLATE "C" NOT NULL DEFAULT 'ONLINE'
    CHECK (source IN ('ONLINE', 'PHONE', 'WHATSAPP', 'INSTAGRAM', 'FACEBOOK', 'STORE')),
  -- 0 for the order as placed, then +1 per edit by the shop.
  ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision BETWEEN 0 AND 1000),
  -- The address and phone the shop corrected (null: the ones given at checkout).
  ADD COLUMN delivery_contact jsonb CHECK (delivery_contact IS NULL OR jsonb_typeof(delivery_contact) = 'object');

-- The versions an order had before each edit, append-only.
CREATE TABLE commerce.seller_order_revisions (
  seller_order_id uuid NOT NULL REFERENCES commerce.seller_orders (id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  previous_snapshot jsonb NOT NULL CHECK (jsonb_typeof(previous_snapshot) = 'object'),
  previous_contact jsonb CHECK (previous_contact IS NULL OR jsonb_typeof(previous_contact) = 'object'),
  reason text COLLATE "C" NOT NULL
    CHECK (reason IN ('CUSTOMER_REQUEST', 'OUT_OF_STOCK', 'GOODWILL', 'CORRECTION', 'OTHER')),
  actor_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  PRIMARY KEY (seller_order_id, revision)
);
CREATE TRIGGER immutable_seller_order_revisions BEFORE UPDATE OR DELETE ON commerce.seller_order_revisions
  FOR EACH ROW EXECUTE FUNCTION commerce.protect_order_history();

-- An edit releases the order's reservations and reserves its new items under the new revision.
ALTER TABLE commerce.stock_reservations ADD COLUMN revision integer NOT NULL DEFAULT 0;
ALTER TABLE commerce.stock_reservations DROP CONSTRAINT stock_reservations_pkey;
ALTER TABLE commerce.stock_reservations ADD PRIMARY KEY (seller_order_id, offer_id, revision);

-- Seller orders (from 000114) gain the shop's edit: same status, version +1, revision +1, before
-- shipping, with the previous version recorded. After shipping only the contact may change.
CREATE OR REPLACE FUNCTION commerce.protect_order_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
    OR NEW.seller_id IS DISTINCT FROM OLD.seller_id OR NEW.source IS DISTINCT FROM OLD.source
    OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.acceptance_deadline IS DISTINCT FROM OLD.acceptance_deadline
    OR (OLD.shipment IS NOT NULL AND NEW.shipment IS DISTINCT FROM OLD.shipment)
    OR (OLD.rejection_reason IS NOT NULL AND NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason) THEN
    RAISE EXCEPTION 'Seller-order snapshots are immutable';
  END IF;
  -- The shop's edit (000120).
  IF NEW.revision <> OLD.revision OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
    OR NEW.delivery_contact IS DISTINCT FROM OLD.delivery_contact THEN
    IF NEW.status <> OLD.status OR NEW.row_version <> OLD.row_version+1 OR NEW.revision <> OLD.revision+1
      OR NOT EXISTS (SELECT 1 FROM commerce.seller_order_revisions r
        WHERE r.seller_order_id = OLD.id AND r.revision = NEW.revision) THEN
      RAISE EXCEPTION 'Seller-order edits must be recorded';
    END IF;
    IF NEW.snapshot IS DISTINCT FROM OLD.snapshot
      AND OLD.status NOT IN ('AWAITING_SELLER','ACCEPTED','PREPARING') THEN
      RAISE EXCEPTION 'Order items cannot change after shipping';
    END IF;
    IF OLD.status NOT IN ('AWAITING_SELLER','ACCEPTED','PREPARING','SHIPPED') THEN
      RAISE EXCEPTION 'Closed orders cannot change';
    END IF;
    RETURN NEW;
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

-- History (from 000087) gains the shop's own order (SHOP_CREATED, by the shop) and its edits.
ALTER TABLE commerce.seller_order_history DROP CONSTRAINT seller_order_history_check;
ALTER TABLE commerce.seller_order_history ADD CONSTRAINT seller_order_history_check CHECK (
  (status = 'AWAITING_SELLER' AND actor_type = 'customer' AND reason = 'PLACED')
  OR (status = 'AWAITING_SELLER' AND actor_type = 'seller_user' AND reason IN ('SHOP_CREATED', 'EDITED'))
  OR (status = 'CANCELLED' AND actor_type = 'customer' AND reason = 'CUSTOMER_CANCELLED')
  OR (status = 'EXPIRED' AND actor_type = 'service' AND reason IN ('DEADLINE_EXPIRED', 'NOT_CONFIRMED'))
  OR (status = 'DELIVERED' AND actor_type IN ('customer', 'seller_user') AND reason = 'CONFIRM_DELIVERY')
  OR (status = 'DELIVERED' AND actor_type = 'service' AND reason = 'AUTO_CONFIRMED')
  OR (status IN ('ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_REPORTED', 'DELIVERY_FAILED', 'REJECTED')
    AND actor_type = 'seller_user')
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT ON commerce.seller_order_revisions TO atlas_app;
  END IF;
END $$;

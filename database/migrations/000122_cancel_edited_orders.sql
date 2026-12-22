-- The client may cancel an order the shop changed (owner, 2026-12-22, canvas WtQkxBs8XARXud9ALwRAL2:
-- « Écrire à la boutique » or « Annuler » until it ships): accepted or being prepared, edited at
-- least once, and no courier parcel sent yet. The rest of 000120's rules are unchanged.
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
    -- The client may cancel an order the shop changed, until it ships (000122).
    (OLD.status IN ('ACCEPTED','PREPARING') AND NEW.status='CANCELLED' AND OLD.revision > 0
      AND NOT EXISTS (SELECT 1 FROM commerce.courier_parcels cp WHERE cp.seller_order_id=OLD.id)) OR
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

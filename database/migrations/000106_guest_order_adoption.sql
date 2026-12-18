-- Orders without signing in reach the account (owner, 2026-12-18): a client who orders
-- without connecting, with the e-mail or mobile of an existing account, orders as a guest as
-- before; the order moves into that account when its owner connects. Only to an account whose
-- e-mail (verified) or mobile (verified by SMS) is the one given: nobody reads another
-- person's orders by typing their address.

-- The e-mail a guest gave when it already belonged to an account (the guest itself gets a
-- reserved address that never receives mail).
ALTER TABLE identity.users ADD COLUMN claim_email text
  CHECK (claim_email IS NULL OR char_length(claim_email) <= 320);
CREATE INDEX users_claim_email_idx ON identity.users (lower(claim_email))
  WHERE claim_email IS NOT NULL;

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
    (OLD.status='PREPARING' AND NEW.status='SHIPPED') OR
    (OLD.status='SHIPPED' AND NEW.status IN ('DELIVERY_REPORTED','DELIVERY_FAILED')) OR
    (OLD.status='DELIVERY_REPORTED' AND NEW.status='DELIVERED')) THEN
    RAISE EXCEPTION 'Invalid seller-order transition';
  END IF;
  IF NEW.status='ACCEPTED' AND OLD.acceptance_deadline <= clock_timestamp() THEN
    RAISE EXCEPTION 'Acceptance deadline has expired';
  END IF;
  RETURN NEW;
END $$;

-- The quote moves; its order follows through the key they share.
ALTER TABLE commerce.orders DROP CONSTRAINT orders_quote_id_customer_id_fkey;
ALTER TABLE commerce.orders ADD CONSTRAINT orders_quote_id_customer_id_fkey
  FOREIGN KEY (quote_id, customer_id) REFERENCES commerce.checkout_quotes (id, customer_id)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Moves into the account the guest orders placed with its verified e-mail or mobile. Returns
-- how many moved.
CREATE FUNCTION commerce.adopt_guest_orders(account uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  moved integer;
BEGIN
  WITH me AS (
    SELECT lower(c.email) AS email, c.email_verified_at IS NOT NULL AS email_ok,
      CASE WHEN c.phone_verified_at IS NOT NULL THEN c.phone_e164 END AS phone
    FROM identity.users u JOIN identity.password_credentials c ON c.user_id = u.id
    WHERE u.id = account AND NOT u.guest AND u.status = 'ACTIVE'),
  quotes AS (
    SELECT q.id
    FROM commerce.checkout_quotes q
    JOIN commerce.orders o ON o.quote_id = q.id
    JOIN identity.users g ON g.id = q.customer_id AND g.guest AND g.id <> account
    CROSS JOIN me
    CROSS JOIN LATERAL (SELECT regexp_replace(
      coalesce(q.snapshot->'deliveryContact'->>'phone', ''), '[[:space:].-]', '', 'g') AS p) raw
    WHERE (me.email_ok AND lower(g.claim_email) = me.email)
       OR (me.phone IS NOT NULL AND me.phone = CASE
             WHEN raw.p ~ '^0[5-7][0-9]{8}$' THEN '+213' || substr(raw.p, 2)
             WHEN raw.p ~ '^213[5-7][0-9]{8}$' THEN '+' || raw.p
             WHEN raw.p ~ '^00' THEN '+' || substr(raw.p, 3)
             ELSE raw.p END))
  UPDATE commerce.checkout_quotes q SET customer_id = account FROM quotes WHERE q.id = quotes.id;
  GET DIAGNOSTICS moved = ROW_COUNT;
  RETURN moved;
END $$;

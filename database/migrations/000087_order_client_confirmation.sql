-- Client confirmation before acceptance (owner, 2026-12-12): a shop accepts a cash-on-delivery
-- order only once the client confirmed it (their link or their order page), or once the shop
-- recorded that the client confirmed by phone or WhatsApp. « Ce n'est pas moi » blocks it.
-- The shop's acceptance time starts at the confirmation; an order nobody confirmed within 48 h
-- expires (reason NOT_CONFIRMED). Orders placed before this rule keep working as before.

-- Set when the order is placed (live orders); older orders stay false and are unaffected.
ALTER TABLE commerce.orders ADD COLUMN confirmation_required boolean NOT NULL DEFAULT false;

-- The shop's own record that the client confirmed (one per shop order, final).
CREATE TABLE commerce.seller_order_confirmations (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id),
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_by uuid NOT NULL
);

ALTER TABLE commerce.seller_order_history DROP CONSTRAINT seller_order_history_check;
ALTER TABLE commerce.seller_order_history ADD CONSTRAINT seller_order_history_check CHECK (
  (status = 'AWAITING_SELLER' AND actor_type = 'customer' AND reason = 'PLACED')
  OR (status = 'CANCELLED' AND actor_type = 'customer' AND reason = 'CUSTOMER_CANCELLED')
  OR (status = 'EXPIRED' AND actor_type = 'service' AND reason IN ('DEADLINE_EXPIRED', 'NOT_CONFIRMED'))
  OR (status = 'DELIVERED' AND actor_type IN ('customer', 'seller_user') AND reason = 'CONFIRM_DELIVERY')
  OR (status = 'DELIVERED' AND actor_type = 'service' AND reason = 'AUTO_CONFIRMED')
  OR (status IN ('ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_REPORTED', 'DELIVERY_FAILED', 'REJECTED')
    AND actor_type = 'seller_user')
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='atlas_app') THEN
    GRANT SELECT, INSERT ON commerce.seller_order_confirmations TO atlas_app;
  END IF;
END $$;

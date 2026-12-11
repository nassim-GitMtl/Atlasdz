-- Delivery confirmation (owner, 2026-12-11): besides the customer, the shop may confirm a
-- reported delivery after checking it (courier status « livré », cash received), and a reported
-- delivery is confirmed automatically 7 days later when nobody did.
ALTER TABLE commerce.seller_order_history DROP CONSTRAINT seller_order_history_check;
ALTER TABLE commerce.seller_order_history ADD CONSTRAINT seller_order_history_check CHECK (
  (status = 'AWAITING_SELLER' AND actor_type = 'customer' AND reason = 'PLACED')
  OR (status = 'CANCELLED' AND actor_type = 'customer' AND reason = 'CUSTOMER_CANCELLED')
  OR (status = 'EXPIRED' AND actor_type = 'service' AND reason = 'DEADLINE_EXPIRED')
  OR (status = 'DELIVERED' AND actor_type IN ('customer', 'seller_user') AND reason = 'CONFIRM_DELIVERY')
  OR (status = 'DELIVERED' AND actor_type = 'service' AND reason = 'AUTO_CONFIRMED')
  OR (status IN ('ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_REPORTED', 'DELIVERY_FAILED', 'REJECTED')
    AND actor_type = 'seller_user')
);
-- The automatic confirmation looks for reported deliveries by age.
CREATE INDEX seller_orders_delivery_reported_idx ON commerce.seller_orders (id)
  WHERE status = 'DELIVERY_REPORTED';

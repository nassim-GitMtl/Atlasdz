-- Delivery history (owner, 2026-12-20): a shop may refuse an order « Client à risque » when the
-- client (account or delivery phone) had 2 or more failed deliveries in the last 90 days. The
-- API checks that condition; such refusals do not count against the shop's acceptance rate.
ALTER TABLE commerce.seller_orders DROP CONSTRAINT seller_order_rejection_code;
ALTER TABLE commerce.seller_orders ADD CONSTRAINT seller_order_rejection_code CHECK
  (rejection_reason IS NULL OR rejection_reason IN
    ('OUT_OF_STOCK','DELIVERY_UNAVAILABLE','UNABLE_TO_FULFILL','RISKY_CUSTOMER','LEGACY_TEST_REJECTION'));

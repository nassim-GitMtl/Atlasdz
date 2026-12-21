-- Application functions use qualified application objects. Resolve built-ins only from
-- pg_catalog; retain SECURITY INVOKER and all existing grants.
ALTER FUNCTION catalog.search_text(text) SET search_path = pg_catalog;
ALTER FUNCTION commerce.adopt_guest_orders(uuid) SET search_path = pg_catalog;
ALTER FUNCTION commerce.check_order_history() SET search_path = pg_catalog;
ALTER FUNCTION commerce.check_product_review_eligibility() SET search_path = pg_catalog;
ALTER FUNCTION commerce.check_shop_rating_eligibility() SET search_path = pg_catalog;
ALTER FUNCTION commerce.check_support_history() SET search_path = pg_catalog;
ALTER FUNCTION commerce.inbox_order_message() SET search_path = pg_catalog;
ALTER FUNCTION commerce.inbox_shop_message() SET search_path = pg_catalog;
ALTER FUNCTION commerce.mark_wishlist_price() SET search_path = pg_catalog;
ALTER FUNCTION commerce.product_price_now(uuid) SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_notification_read() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_order_history() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_order_snapshot() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_preorder_import() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_product_review() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_reservation_history() SET search_path = pg_catalog;
ALTER FUNCTION commerce.protect_support_history() SET search_path = pg_catalog;
ALTER FUNCTION sellers.apply_default_delivery(uuid) SET search_path = pg_catalog;
ALTER FUNCTION sellers.default_delivery_for_new_shop() SET search_path = pg_catalog;
ALTER FUNCTION sellers.protect_delivery_rate() SET search_path = pg_catalog;
ALTER FUNCTION sellers.protect_wilaya_delivery_rate() SET search_path = pg_catalog;

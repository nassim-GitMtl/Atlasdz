-- Full indexes complement partial storefront indexes, supporting FK checks and lookups
-- across all statuses. Do not add indexes to every audit/configuration FK without evidence.
CREATE INDEX product_variants_product_idx ON catalog.product_variants (product_id);
CREATE INDEX offers_product_idx ON offers.offers (product_id);
CREATE INDEX cart_items_offer_idx ON commerce.cart_items (offer_id);
CREATE INDEX wishlist_items_product_idx ON commerce.wishlist_items (product_id);
CREATE INDEX product_reviews_product_all_idx ON commerce.product_reviews (product_id);

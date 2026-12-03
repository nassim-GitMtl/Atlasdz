-- Keep selling details with the proposal so sellers submit product + offer once.
-- Approval creates its offers in the same transaction as the product.
ALTER TABLE catalog.product_submissions
  ADD COLUMN initial_offer jsonb
    CHECK (initial_offer IS NULL OR jsonb_typeof(initial_offer) = 'object');

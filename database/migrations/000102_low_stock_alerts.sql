-- Low-stock alerts (owner, 2026-12-18, feature 14): a shop chooses how few items left make an
-- offer « stock bas » (5 unless changed, 0 = never). When a live offer falls to that number or
-- below, the shop gets one e-mail listing it; the alert opens again once the stock is back above.
ALTER TABLE sellers.sellers
  ADD COLUMN low_stock_threshold integer NOT NULL DEFAULT 5
    CHECK (low_stock_threshold BETWEEN 0 AND 999);
ALTER TABLE offers.offers ADD COLUMN low_stock_alerted_at timestamptz;
COMMENT ON COLUMN offers.offers.low_stock_alerted_at IS 'When the shop was told this offer is low on stock (cleared once the stock is back above the shop''s threshold).';

-- Offers already low when this ships are not announced all at once.
UPDATE offers.offers SET low_stock_alerted_at = clock_timestamp() WHERE available_quantity <= 5;

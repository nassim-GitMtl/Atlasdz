-- Packs (owner, 2026-12-21, mockup approved): an offer may also sell up to 3 packs, each a
-- number of pieces at one price set by the shop (« Pack de 3 : 1 200 DA »), and may stop
-- selling single pieces. A cart line holds one choice per offer: its pack size (1 = a single
-- piece) and how many of it. Stock is counted in pieces: an order of 2 packs of 3 reserves 6.

ALTER TABLE offers.offers
  ADD COLUMN packs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(packs) = 'array' AND jsonb_array_length(packs) <= 3),
  ADD COLUMN sells_unit boolean NOT NULL DEFAULT true;
ALTER TABLE offers.offers
  ADD CONSTRAINT offers_sell_unit_or_pack CHECK (sells_unit OR jsonb_array_length(packs) > 0);

ALTER TABLE commerce.cart_items
  ADD COLUMN pack_size smallint NOT NULL DEFAULT 1 CHECK (pack_size BETWEEN 1 AND 999);

-- Reservations count pieces: up to 99 packs of 999.
ALTER TABLE commerce.stock_reservations DROP CONSTRAINT stock_reservations_quantity_check;
ALTER TABLE commerce.stock_reservations
  ADD CONSTRAINT stock_reservations_quantity_check CHECK (quantity BETWEEN 1 AND 98901);

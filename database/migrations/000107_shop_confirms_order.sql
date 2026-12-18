-- The shop confirms each order itself (owner, 2026-12-18): « Accepter » opens only once the shop
-- recorded « Confirmée par téléphone » or « Confirmée par WhatsApp ». The client's own answer is
-- kept as a hint. Older records have no channel.
ALTER TABLE commerce.seller_order_confirmations
  ADD COLUMN channel text COLLATE "C" CHECK (channel IN ('PHONE', 'WHATSAPP'));

-- The confirmation also shows in the team's follow-up, by channel.
ALTER TABLE commerce.seller_order_notes DROP CONSTRAINT seller_order_notes_kind_check;
ALTER TABLE commerce.seller_order_notes ADD CONSTRAINT seller_order_notes_kind_check
  CHECK (kind IN ('NOTE', 'CALL_NO_ANSWER', 'CALL_CONFIRMED', 'CALL_CALLBACK', 'WHATSAPP_CONFIRMED'));

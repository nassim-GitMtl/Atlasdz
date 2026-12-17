-- A shop gets a WhatsApp message from the Atlas DZ number for each new order (owner,
-- 2026-12-17), on its WhatsApp number or else its first phone. Template « atlas_new_order »
-- (Meta must approve it, like the two customer templates).
ALTER TABLE platform.whatsapp_messages
  DROP CONSTRAINT whatsapp_messages_template_check;
ALTER TABLE platform.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_template_check
  CHECK (template IN ('atlas_order_update', 'atlas_shop_message', 'atlas_new_order'));

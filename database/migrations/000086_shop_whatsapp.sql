-- Each shop's own WhatsApp (owner, 2026-12-11): customers write to it, and the shop sends order
-- updates from its own phone (one tap, message ready). Digits with the country code: 2135XXXXXXXX.
ALTER TABLE sellers.sellers
  ADD COLUMN whatsapp_phone text CHECK (whatsapp_phone IS NULL OR whatsapp_phone ~ '^213[5-7][0-9]{8}$');

-- Shop phone numbers (owner, 2026-12-12): one required at sign-up, a second optional, for the
-- Atlas DZ team and for clients on their own orders. Stored as 213 + the national number
-- (mobile 213[5-7]XXXXXXXX, landline 213[2-4]XXXXXXX). Older shops add theirs from the set-up
-- steps (it replaces « Informations légales », no longer asked).
ALTER TABLE sellers.sellers
  ADD COLUMN phone_1 text CHECK (phone_1 IS NULL OR phone_1 ~ '^213([5-7][0-9]{8}|[2-4][0-9]{7})$'),
  ADD COLUMN phone_2 text CHECK (phone_2 IS NULL OR phone_2 ~ '^213([5-7][0-9]{8}|[2-4][0-9]{7})$'),
  ADD CONSTRAINT sellers_second_phone_needs_first CHECK (phone_2 IS NULL OR phone_1 IS NOT NULL);

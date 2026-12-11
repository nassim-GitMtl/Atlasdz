-- Short seller sign-up (owner, 2026-12-11): a shop opens with e-mail, password and name; its
-- descriptions and legal details are filled in from the set-up steps before staff approve it.
-- Descriptions may be empty while the shop waits; an approved shop always has both.
ALTER TABLE sellers.sellers DROP CONSTRAINT sellers_description_fr_check;
ALTER TABLE sellers.sellers DROP CONSTRAINT sellers_description_ar_check;
ALTER TABLE sellers.sellers ADD CONSTRAINT sellers_description_fr_check
  CHECK (char_length(description_fr) <= 8000);
ALTER TABLE sellers.sellers ADD CONSTRAINT sellers_description_ar_check
  CHECK (char_length(description_ar) <= 8000);
ALTER TABLE sellers.sellers ADD CONSTRAINT sellers_described_when_live
  CHECK (status IN ('PENDING_REVIEW', 'REJECTED') OR is_synthetic
    OR (btrim(description_fr) <> '' AND btrim(description_ar) <> ''));

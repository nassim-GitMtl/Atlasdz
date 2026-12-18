-- Coupons in dinars (owner, 2026-12-18, feature 10): a shop code takes either a percentage or a
-- fixed amount off its items (never more than those items cost). Automatic discounts stay
-- percentages, as shown on product cards.
ALTER TABLE sellers.coupons
  ALTER COLUMN percent_off DROP NOT NULL,
  ADD COLUMN amount_off_minor bigint CHECK (amount_off_minor BETWEEN 100 AND 2000000000),
  ADD CONSTRAINT coupons_one_kind CHECK ((percent_off IS NULL) <> (amount_off_minor IS NULL)),
  ADD CONSTRAINT coupons_automatic_percent CHECK (NOT automatic OR percent_off IS NOT NULL);

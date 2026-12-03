-- Automatic approval of sellers' offers and product proposals, switched on by staff for the
-- whole marketplace or for one seller. While it applies, a new or corrected offer goes live at
-- once and a product proposal is approved as soon as its photo is attached; staff can still
-- pause or remove them afterwards. Off by default.
CREATE TABLE catalog.moderation_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  auto_approve boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO catalog.moderation_settings (singleton) VALUES (true);

ALTER TABLE sellers.sellers ADD COLUMN auto_approve boolean NOT NULL DEFAULT false;

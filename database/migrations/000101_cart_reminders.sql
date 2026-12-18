-- Cart reminders (owner, 2026-12-18, feature 12): a client whose cart has waited 24 hours, with
-- something still in stock and no order since, gets one e-mail and one phone notification for
-- that cart. Changing the cart makes it a new cart (at most one reminder a week). A client can
-- turn the reminders off from the account; the choice leaves with the account.
ALTER TABLE commerce.carts ADD COLUMN reminded_at timestamptz;
COMMENT ON COLUMN commerce.carts.reminded_at IS 'When the client was last reminded of this cart (reminded again only after the cart changes, a week later at the earliest).';

CREATE TABLE commerce.cart_reminder_optouts (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, DELETE ON commerce.cart_reminder_optouts TO atlas_app;
  END IF;
END $$;

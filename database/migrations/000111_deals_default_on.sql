-- Deals on by default (owner, 2026-12-20): every client receives « Bons plans et nouveautés »
-- unless they turn it off in the account (one tap, also linked from every deals e-mail). The
-- choice leaves with the account. commerce.deals_optins (000109) is no longer read; it is kept
-- so no recorded choice is lost.
CREATE TABLE commerce.deals_optouts (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMENT ON TABLE commerce.deals_optouts IS 'Clients who turned off deals and news (push, e-mail); on unless present.';
COMMENT ON TABLE commerce.deals_optins IS 'Superseded by commerce.deals_optouts (000111); no longer read.';
COMMENT ON COLUMN commerce.announcements.audience IS 'ALL = every client (service information); DEALS = clients not in commerce.deals_optouts.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, DELETE ON commerce.deals_optouts TO atlas_app;
  END IF;
END $$;

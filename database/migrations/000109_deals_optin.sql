-- Deals list (owner, 2026-12-20): a client receives « Bons plans et nouveautés » only after
-- opting in (always off by default), from the account or from the order-confirmed screen, and
-- can leave in one tap. The choice leaves with the account. An announcement sent to the
-- DEALS audience reaches only these clients; ALL stays for service information.
CREATE TABLE commerce.deals_optins (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('ACCOUNT', 'ORDER')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMENT ON TABLE commerce.deals_optins IS 'Clients who asked for deals and news (push, e-mail); off unless present.';

ALTER TABLE commerce.announcements
  ADD COLUMN audience text NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL', 'DEALS'));
COMMENT ON COLUMN commerce.announcements.audience IS 'ALL = every client (service information); DEALS = only clients in commerce.deals_optins.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, DELETE ON commerce.deals_optins TO atlas_app;
  END IF;
END $$;

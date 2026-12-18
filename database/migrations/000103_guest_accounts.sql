-- Guest accounts that become full accounts (owner, 2026-12-18). An order without an account
-- creates a guest account (e-mail optional). From the device that ordered, the guest finishes it
-- with a password and an e-mail and/or a mobile to sign in with; both then reach the same account
-- and every earlier order. No SMS check exists, so a mobile is never matched to someone else's
-- guest orders: only the guest's own session, or the e-mailed link, finishes a guest account.
ALTER TABLE identity.users ADD COLUMN guest boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN identity.users.guest IS 'Created at checkout without an account and no password chosen yet.';

-- Earlier guests: registered at checkout and never chose a password through their link.
UPDATE identity.users u SET guest = true
WHERE EXISTS (SELECT 1 FROM platform.audit_events e
    WHERE e.entity_id = u.id AND e.action = 'identity.guest_registered')
  AND NOT EXISTS (SELECT 1 FROM platform.audit_events e
    WHERE e.entity_id = u.id AND e.action = 'identity.password_reset');

-- A mobile that signs in to an account whose sign-in address is an e-mail (213 + 9 digits).
CREATE TABLE identity.sign_in_phones (
  phone text COLLATE "C" PRIMARY KEY CHECK (phone ~ '^213[5-7][0-9]{8}$'),
  user_id uuid NOT NULL UNIQUE REFERENCES identity.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, DELETE ON identity.sign_in_phones TO atlas_app;
  END IF;
END $$;

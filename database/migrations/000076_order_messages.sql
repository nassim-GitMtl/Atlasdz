-- Order messages (owner, 2026-12-10): the support thread of each shop order becomes a real
-- conversation between the customer and the shop: short messages allowed ("Merci", "OK"),
-- either side may write first or reopen a resolved thread; staff join when escalated.
-- History rules are unchanged (support_case_history_complete still checks who wrote last).
ALTER TABLE commerce.support_messages DROP CONSTRAINT support_messages_body_check;
ALTER TABLE commerce.support_messages
  ADD CONSTRAINT support_messages_body_check CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000);

-- Last time each side read the thread (unread counts in the inboxes).
CREATE TABLE commerce.support_reads (
  case_id uuid NOT NULL REFERENCES commerce.support_cases (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  read_version integer NOT NULL CHECK (read_version > 0),
  read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (case_id, user_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON commerce.support_reads TO atlas_app;
  END IF;
END $$;

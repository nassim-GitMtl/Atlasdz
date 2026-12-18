-- Phone notifications for the Atlas DZ team (owner, 2026-12-18): new shops, profile changes,
-- products, offers, reports and escalations waiting since the last check are pushed once to the
-- team's phones. One row: everything up to `notified_until` was already announced (items older
-- than this migration never are).
CREATE TABLE platform.staff_push_mark (
  id smallint PRIMARY KEY CHECK (id = 1),
  notified_until timestamptz NOT NULL
);
INSERT INTO platform.staff_push_mark (id, notified_until) VALUES (1, clock_timestamp());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, UPDATE ON platform.staff_push_mark TO atlas_app;
  END IF;
END $$;

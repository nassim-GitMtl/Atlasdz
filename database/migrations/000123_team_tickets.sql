-- Shop ↔ Atlas team channel (owner, 2026-12-22): a shop opens a request on a topic and chats with
-- the team; the team may also start one. OPEN waits for the team, ANSWERED waits for the shop,
-- CLOSED is done (a new message reopens it). Leaves with the shop.
CREATE TABLE sellers.team_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  topic text NOT NULL
    CHECK (topic IN ('ACCOUNT', 'PRODUCTS', 'ORDERS', 'PAYMENTS', 'PROBLEM', 'OTHER')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ANSWERED', 'CLOSED')),
  started_by text NOT NULL CHECK (started_by IN ('SELLER', 'STAFF')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- When each side last read the request (unread badges).
  seller_read_at timestamptz,
  staff_read_at timestamptz
);
CREATE INDEX team_tickets_seller_idx ON sellers.team_tickets (seller_id, updated_at DESC);
CREATE INDEX team_tickets_status_idx ON sellers.team_tickets (status, updated_at DESC);

CREATE TABLE sellers.team_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES sellers.team_tickets (id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('SELLER', 'STAFF')),
  author_id uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  body text CHECK (body IS NULL OR char_length(btrim(body)) BETWEEN 1 AND 2000),
  -- An optional photo (normalized WebP served under /media/).
  image_url text CHECK (image_url IS NULL OR image_url ~
    '^/media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (body IS NOT NULL OR image_url IS NOT NULL)
);
CREATE INDEX team_ticket_messages_ticket_idx
  ON sellers.team_ticket_messages (ticket_id, created_at, id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON sellers.team_tickets TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON sellers.team_ticket_messages TO atlas_app;
  END IF;
END $$;

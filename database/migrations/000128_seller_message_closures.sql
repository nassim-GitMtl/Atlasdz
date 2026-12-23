-- « Fermer — c'est réglé » (owner, 2026-12-23): a customer conversation stays « À répondre » for
-- the shop until it answers or closes it. A closure covers the messages received up to
-- `closed_until`; a later message from the customer opens the conversation again by itself.
-- `thread_id` is a support case (kind ORDER) or a shop thread (kind SHOP); no message changes.
CREATE TABLE commerce.seller_message_closures (
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ORDER', 'SHOP')),
  thread_id uuid NOT NULL,
  closed_until timestamptz NOT NULL,
  closed_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (seller_id, kind, thread_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.seller_message_closures TO atlas_app;
  END IF;
END $$;

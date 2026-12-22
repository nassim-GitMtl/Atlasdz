-- « Contactez-nous » (owner, 2026-12-22): customers write to the Atlas team on the same channel as
-- the shops' « Aide Atlas ». A request belongs to one shop OR one customer account; a customer may
-- point at one of their orders. seller_read_at is the requester's read mark (shop or customer).
ALTER TABLE sellers.team_tickets
  ALTER COLUMN seller_id DROP NOT NULL,
  ADD COLUMN customer_id uuid REFERENCES identity.users (id) ON DELETE CASCADE,
  ADD COLUMN seller_order_id uuid REFERENCES commerce.seller_orders (id) ON DELETE SET NULL,
  ADD CONSTRAINT team_tickets_one_owner CHECK ((seller_id IS NULL) <> (customer_id IS NULL)),
  DROP CONSTRAINT team_tickets_topic_check,
  ADD CONSTRAINT team_tickets_topic_check CHECK (topic IN (
    'ACCOUNT', 'PRODUCTS', 'ORDERS', 'PAYMENTS', 'PROBLEM', 'OTHER', 'ORDER', 'SHOP', 'SELL')),
  DROP CONSTRAINT team_tickets_started_by_check,
  ADD CONSTRAINT team_tickets_started_by_check
    CHECK (started_by IN ('SELLER', 'STAFF', 'CUSTOMER'));
CREATE INDEX team_tickets_customer_idx ON sellers.team_tickets (customer_id, updated_at DESC)
  WHERE customer_id IS NOT NULL;

ALTER TABLE sellers.team_ticket_messages
  DROP CONSTRAINT team_ticket_messages_author_check,
  ADD CONSTRAINT team_ticket_messages_author_check
    CHECK (author IN ('SELLER', 'STAFF', 'CUSTOMER'));

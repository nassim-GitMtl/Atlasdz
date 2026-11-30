-- Buyer confirmation of a live cash-on-delivery order, through a signed link sent after the order
-- (email, and SMS when a gateway is configured). The link itself is not stored: it is signed
-- with a key derived from the identity key. The first answer is final; it never changes the
-- order's state, it only informs the seller.
CREATE TABLE commerce.order_confirmations (
  order_id uuid PRIMARY KEY REFERENCES commerce.orders (id),
  sms_sent_at timestamptz,
  answer text COLLATE "C" CHECK (answer IS NULL OR answer IN ('CONFIRMED', 'DISOWNED')),
  answered_at timestamptz,
  CHECK ((answer IS NULL) = (answered_at IS NULL))
);

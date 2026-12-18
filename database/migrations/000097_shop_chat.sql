-- Chat with a shop before ordering (owner, 2026-12-18, feature 6): a client writes to a shop from
-- its page or a product page; one conversation per client and shop, with the product it started
-- from. Order conversations stay as they are (one per order, 000076). Leaves with the account.
CREATE TABLE commerce.shop_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  -- The product the client wrote from (last one), shown to the shop.
  product_id uuid REFERENCES catalog.products (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- When each side last read the conversation (unread counts).
  customer_read_at timestamptz,
  seller_read_at timestamptz,
  UNIQUE (seller_id, customer_id)
);
CREATE INDEX shop_threads_customer_idx ON commerce.shop_threads (customer_id, updated_at DESC);
CREATE INDEX shop_threads_seller_idx ON commerce.shop_threads (seller_id, updated_at DESC);

CREATE TABLE commerce.shop_thread_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES commerce.shop_threads (id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('CUSTOMER', 'SELLER')),
  author_id uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX shop_thread_messages_thread_idx
  ON commerce.shop_thread_messages (thread_id, created_at, id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.shop_threads TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.shop_thread_messages TO atlas_app;
  END IF;
END $$;

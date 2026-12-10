-- WhatsApp updates (owner, 2026-12-10): customers who agree receive their order's steps and the
-- shop's messages on WhatsApp (Meta Cloud API templates). Every message is recorded once here;
-- without the owner's Meta keys, or for test orders, it is only logged, never sent.

-- The customer's choice (off unless they turn it on, in the account or at checkout).
CREATE TABLE commerce.whatsapp_consents (
  user_id uuid PRIMARY KEY REFERENCES identity.users (id) ON DELETE CASCADE,
  opted_in boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE platform.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One message per event (an outbox retry never sends twice).
  dedup_key text COLLATE "C" NOT NULL UNIQUE CHECK (char_length(dedup_key) BETWEEN 3 AND 200),
  user_id uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  seller_order_id uuid REFERENCES commerce.seller_orders (id) ON DELETE SET NULL,
  to_phone text NOT NULL CHECK (to_phone ~ '^\+[1-9][0-9]{7,14}$'),
  template text COLLATE "C" NOT NULL CHECK (template IN ('atlas_order_update', 'atlas_shop_message')),
  language text COLLATE "C" NOT NULL CHECK (language IN ('fr', 'ar')),
  params jsonb NOT NULL,
  status text COLLATE "C" NOT NULL CHECK (status IN ('LOGGED', 'SENT', 'FAILED')),
  -- Why it was only logged or failed (not configured, test order, provider error).
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  provider_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX whatsapp_messages_recent_idx ON platform.whatsapp_messages (created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON commerce.whatsapp_consents, platform.whatsapp_messages
      TO atlas_app;
  END IF;
END $$;

-- In-app notifications for clients (owner, 2026-12-18): one inbox next to the order updates
-- (seller_order_history stays their record). Each line is written in the three languages, with the
-- app path it opens. Shop and order messages are added here as they are written; cart reminders,
-- back in stock, a followed shop's new product, price drops on wishlists and Atlas DZ
-- announcements are added by the API. Leaves with the account.
CREATE TABLE commerce.customer_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN
    ('MESSAGE', 'CART', 'BACK_IN_STOCK', 'NEW_FROM_SHOP', 'PRICE_DROP', 'ANNOUNCEMENT')),
  -- {"fr": …, "ar": …, "en": …}
  title jsonb NOT NULL CHECK (jsonb_typeof(title) = 'object' AND title ? 'fr' AND title ? 'ar'),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object' AND body ? 'fr' AND body ? 'ar'),
  path text CHECK (path IS NULL OR (path LIKE '/%' AND char_length(path) <= 200)),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz
);
CREATE INDEX customer_inbox_customer_idx ON commerce.customer_inbox (customer_id, created_at DESC, id);
CREATE INDEX customer_inbox_unread_idx ON commerce.customer_inbox (customer_id) WHERE read_at IS NULL;

-- Announcements Atlas DZ staff sent to every client (each client's copy is in the inbox).
CREATE TABLE commerce.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title jsonb NOT NULL,
  body jsonb NOT NULL,
  path text,
  sent_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  recipients integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- The lowest price a client was shown for a product of one of their lists: a price drop is told
-- once it goes at least 5 % below it, then becomes the new mark.
CREATE TABLE commerce.price_marks (
  customer_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  price_minor integer NOT NULL CHECK (price_minor > 0),
  marked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (customer_id, product_id)
);
CREATE INDEX price_marks_product_idx ON commerce.price_marks (product_id);

-- What a product costs now: its cheapest live offer, a running promotion included.
CREATE FUNCTION commerce.product_price_now(product uuid) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT min(CASE WHEN o.promo_price_minor IS NOT NULL AND now() >= o.promo_starts_at
                    AND now() < o.promo_ends_at THEN o.promo_price_minor ELSE o.price_minor END)
  FROM offers.offers o
  WHERE o.product_id = product AND o.status = 'APPROVED' AND o.available_quantity > 0
$$;

CREATE FUNCTION commerce.mark_wishlist_price() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner uuid;
  price integer;
BEGIN
  SELECT customer_id INTO owner FROM commerce.wishlists WHERE id = NEW.wishlist_id;
  price := commerce.product_price_now(NEW.product_id);
  IF owner IS NOT NULL AND price IS NOT NULL THEN
    INSERT INTO commerce.price_marks (customer_id, product_id, price_minor)
    VALUES (owner, NEW.product_id, price)
    ON CONFLICT (customer_id, product_id)
      DO UPDATE SET price_minor = EXCLUDED.price_minor, marked_at = clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER wishlist_items_mark_price AFTER INSERT ON commerce.wishlist_items
  FOR EACH ROW EXECUTE FUNCTION commerce.mark_wishlist_price();

INSERT INTO commerce.price_marks (customer_id, product_id, price_minor)
SELECT DISTINCT ON (w.customer_id, i.product_id) w.customer_id, i.product_id,
  commerce.product_price_now(i.product_id)
FROM commerce.wishlist_items i JOIN commerce.wishlists w ON w.id = i.wishlist_id
WHERE commerce.product_price_now(i.product_id) IS NOT NULL
ON CONFLICT DO NOTHING;

-- A shop answered in a chat before ordering: the client sees it in the inbox.
CREATE FUNCTION commerce.inbox_shop_message() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  client uuid;
  shop text;
  excerpt text;
BEGIN
  IF NEW.author <> 'SELLER' THEN RETURN NEW; END IF;
  SELECT t.customer_id, s.name INTO client, shop
  FROM commerce.shop_threads t JOIN sellers.sellers s ON s.id = t.seller_id
  WHERE t.id = NEW.thread_id;
  IF client IS NULL THEN RETURN NEW; END IF;
  excerpt := left(btrim(NEW.body), 140);
  INSERT INTO commerce.customer_inbox (customer_id, kind, title, body, path)
  VALUES (client, 'MESSAGE',
    jsonb_build_object('fr', 'Message de ' || shop, 'ar', 'رسالة من ' || shop,
      'en', 'Message from ' || shop),
    jsonb_build_object('fr', excerpt, 'ar', excerpt, 'en', excerpt),
    '/messages/chat?thread=' || NEW.thread_id);
  RETURN NEW;
END $$;
CREATE TRIGGER shop_thread_messages_inbox AFTER INSERT ON commerce.shop_thread_messages
  FOR EACH ROW EXECUTE FUNCTION commerce.inbox_shop_message();

-- The shop or Atlas DZ answered about an order: the buyer sees it in the inbox.
CREATE FUNCTION commerce.inbox_order_message() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  client uuid;
  seller_order uuid;
  shop text;
  excerpt text;
BEGIN
  IF NEW.actor_type = 'customer' THEN RETURN NEW; END IF;
  SELECT o.customer_id, so.id, so.snapshot->>'sellerName' INTO client, seller_order, shop
  FROM commerce.support_cases c
  JOIN commerce.seller_orders so ON so.id = c.seller_order_id
  JOIN commerce.orders o ON o.id = so.order_id
  WHERE c.id = NEW.case_id;
  IF client IS NULL THEN RETURN NEW; END IF;
  IF NEW.actor_type = 'staff' THEN shop := 'Atlas DZ'; END IF;
  excerpt := left(btrim(NEW.body), 140);
  INSERT INTO commerce.customer_inbox (customer_id, kind, title, body, path)
  VALUES (client, 'MESSAGE',
    jsonb_build_object('fr', 'Message de ' || coalesce(shop, 'la boutique'),
      'ar', 'رسالة من ' || coalesce(shop, 'المتجر'),
      'en', 'Message from ' || coalesce(shop, 'the shop')),
    jsonb_build_object('fr', excerpt, 'ar', excerpt, 'en', excerpt),
    '/messages/' || seller_order);
  RETURN NEW;
END $$;
CREATE TRIGGER support_messages_inbox AFTER INSERT ON commerce.support_messages
  FOR EACH ROW EXECUTE FUNCTION commerce.inbox_order_message();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customer_inbox TO atlas_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.price_marks TO atlas_app;
    GRANT SELECT, INSERT, UPDATE ON commerce.announcements TO atlas_app;
    GRANT EXECUTE ON FUNCTION commerce.product_price_now(uuid) TO atlas_app;
  END IF;
END $$;

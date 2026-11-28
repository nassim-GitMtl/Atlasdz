-- Throwaway volume data for atlas_perf only: clones the demo catalogue and one placed order.
BEGIN;
SET LOCAL statement_timeout = 0;
CREATE OR REPLACE FUNCTION pg_temp.clone(tbl regclass, src text, overrides jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE cols text; sel text;
BEGIN
  SELECT string_agg(quote_ident(c.attname), ',' ORDER BY c.attnum),
         string_agg(COALESCE(overrides ->> c.attname, 'x.' || quote_ident(c.attname)), ',' ORDER BY c.attnum)
    INTO cols, sel
  FROM pg_attribute c
  WHERE c.attrelid = tbl AND c.attnum > 0 AND NOT c.attisdropped AND c.attgenerated = '';
  EXECUTE format('INSERT INTO %s (%s) SELECT %s FROM %s', tbl, cols, sel, src);
END $$;

-- Products ×834 (with their variants and offers).
CREATE TEMP TABLE pmap AS
  SELECT p.id AS old_id, gen_random_uuid() AS new_id, g
  FROM catalog.products p, generate_series(1, 834) g WHERE p.status = 'ACTIVE';
SELECT pg_temp.clone('catalog.products',
  '(SELECT p.*, m.new_id, m.g FROM catalog.products p JOIN pmap m ON m.old_id = p.id) x',
  '{"id":"x.new_id","slug":"x.slug || ''-'' || x.g","title_fr":"x.title_fr || '' '' || x.g"}');
CREATE TEMP TABLE vmap AS
  SELECT v.id AS old_id, gen_random_uuid() AS new_id, m.new_id AS product_id, m.g
  FROM catalog.product_variants v JOIN pmap m ON m.old_id = v.product_id;
SELECT pg_temp.clone('catalog.product_variants',
  '(SELECT v.*, m.new_id AS nid, m.product_id AS npid, m.g FROM catalog.product_variants v JOIN vmap m ON m.old_id = v.id) x',
  '{"id":"x.nid","product_id":"x.npid","sku":"x.sku || ''-'' || x.g"}');
SELECT pg_temp.clone('offers.offers',
  '(SELECT o.*, gen_random_uuid() AS nid, m.product_id AS npid, m.new_id AS nvid FROM offers.offers o JOIN vmap m ON m.old_id = o.variant_id) x',
  '{"id":"x.nid","product_id":"x.npid","variant_id":"x.nvid"}');

-- Orders ×20000 for the demo seller, spread over the last 60 days.
CREATE TEMP TABLE tpl AS SELECT (SELECT id FROM commerce.checkout_quotes ORDER BY created_at LIMIT 1) AS quote_id,
  (SELECT id FROM commerce.orders ORDER BY created_at LIMIT 1) AS order_id,
  (SELECT id FROM commerce.seller_orders ORDER BY created_at LIMIT 1) AS so_id;
CREATE TEMP TABLE omap AS
  SELECT gen_random_uuid() AS quote_id, gen_random_uuid() AS order_id, gen_random_uuid() AS so_id,
         g, (g * interval '259 seconds') AS shift
  FROM generate_series(1, 20000) g;
SELECT pg_temp.clone('commerce.checkout_quotes',
  '(SELECT q.*, m.quote_id AS nid, m.shift FROM (SELECT * FROM commerce.checkout_quotes WHERE id = (SELECT quote_id FROM tpl)) q CROSS JOIN omap m) x',
  '{"id":"x.nid","snapshot":"jsonb_set(x.snapshot, ''{id}'', to_jsonb(x.nid::text))","created_at":"x.created_at - x.shift","expires_at":"x.expires_at - x.shift"}');
SELECT pg_temp.clone('commerce.orders',
  '(SELECT o.*, m.order_id AS nid, m.quote_id AS nq, m.shift FROM (SELECT * FROM commerce.orders WHERE id = (SELECT order_id FROM tpl)) o CROSS JOIN omap m) x',
  '{"id":"x.nid","quote_id":"x.nq","created_at":"x.created_at - x.shift"}');
SELECT pg_temp.clone('commerce.seller_orders',
  '(SELECT s.*, m.so_id AS nid, m.order_id AS noid, m.shift FROM (SELECT * FROM commerce.seller_orders WHERE id = (SELECT so_id FROM tpl)) s CROSS JOIN omap m) x',
  '{"id":"x.nid","order_id":"x.noid","created_at":"x.created_at - x.shift","acceptance_deadline":"x.acceptance_deadline - x.shift","updated_at":"x.updated_at - x.shift"}');
SELECT pg_temp.clone('commerce.seller_order_history',
  '(SELECT h.*, m.so_id AS nso, m.shift FROM (SELECT * FROM commerce.seller_order_history WHERE seller_order_id = (SELECT so_id FROM tpl)) h CROSS JOIN omap m) x',
  '{"seller_order_id":"x.nso","occurred_at":"x.occurred_at - x.shift"}');
COMMIT;
ANALYZE;
SELECT (SELECT count(*) FROM catalog.products) AS products, (SELECT count(*) FROM offers.offers) AS offers,
       (SELECT count(*) FROM commerce.seller_orders) AS seller_orders,
       (SELECT count(*) FROM commerce.seller_order_history) AS history;

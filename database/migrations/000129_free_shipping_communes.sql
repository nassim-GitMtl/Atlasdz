-- Free shipping in chosen communes too (owner, 2026-12-24: « seller can select some wilaya or
-- commune as free shipping »). Both lists empty: everywhere, as before. Existing rows keep their
-- meaning: no commune chosen.
ALTER TABLE sellers.free_shipping
  ADD COLUMN commune_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(commune_ids) <= 2000);

-- The one rule of what a shop's free shipping covers, used by checkout, the cart and the catalogue.
CREATE FUNCTION sellers.free_shipping_covers(
  wilaya_ids uuid[], commune_ids uuid[], wilaya uuid, commune uuid
) RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT (cardinality(wilaya_ids) = 0 AND cardinality(commune_ids) = 0)
    OR COALESCE(wilaya = ANY (wilaya_ids), false)
    OR COALESCE(commune = ANY (commune_ids), false)
$$;

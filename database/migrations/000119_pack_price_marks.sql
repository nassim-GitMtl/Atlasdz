-- Wishlist price-drop baselines must use an actually purchasable piece or pack, just like
-- product cards. A pack-only offer's unused single-piece price must not trigger alerts.
CREATE OR REPLACE FUNCTION commerce.product_price_now(product uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT min(LEAST(
    CASE WHEN o.sells_unit AND o.available_quantity > 0 THEN
      CASE WHEN o.promo_price_minor IS NOT NULL AND now() >= o.promo_starts_at
        AND now() < o.promo_ends_at THEN o.promo_price_minor ELSE o.price_minor END END,
    (SELECT min((pack->>'priceMinor')::integer) FROM jsonb_array_elements(o.packs) pack
      WHERE (pack->>'size')::integer <= o.available_quantity)
  ))
  FROM offers.offers o JOIN sellers.sellers s ON s.id = o.seller_id
  WHERE o.product_id = product AND o.status = 'APPROVED' AND s.status = 'APPROVED'
    AND NOT s.billing_paused AND (s.holiday_until IS NULL OR s.holiday_until <= now())
$$;

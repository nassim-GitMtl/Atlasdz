-- Optional plain-text banner for Pro shops. No arbitrary HTML or externally hosted media.
ALTER TABLE sellers.sellers ADD COLUMN pro_banner text
  CHECK (pro_banner IS NULL OR char_length(pro_banner) BETWEEN 3 AND 160);

-- A zero-priced launch advertisement is not necessarily a Pro allowance claim.
ALTER TABLE billing.promotions ADD COLUMN pro_free_days integer NOT NULL DEFAULT 0
  CHECK (pro_free_days >= 0 AND pro_free_days <= 7 AND pro_free_days <= days);
WITH first_free AS (
  SELECT DISTINCT ON (p.seller_id, date_trunc('month',p.created_at AT TIME ZONE 'Africa/Algiers')) p.id
  FROM billing.promotions p JOIN sellers.sellers s ON s.id=p.seller_id
  WHERE s.plan='PRO' AND p.price_minor=0 AND p.days<=7 AND p.kind IN ('SEARCH','CATEGORY','HOME')
    AND p.status NOT IN ('REJECTED','CANCELLED')
  ORDER BY p.seller_id, date_trunc('month',p.created_at AT TIME ZONE 'Africa/Algiers'), p.created_at
)
UPDATE billing.promotions SET pro_free_days=days WHERE id IN (SELECT id FROM first_free);

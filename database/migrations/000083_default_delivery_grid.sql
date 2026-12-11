-- Default delivery prices for every shop (owner, 2026-12-11): the owner's grid (Anderson,
-- undated reseller copy ~2024; wilayas 59-69 copied from their former wilaya; 33, 50, 54 and 56
-- not on the sheet, so off until a price is entered). Prices in centimes, delay in days (J+N).
-- Each shop gets the grid where it has set nothing; its own prices are never replaced. New
-- shops get it when they are created. Shops change any price in « Livraison ».
CREATE TABLE platform.default_delivery_grid (
  wilaya_code text COLLATE "C" PRIMARY KEY CHECK (wilaya_code ~ '^[0-9]{2}$'),
  home_fee_minor integer CHECK (home_fee_minor IS NULL OR home_fee_minor BETWEEN 0 AND 2000000000),
  desk_fee_minor integer CHECK (desk_fee_minor IS NULL OR desk_fee_minor BETWEEN 0 AND 2000000000),
  delay_days smallint CHECK (delay_days IS NULL OR delay_days BETWEEN 1 AND 30),
  enabled boolean NOT NULL,
  CHECK (NOT enabled OR (home_fee_minor IS NOT NULL AND delay_days IS NOT NULL))
);
INSERT INTO platform.default_delivery_grid
  (wilaya_code, home_fee_minor, desk_fee_minor, delay_days, enabled) VALUES
  ('01', 123800, NULL, 7, true),
  ('02', 63800, 33800, 1, true),
  ('03', 63800, 33800, 2, true),
  ('04', 63800, 33800, 1, true),
  ('05', 63800, 33800, 1, true),
  ('06', 63800, 33800, 1, true),
  ('07', 63800, 33800, 1, true),
  ('08', 67500, 45000, 4, true),
  ('09', 48800, 33800, 1, true),
  ('10', 48800, NULL, 1, true),
  ('11', 123800, NULL, 7, true),
  ('12', 63800, 33800, 2, true),
  ('13', 67500, 45000, 1, true),
  ('14', 63800, 33800, 1, true),
  ('15', 63800, 33800, 1, true),
  ('16', 63800, 33800, 1, true),
  ('17', 63800, 33800, 2, true),
  ('18', 63800, 33800, 1, true),
  ('19', 48800, 33800, 1, true),
  ('20', 63800, 33800, 1, true),
  ('21', 63800, 33800, 1, true),
  ('22', 63800, NULL, 1, true),
  ('23', 63800, 33800, 1, true),
  ('24', 63800, 33800, 2, true),
  ('25', 63800, 33800, 1, true),
  ('26', 63800, NULL, 2, true),
  ('27', 63800, 33800, 1, true),
  ('28', 63800, 33800, 2, true),
  ('29', 63800, NULL, 1, true),
  ('30', 63800, 33800, 2, true),
  ('31', 63800, 33800, 1, true),
  ('32', 63800, NULL, 3, true),
  ('33', NULL, NULL, NULL, false),
  ('34', 37500, 22500, 1, true),
  ('35', 63800, 45000, 1, true),
  ('36', 63800, 45000, 2, true),
  ('37', 123800, NULL, 7, true),
  ('38', 63800, NULL, 2, true),
  ('39', 63800, 33800, 1, true),
  ('40', 63800, 33800, 2, true),
  ('41', 63800, NULL, 1, true),
  ('42', 63800, NULL, 1, true),
  ('43', 56300, 33800, 1, true),
  ('44', 63800, 33800, 1, true),
  ('45', 67500, 45000, 3, true),
  ('46', 67500, NULL, 1, true),
  ('47', 63800, 33800, 1, true),
  ('48', 63800, NULL, 1, true),
  ('49', 123800, NULL, 1, true),
  ('50', NULL, NULL, NULL, false),
  ('51', 63800, NULL, 6, true),
  ('52', 123800, NULL, 4, true),
  ('53', 123800, NULL, 6, true),
  ('54', NULL, NULL, NULL, false),
  ('55', 63800, NULL, 3, true),
  ('56', NULL, NULL, NULL, false),
  ('57', 63800, NULL, 3, true),
  ('58', 67500, NULL, 3, true),
  ('59', 63800, 33800, 2, true),
  ('60', 63800, 33800, 1, true),
  ('61', 63800, 33800, 1, true),
  ('62', 63800, 33800, 2, true),
  ('63', 67500, 45000, 1, true),
  ('64', 63800, 33800, 1, true),
  ('65', 63800, 33800, 2, true),
  ('66', 63800, 33800, 2, true),
  ('67', 63800, NULL, 2, true),
  ('68', 63800, 33800, 2, true),
  ('69', 63800, NULL, 3, true);

-- Fills the gaps of one shop: wilaya prices it has not set, and the communes of those wilayas
-- (a commune follows its wilaya's price; no row means not delivered).
CREATE FUNCTION sellers.apply_default_delivery(target uuid) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO sellers.wilaya_delivery_rates
    (seller_id, wilaya_id, enabled, shipping_fee_minor, cod_collector, stop_desk_fee_minor,
     delivery_min_days, delivery_max_days)
  SELECT target, w.id, g.enabled, COALESCE(g.home_fee_minor, 0), 'SELLER_COURIER',
         g.desk_fee_minor, g.delay_days, g.delay_days
  FROM platform.default_delivery_grid g
  -- The Algerian register (the synthetic test dataset 80000000-…0001 is never used for real shops).
  JOIN locations.wilayas w ON w.code = g.wilaya_code AND w.is_active
    AND w.dataset_version_id <> '80000000-0000-4000-8000-000000000001'
  WHERE NOT EXISTS (SELECT 1 FROM sellers.wilaya_delivery_rates r
                    WHERE r.seller_id = target AND r.wilaya_id = w.id);
  INSERT INTO sellers.delivery_rates
    (seller_id, commune_id, enabled, shipping_fee_minor, cod_collector, use_wilaya_rate)
  SELECT target, c.id, true, r.shipping_fee_minor, 'SELLER_COURIER', true
  FROM sellers.wilaya_delivery_rates r
  JOIN locations.communes c ON c.wilaya_id = r.wilaya_id AND c.is_active
  JOIN platform.default_delivery_grid g ON g.enabled
  JOIN locations.wilayas w ON w.id = r.wilaya_id AND w.code = g.wilaya_code
  WHERE r.seller_id = target AND r.enabled
    AND NOT EXISTS (SELECT 1 FROM sellers.delivery_rates x
                    WHERE x.seller_id = target AND x.commune_id = c.id);
$$;

-- Every shop now, and each new shop when it is created.
SELECT sellers.apply_default_delivery(id) FROM sellers.sellers WHERE NOT is_synthetic;
CREATE FUNCTION sellers.default_delivery_for_new_shop() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.is_synthetic THEN PERFORM sellers.apply_default_delivery(NEW.id); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER default_delivery_for_new_shop AFTER INSERT ON sellers.sellers
  FOR EACH ROW EXECUTE FUNCTION sellers.default_delivery_for_new_shop();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT ON platform.default_delivery_grid TO atlas_app;
  END IF;
END $$;

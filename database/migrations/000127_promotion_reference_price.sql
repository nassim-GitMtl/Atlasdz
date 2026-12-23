-- Honest struck prices (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v): when a shop raises a
-- price, the price before the raise is kept for 30 days. During those 30 days a promotion is
-- measured from the lower of the two, so raising a price just before a promotion never makes the
-- cut look bigger than it is. Kept by a trigger, so every way of changing a price is covered.

ALTER TABLE offers.offers
  ADD COLUMN price_before_raise_minor integer CHECK (price_before_raise_minor > 0),
  ADD COLUMN price_raised_at timestamptz;

CREATE FUNCTION offers.remember_price_before_raise() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.price_minor > OLD.price_minor THEN
    -- Several raises within 30 days keep the lowest price seen before them.
    NEW.price_before_raise_minor := CASE
      WHEN OLD.price_raised_at > clock_timestamp() - interval '30 days'
        AND OLD.price_before_raise_minor IS NOT NULL
      THEN LEAST(OLD.price_before_raise_minor, OLD.price_minor)
      ELSE OLD.price_minor END;
    NEW.price_raised_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER offers_remember_price_before_raise
BEFORE UPDATE OF price_minor ON offers.offers
FOR EACH ROW EXECUTE FUNCTION offers.remember_price_before_raise();

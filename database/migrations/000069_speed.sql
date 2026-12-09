-- Speed on phones.
-- 1. A 1080 px copy of each photo (`<uuid>-1080.webp`), made on first request: phone screens
--    otherwise download the 1600 px photo. Deleted with the photo, like `-640`.
ALTER TABLE platform.media_files DROP CONSTRAINT media_files_file_check;
ALTER TABLE platform.media_files ADD CONSTRAINT media_files_file_check CHECK (
  file ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-640|-1080)?\.(jpg|png|webp)$'
);

-- 2. Real-user speed (Core Web Vitals) counted per day, page kind, device kind and time band.
--    No address, visitor or IP is kept, and the number of rows per day is bounded (the API
--    maps every address to a fixed list of page kinds). Kept 90 days.
CREATE TABLE platform.speed_daily (
  day date NOT NULL,
  app text NOT NULL CHECK (app IN ('SHOP', 'SELLER')),
  page text NOT NULL CHECK (page ~ '^[a-z-]{1,20}$'),
  device text NOT NULL CHECK (device IN ('PHONE', 'COMPUTER')),
  metric text NOT NULL CHECK (metric IN ('LCP', 'INP', 'CLS', 'FCP', 'TTFB')),
  bucket smallint NOT NULL CHECK (bucket BETWEEN 0 AND 30),
  samples bigint NOT NULL CHECK (samples > 0),
  PRIMARY KEY (day, app, page, device, metric, bucket)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON platform.speed_daily TO atlas_app;
  END IF;
END $$;

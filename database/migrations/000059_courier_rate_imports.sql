-- A seller's import of its own courier's prices (Yalidine per commune, EcoTrack per wilaya).
-- The courier is read in steps (its rate limits), the result is shown as a preview, and the
-- seller applies it. `pending`: courier wilaya numbers still to read; `fetched`: what the courier
-- answered, by courier wilaya number. Rows are kept as the history of imports.
CREATE TABLE sellers.courier_rate_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  provider text COLLATE "C" NOT NULL CHECK (provider IN ('yalidine', 'ecotrack')),
  from_wilaya text COLLATE "C" NOT NULL CHECK (from_wilaya ~ '^[0-9]{2}$'),
  status text COLLATE "C" NOT NULL CHECK (status IN ('FETCHING', 'READY', 'APPLIED', 'FAILED')),
  pending integer[],
  fetched jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(fetched) = 'object'),
  failure text COLLATE "C" CHECK (failure IS NULL OR failure ~ '^[A-Z_]{1,40}$'),
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  applied_at timestamptz,
  CHECK ((status = 'APPLIED') = (applied_at IS NOT NULL))
);
CREATE INDEX courier_rate_imports_seller_idx
  ON sellers.courier_rate_imports (seller_id, created_at DESC);

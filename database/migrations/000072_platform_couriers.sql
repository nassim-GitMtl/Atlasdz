-- Delivery: the customer chooses the courier (approved canvas MoS7GT6tssXtYbMmMePeVo).
-- Atlas DZ's own accounts at couriers (Yalidine, Guepex, couriers on EcoTrack): their communes,
-- offices and prices are read every night; customers see each courier's price from the shop's
-- pickup wilaya to their commune, plus the Atlas DZ fee.

CREATE TABLE platform.courier_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text COLLATE "C" NOT NULL CHECK (provider IN ('yalidine', 'guepex', 'ecotrack')),
  -- EcoTrack only: the courier's own address, e.g. dhd.ecotrack.dz.
  host text COLLATE "C" CHECK (host IS NULL OR host ~ '^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$'),
  -- The name customers see (e.g. « Yalidine », « DHD »).
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  -- Sealed by the API (AES-256-GCM); never readable in clear here.
  credentials bytea NOT NULL CHECK (octet_length(credentials) BETWEEN 30 AND 4096),
  -- Offered to customers.
  enabled boolean NOT NULL DEFAULT false,
  status text COLLATE "C" NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'OK', 'FAILED')),
  failure text CHECK (failure IS NULL OR char_length(failure) <= 300),
  -- When every price and office was last read (null: read again now).
  synced_at timestamptz,
  connected_by uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  connected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((provider = 'ecotrack') = (host IS NOT NULL))
);
-- One account per courier.
CREATE UNIQUE INDEX courier_accounts_one_idx
  ON platform.courier_accounts (provider, coalesce(host, ''));

-- Reading in progress, per account and pickup wilaya (couriers limit how fast they answer).
CREATE TABLE platform.courier_rate_reads (
  account_id uuid NOT NULL REFERENCES platform.courier_accounts (id) ON DELETE CASCADE,
  -- 0: one price list from anywhere (EcoTrack).
  from_wilaya smallint NOT NULL CHECK (from_wilaya BETWEEN 0 AND 58),
  pending smallint[],
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY (account_id, from_wilaya)
);

-- Prices in centimes. A commune row (Yalidine, Guepex) or a whole-wilaya row (EcoTrack:
-- commune_id null). Null price: not delivered that way.
CREATE TABLE platform.courier_rates (
  account_id uuid NOT NULL REFERENCES platform.courier_accounts (id) ON DELETE CASCADE,
  from_wilaya smallint NOT NULL CHECK (from_wilaya BETWEEN 0 AND 58),
  to_wilaya smallint NOT NULL CHECK (to_wilaya BETWEEN 1 AND 58),
  commune_id uuid REFERENCES locations.communes (id) ON DELETE CASCADE,
  home_minor integer CHECK (home_minor IS NULL OR home_minor BETWEEN 0 AND 100000000),
  desk_minor integer CHECK (desk_minor IS NULL OR desk_minor BETWEEN 0 AND 100000000),
  read_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX courier_rates_key_idx ON platform.courier_rates
  (account_id, from_wilaya, to_wilaya, coalesce(commune_id, '00000000-0000-0000-0000-000000000000'));
CREATE INDEX courier_rates_commune_idx ON platform.courier_rates (commune_id, from_wilaya);

-- Courier offices (stop desks) where customers collect parcels.
CREATE TABLE platform.courier_desks (
  account_id uuid NOT NULL REFERENCES platform.courier_accounts (id) ON DELETE CASCADE,
  desk_key text COLLATE "C" NOT NULL CHECK (desk_key ~ '^[0-9A-Za-z_-]{1,40}$'),
  to_wilaya smallint NOT NULL CHECK (to_wilaya BETWEEN 1 AND 58),
  commune_id uuid REFERENCES locations.communes (id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  address text CHECK (address IS NULL OR char_length(address) <= 300),
  read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, desk_key)
);
CREATE INDEX courier_desks_wilaya_idx ON platform.courier_desks (account_id, to_wilaya);

-- What Atlas DZ adds to the courier's price (one row).
CREATE TABLE platform.delivery_fee_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  fee_minor integer NOT NULL DEFAULT 0 CHECK (fee_minor BETWEEN 0 AND 10000000),
  fee_bps integer NOT NULL DEFAULT 0 CHECK (fee_bps BETWEEN 0 AND 5000),
  -- Round the final price up to this many centimes (1000 = 10 DA); 0: no rounding.
  round_to_minor integer NOT NULL DEFAULT 1000 CHECK (round_to_minor IN (0, 100, 1000, 5000, 10000)),
  -- A courier whose prices are older than this is not offered.
  stale_days integer NOT NULL DEFAULT 7 CHECK (stale_days BETWEEN 1 AND 60),
  updated_by uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO platform.delivery_fee_settings (id) VALUES (true);

-- Where each shop hands its parcels to couriers: courier prices are counted from here.
ALTER TABLE sellers.sellers
  ADD COLUMN pickup_commune_id uuid REFERENCES locations.communes (id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON platform.courier_accounts, platform.courier_rate_reads,
      platform.courier_rates, platform.courier_desks TO atlas_app;
    GRANT SELECT, UPDATE ON platform.delivery_fee_settings TO atlas_app;
  END IF;
END $$;

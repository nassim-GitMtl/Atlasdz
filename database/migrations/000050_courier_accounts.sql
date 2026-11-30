-- Sellers' own courier accounts (Yalidine, EcoTrack). Credentials are sealed by the API
-- (AES-256-GCM, key derived from the identity key) and never readable in clear here.
-- One account per courier per seller; the courier is reached only on its fixed host.
CREATE TABLE sellers.courier_accounts (
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE CASCADE,
  provider text COLLATE "C" NOT NULL CHECK (provider IN ('yalidine', 'ecotrack')),
  host text COLLATE "C" CHECK (host IS NULL OR host ~ '^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$'),
  from_wilaya_name text CHECK (
    from_wilaya_name IS NULL OR char_length(from_wilaya_name) BETWEEN 1 AND 80
  ),
  credentials bytea NOT NULL CHECK (octet_length(credentials) BETWEEN 30 AND 4096),
  connected_by uuid NOT NULL,
  connected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (seller_id, provider),
  CHECK ((provider = 'ecotrack') = (host IS NOT NULL)),
  CHECK ((provider = 'yalidine') = (from_wilaya_name IS NOT NULL))
);

-- The courier parcel created for a seller order (one per order), with its last known status.
CREATE TABLE commerce.courier_parcels (
  seller_order_id uuid PRIMARY KEY REFERENCES commerce.seller_orders (id),
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id),
  provider text COLLATE "C" NOT NULL CHECK (provider IN ('yalidine', 'ecotrack')),
  tracking text COLLATE "C" NOT NULL CHECK (char_length(tracking) BETWEEN 1 AND 80),
  label_url text CHECK (label_url IS NULL OR (label_url ~ '^https://' AND char_length(label_url) <= 500)),
  status text CHECK (status IS NULL OR char_length(status) BETWEEN 1 AND 120),
  status_final boolean NOT NULL DEFAULT false,
  status_read_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX courier_parcels_open_idx
  ON commerce.courier_parcels (status_read_at NULLS FIRST) WHERE NOT status_final;

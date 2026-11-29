-- Photo files kept in the database, for deployments without a persistent disk (serverless
-- functions, e.g. the Vercel test copy). The VPS keeps photos on its disk; this table then stays
-- empty. Names are random and never reused, like the files on disk.
CREATE TABLE platform.media_files (
  file text COLLATE "C" PRIMARY KEY CHECK (
    file ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-640)?\.(jpg|png|webp)$'
  ),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 5242880),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

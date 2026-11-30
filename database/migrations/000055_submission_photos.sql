-- Photos a seller attaches to a product proposal, seen by staff before approving. On approval
-- they become the product's photos (same ids, so the stored files do not move): the first is
-- the cover, the others the gallery. Files are stored and checked like product photos.
CREATE TABLE catalog.submission_photos (
  id uuid PRIMARY KEY,
  submission_id uuid NOT NULL REFERENCES catalog.product_submissions (id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES sellers.sellers (id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES identity.users (id) ON DELETE RESTRICT,
  content_type text COLLATE "C" NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  sha256 text COLLATE "C" NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX submission_photos_submission_idx ON catalog.submission_photos (submission_id, created_at);

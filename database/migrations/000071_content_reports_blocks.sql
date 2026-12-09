-- Report and block (App Store guideline 1.2; approved canvas KTgRqnvhUmisq7zMgefZf2).
-- Customers report reviews, questions, sellers' answers and shops; staff keep or remove them
-- within 24 hours. Customers block shops and hide authors (who stay anonymous to them).

-- Sellers' answers can now be hidden by staff, like reviews and questions.
ALTER TABLE catalog.product_answers
  ADD COLUMN status text COLLATE "C" NOT NULL DEFAULT 'PUBLISHED'
    CHECK (status IN ('PUBLISHED', 'HIDDEN'));

CREATE TABLE platform.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text COLLATE "C" NOT NULL CHECK (kind IN ('REVIEW', 'QUESTION', 'ANSWER', 'SELLER')),
  target_id uuid NOT NULL,
  reporter_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  reason text COLLATE "C" NOT NULL
    CHECK (reason IN ('OFFENSIVE', 'FAKE', 'PRIVATE_INFO', 'SCAM', 'OTHER')),
  details text CHECK (details IS NULL OR char_length(btrim(details)) BETWEEN 1 AND 500),
  status text COLLATE "C" NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'KEPT', 'REMOVED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  CHECK ((status = 'OPEN') = (decided_at IS NULL))
);
-- One report per customer and item; reporting again only updates the reason.
CREATE UNIQUE INDEX content_reports_once_idx
  ON platform.content_reports (kind, target_id, reporter_id);
CREATE INDEX content_reports_open_idx
  ON platform.content_reports (created_at) WHERE status = 'OPEN';
CREATE INDEX content_reports_reporter_idx
  ON platform.content_reports (reporter_id, created_at DESC);

-- What a customer chose not to see. AUTHOR rows hold the author's user id, which is never
-- sent to the customer: the app only sees the block's id and a label.
CREATE TABLE identity.customer_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  kind text COLLATE "C" NOT NULL CHECK (kind IN ('SELLER', 'AUTHOR')),
  target_id uuid NOT NULL,
  -- For an author: hidden from one of their reviews or questions (shown in the list).
  source text COLLATE "C" CHECK (source IN ('REVIEW', 'QUESTION')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (user_id, kind, target_id),
  CHECK ((kind = 'AUTHOR') = (source IS NOT NULL))
);

-- Customers accept the terms and community rules when they create an account.
ALTER TABLE identity.users ADD COLUMN terms_accepted_at timestamptz;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'atlas_app') THEN
    GRANT SELECT, INSERT, UPDATE ON platform.content_reports TO atlas_app;
    GRANT SELECT, INSERT, DELETE ON identity.customer_blocks TO atlas_app;
  END IF;
END $$;

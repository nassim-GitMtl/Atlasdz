-- Product options: one choice per product (sizes, colours or styles), up to 30 values. Each value
-- is a variant; sellers price and stock each one (one offer per seller per variant, migration
-- 000007). Products without options keep their single unlabelled default variant.
ALTER TABLE catalog.product_variants
  ADD COLUMN label text CHECK (
    label IS NULL
    OR (char_length(label) BETWEEN 1 AND 40 AND label = btrim(label) AND label !~ '[[:cntrl:]]')
  ),
  ADD COLUMN position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 29);
CREATE UNIQUE INDEX product_variants_label_idx
  ON catalog.product_variants (product_id, lower(label)) WHERE label IS NOT NULL;

ALTER TABLE catalog.products
  ADD COLUMN variant_kind text CHECK (variant_kind IN ('size', 'color', 'style'));

-- The seller's proposal, applied when staff approve it. A revision lists every value; values
-- already sold are never removed.
ALTER TABLE catalog.product_submissions
  ADD COLUMN variant_kind text CHECK (variant_kind IN ('size', 'color', 'style')),
  ADD COLUMN variant_labels text[] NOT NULL DEFAULT '{}' CHECK (cardinality(variant_labels) <= 30),
  ADD CONSTRAINT product_submissions_variants_check
    CHECK ((variant_kind IS NULL) = (cardinality(variant_labels) = 0));

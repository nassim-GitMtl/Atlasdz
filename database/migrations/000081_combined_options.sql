-- Options with two kinds at once (owner, 2026-12-11): colour and size, colour and style, or size
-- and style. Each option is one combination ("Rouge · M"), priced and stocked on its own.
ALTER TABLE catalog.products DROP CONSTRAINT products_variant_kind_check;
ALTER TABLE catalog.products ADD CONSTRAINT products_variant_kind_check
  CHECK (variant_kind IN ('size', 'color', 'style', 'color_size', 'color_style', 'size_style'));
ALTER TABLE catalog.product_submissions DROP CONSTRAINT product_submissions_variant_kind_check;
ALTER TABLE catalog.product_submissions ADD CONSTRAINT product_submissions_variant_kind_check
  CHECK (variant_kind IN ('size', 'color', 'style', 'color_size', 'color_style', 'size_style'));

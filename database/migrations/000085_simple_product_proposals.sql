-- Simpler product proposals (owner, 2026-12-11): one language is enough and the seller may ask
-- the team to write the description (« Aidez-moi »). Until the team has done it, the language
-- left out holds the seller's own text; approval needs the team's texts.
ALTER TABLE catalog.product_submissions
  ADD COLUMN help_requested boolean NOT NULL DEFAULT false,
  ADD COLUMN missing_language text CHECK (missing_language IS NULL OR missing_language IN ('fr', 'ar'));

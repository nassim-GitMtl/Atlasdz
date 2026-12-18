-- A shop hides or deletes its own products (owner, 2026-12-18). « Masquer » pauses a live offer
-- (PAUSED, back to APPROVED on « Remettre en vente »); « Supprimer » withdraws it for good
-- (WITHDRAWN: gone from the shop, search and the seller's lists, kept for past orders). A product
-- proposal still waiting for review is withdrawn the same way (reviewed_by = the shop member).
ALTER TABLE offers.offers DROP CONSTRAINT offers_status_check,
  ADD CONSTRAINT offers_status_check
    CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'PAUSED', 'WITHDRAWN'));
ALTER TABLE catalog.product_submissions DROP CONSTRAINT product_submissions_status_check,
  ADD CONSTRAINT product_submissions_status_check
    CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'));
-- A deleted product leaves the shop's own lists (its proposals stay for the record).
ALTER TABLE catalog.product_submissions ADD COLUMN removed_at timestamptz;

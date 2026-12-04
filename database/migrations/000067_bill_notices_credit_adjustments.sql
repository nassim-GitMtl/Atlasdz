-- Managing revenue (approved canvas N4YeoSeMT77SwJbGX7eade).
-- Bill emails: each is sent once, so the bill remembers when its reminder (3 days before it is
-- due) and its overdue notice (the day the shop pauses) went out.
ALTER TABLE billing.statements
  ADD COLUMN reminded_at timestamptz,
  ADD COLUMN overdue_notified_at timestamptz;

-- Staff adjust a seller's ad credit by hand (goodwill, correction, refund, other) with an
-- explanation the seller sees; top-ups and bills keep their own rows.
ALTER TABLE billing.ad_credit_ledger
  DROP CONSTRAINT ad_credit_ledger_check,
  ADD COLUMN reason text CHECK (reason IS NULL OR reason IN ('GOODWILL', 'CORRECTION', 'REFUND', 'OTHER')),
  ADD COLUMN note text CHECK (note IS NULL OR char_length(note) BETWEEN 3 AND 200),
  ADD COLUMN actor_id uuid REFERENCES identity.users (id) ON DELETE RESTRICT,
  ADD CONSTRAINT ad_credit_ledger_source CHECK (
    (topup_id IS NOT NULL AND amount_minor > 0 AND statement_id IS NULL AND reason IS NULL)
    OR (statement_id IS NOT NULL AND amount_minor < 0 AND topup_id IS NULL AND reason IS NULL)
    OR (reason IS NOT NULL AND note IS NOT NULL AND actor_id IS NOT NULL
        AND topup_id IS NULL AND statement_id IS NULL)
  );
CREATE INDEX ad_credit_ledger_seller ON billing.ad_credit_ledger (seller_id, created_at);

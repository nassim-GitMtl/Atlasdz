-- Courier status sync: the plain stage a courier status maps to (shown to buyer and seller in
-- their language) and when the API last asked the courier. status_read_at stays the time of the
-- last successful read; status_checked_at spaces the reads of each open parcel.
ALTER TABLE commerce.courier_parcels
  ADD COLUMN stage text COLLATE "C" CHECK (
    stage IS NULL OR stage IN ('PENDING', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'ATTEMPT_FAILED',
      'DELIVERED', 'RETURNING', 'RETURNED', 'CANCELLED', 'OTHER')
  ),
  ADD COLUMN status_checked_at timestamptz,
  ADD CHECK ((status IS NULL) = (stage IS NULL));
DROP INDEX commerce.courier_parcels_open_idx;
CREATE INDEX courier_parcels_due_idx
  ON commerce.courier_parcels (status_checked_at NULLS FIRST) WHERE NOT status_final;

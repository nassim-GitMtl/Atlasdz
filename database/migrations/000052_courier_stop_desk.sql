-- Stop desk (pickup at the courier's office): the office the seller chose for a parcel, with the
-- customer's agreement, kept so the customer is told where to collect it.
ALTER TABLE commerce.courier_parcels
  ADD COLUMN stop_desk_id text COLLATE "C" CHECK (
    stop_desk_id IS NULL OR stop_desk_id ~ '^[0-9A-Za-z_-]{1,40}$'
  ),
  ADD COLUMN stop_desk_name text CHECK (
    stop_desk_name IS NULL OR char_length(stop_desk_name) BETWEEN 1 AND 120
  ),
  ADD COLUMN stop_desk_address text CHECK (
    stop_desk_address IS NULL OR char_length(stop_desk_address) BETWEEN 1 AND 300
  ),
  ADD CHECK ((stop_desk_id IS NULL) = (stop_desk_name IS NULL)),
  ADD CHECK (stop_desk_address IS NULL OR stop_desk_id IS NOT NULL);

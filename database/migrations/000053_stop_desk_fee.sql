-- Stop desk at checkout: a seller may offer collection at the courier's office in a wilaya, at
-- its own fee (usually lower than home delivery). NULL means not offered in that wilaya.
ALTER TABLE sellers.wilaya_delivery_rates
  ADD COLUMN stop_desk_fee_minor integer CHECK (
    stop_desk_fee_minor IS NULL OR stop_desk_fee_minor BETWEEN 0 AND 2000000000
  );

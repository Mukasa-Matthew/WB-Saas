-- Printed physical voucher cards (Vouchers → Print cards).
-- A code printed once is never picked for another print run, so two shops can't sell the same card.
-- Nullable, no default: instant on PostgreSQL, no table rewrite. Apply BEFORE deploying the backend.
ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS printed_at TIMESTAMPTZ;

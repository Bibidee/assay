-- Fiat-denominated checkout: the original fiat amount/currency (ref_currency, ref_amount) are kept, and the rate evidence that fixed the
-- settlement amount is stored with the request so an issued request can never be silently repriced.
-- fx_rate: fiat units per 1 USDC (scaled by 1e18, decimal string). fx_observed_at: provider observation time (ms). fx_source/fx_note: provenance and rounding.
ALTER TABLE payment_requests ADD COLUMN fx_rate TEXT;
ALTER TABLE payment_requests ADD COLUMN fx_source TEXT;
ALTER TABLE payment_requests ADD COLUMN fx_observed_at INTEGER;
ALTER TABLE payment_requests ADD COLUMN fx_note TEXT;
-- .skr recipient binding: the name the merchant typed and the address it resolved to when the request was locked.
ALTER TABLE payment_requests ADD COLUMN recipient_name TEXT;
ALTER TABLE payment_requests ADD COLUMN recipient_resolved_at INTEGER;
ALTER TABLE groups ADD COLUMN ref_currency TEXT;
ALTER TABLE groups ADD COLUMN ref_amount TEXT;
ALTER TABLE groups ADD COLUMN fx_rate TEXT;

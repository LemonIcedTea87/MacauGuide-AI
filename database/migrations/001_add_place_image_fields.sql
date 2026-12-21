-- Additive migration 001: store verified on-site photo URL and attribution credit on places.
-- Safe and idempotent on existing Neon production database.

ALTER TABLE places
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_credit TEXT;

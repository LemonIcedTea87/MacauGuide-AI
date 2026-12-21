-- Additive migration 004: enable Transport category for both tourist and resident audiences.
-- Tourists and residents both rely on Macau ports, airport, ferry terminals, and LRT stations.

UPDATE categories
SET audience = 'both'
WHERE category_id = 'transport';

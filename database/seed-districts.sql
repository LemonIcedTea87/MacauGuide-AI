-- Official Macau geographic district records.
-- Idempotent seed script; safe to re-run without dropping existing data.

INSERT INTO districts (
  district_id,
  name_zh,
  name_pt,
  name_en,
  sort_order,
  is_active
)
VALUES
  ('macau_peninsula', '澳門半島', 'Península de Macau', 'Macao Peninsula', 10, TRUE),
  ('taipa', '氹仔', 'Taipa', 'Taipa', 20, TRUE),
  ('cotai', '路氹城', 'Cotai', 'Cotai', 30, TRUE),
  ('coloane', '路環', 'Coloane', 'Coloane', 40, TRUE)
ON CONFLICT (district_id) DO UPDATE SET
  name_zh = EXCLUDED.name_zh,
  name_pt = EXCLUDED.name_pt,
  name_en = EXCLUDED.name_en,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

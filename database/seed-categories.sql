-- Initial category records used by the current mini-program filters.
-- "all" is a UI-only filter and is intentionally not stored as a category.
-- These are category definitions, not verified place data.

INSERT INTO categories (
  category_id,
  name_zh,
  name_en,
  audience,
  sort_order,
  is_active
)
VALUES
  ('heritage', '歷史文化', 'Heritage & Culture', 'tourist', 10, TRUE),
  ('museum', '博物館', 'Museums', 'tourist', 20, TRUE),
  ('landmark', '城市地標', 'City Landmarks', 'tourist', 30, TRUE),
  ('shopping', '購物', 'Shopping', 'tourist', 40, TRUE),
  ('library', '圖書館', 'Libraries', 'resident', 10, TRUE),
  ('park', '公園', 'Parks', 'resident', 20, TRUE),
  ('public_service', '公共服務', 'Public Services', 'resident', 30, TRUE),
  ('transport', '交通', 'Transport', 'resident', 40, TRUE)
ON CONFLICT (category_id) DO UPDATE SET
  name_zh = EXCLUDED.name_zh,
  name_en = EXCLUDED.name_en,
  audience = EXCLUDED.audience,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- Standard facility type dictionary.
-- Availability per place is tracked separately in place_facilities (available / not_available / unknown).

INSERT INTO facility_types (
  facility_type_id,
  name_zh,
  name_en,
  description,
  is_active
)
VALUES
  ('wheelchair_access', '無障礙通道', 'Wheelchair Access', '場地提供無障礙出入口或通道設施。', TRUE),
  ('restroom', '洗手間', 'Restroom', '場地內設有公眾洗手間。', TRUE),
  ('wifi', '免費 Wi-Fi', 'Free Wi-Fi', '場地提供免費無線上網服務。', TRUE),
  ('air_conditioning', '空調', 'Air Conditioning', '室內空間提供空調設施。', TRUE),
  ('guided_tour', '導賞服務', 'Guided Tour', '場地提供官方導賞或語音導覽服務。', TRUE),
  ('drinking_water', '飲水設施', 'Drinking Water', '場地提供公眾飲水機或飲水設施。', TRUE),
  ('parking', '泊車設施', 'Parking', '場地或鄰近附設公眾泊車位。', TRUE),
  ('reading_area', '閱覽區', 'Reading Area', '場地設有公眾閱覽或自修空間。', TRUE)
ON CONFLICT (facility_type_id) DO UPDATE SET
  name_zh = EXCLUDED.name_zh,
  name_en = EXCLUDED.name_en,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

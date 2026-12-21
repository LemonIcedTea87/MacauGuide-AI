-- Additive migration 005: Trilingual (zh-Hant / en / pt) fields across categories, facility_types, and places.
-- Preserves least-privilege isolation for macauguide_api_reader (SELECT-only on core tables).

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS name_pt TEXT;

ALTER TABLE facility_types
  ADD COLUMN IF NOT EXISTS name_pt TEXT;

ALTER TABLE places
  ADD COLUMN IF NOT EXISTS summary_en TEXT,
  ADD COLUMN IF NOT EXISTS summary_pt TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS description_pt TEXT,
  ADD COLUMN IF NOT EXISTS address_en TEXT,
  ADD COLUMN IF NOT EXISTS address_pt TEXT;

UPDATE categories SET name_pt = 'Património e Cultura' WHERE category_id = 'heritage';
UPDATE categories SET name_pt = 'Museus' WHERE category_id = 'museum';
UPDATE categories SET name_pt = 'Marcos da Cidade' WHERE category_id = 'landmark';
UPDATE categories SET name_pt = 'Compras' WHERE category_id = 'shopping';
UPDATE categories SET name_pt = 'Bibliotecas' WHERE category_id = 'library';
UPDATE categories SET name_pt = 'Parques' WHERE category_id = 'park';
UPDATE categories SET name_pt = 'Serviços Públicos' WHERE category_id = 'public_service';
UPDATE categories SET name_pt = 'Transportes' WHERE category_id = 'transport';

UPDATE facility_types SET name_pt = 'Acesso sem Barreiras' WHERE facility_type_id = 'wheelchair_access';
UPDATE facility_types SET name_pt = 'Casas de Banho' WHERE facility_type_id = 'restroom';
UPDATE facility_types SET name_pt = 'Wi-Fi Gratuito' WHERE facility_type_id = 'wifi';
UPDATE facility_types SET name_pt = 'Ar Condicionado' WHERE facility_type_id = 'air_conditioning';
UPDATE facility_types SET name_pt = 'Visitas Guiadas' WHERE facility_type_id = 'guided_tour';
UPDATE facility_types SET name_pt = 'Água Potável' WHERE facility_type_id = 'drinking_water';
UPDATE facility_types SET name_pt = 'Estacionamento' WHERE facility_type_id = 'parking';
UPDATE facility_types SET name_pt = 'Sala de Leitura' WHERE facility_type_id = 'reading_area';

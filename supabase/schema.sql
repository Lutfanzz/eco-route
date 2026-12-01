-- ============================================================================
-- EcoRoute SBY — Skema Database & Storage Supabase
-- Jalankan seluruh script ini di Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Tabel Titik Infrastruktur Sampah (Central Tong, Gang Sempit, TPS, Pembeli, TPA)
CREATE TABLE IF NOT EXISTS public.waste_nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('CENTRAL_BIN', 'NARROW_ALLEY', 'TPS', 'INDUSTRY_BUYER', 'TPA_BENOWO')),
  district TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  capacity_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  current_load_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  fill_percentage INTEGER NOT NULL DEFAULT 0 CHECK (fill_percentage >= 0 AND fill_percentage <= 100),
  status TEXT NOT NULL DEFAULT 'GREEN' CHECK (status IN ('GREEN', 'YELLOW', 'RED')),
  dominant_waste TEXT NOT NULL DEFAULT 'MIXED_RESIDUAL' CHECK (dominant_waste IN ('ORGANIC', 'PLASTIC_PET', 'CARDBOARD', 'MIXED_RESIDUAL')),
  alley_radius_meter INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Gangguan Jalan Dinamis
CREATE TABLE IF NOT EXISTS public.road_disruptions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL UNIQUE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  radius_meter INTEGER NOT NULL DEFAULT 180,
  delay_minutes INTEGER NOT NULL DEFAULT 12,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Marketplace Limbah Sirkular
CREATE TABLE IF NOT EXISTS public.marketplace_items (
  id TEXT PRIMARY KEY,
  source_node_id TEXT NOT NULL,
  source_name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  waste_category TEXT NOT NULL CHECK (waste_category IN ('ORGANIC', 'PLASTIC_PET', 'CARDBOARD', 'MIXED_RESIDUAL')),
  title TEXT NOT NULL,
  weight_kg DOUBLE PRECISION NOT NULL CHECK (weight_kg > 0),
  price_per_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'TAKEN')),
  buyer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Riwayat Deteksi Kamera AI (Gemini Vision)
CREATE TABLE IF NOT EXISTS public.waste_detections (
  id TEXT PRIMARY KEY,
  node_id TEXT NOT NULL,
  node_name TEXT NOT NULL,
  waste_category TEXT NOT NULL CHECK (waste_category IN ('ORGANIC', 'PLASTIC_PET', 'CARDBOARD', 'MIXED_RESIDUAL')),
  fill_percentage INTEGER NOT NULL CHECK (fill_percentage >= 0 AND fill_percentage <= 100),
  estimated_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  decision TEXT NOT NULL CHECK (decision IN ('ANGKUT_TPA', 'LAYAK_MARKETPLACE')),
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  ai_note TEXT NOT NULL,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel State Karbon & Rute Terakhir (1 baris untuk workspace pilot)
CREATE TABLE IF NOT EXISTS public.carbon_state (
  id TEXT PRIMARY KEY,
  regular_route JSONB,
  eco_route JSONB,
  regular_truck_emission_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  optimized_truck_emission_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  truck_emission_saved_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  waste_diverted_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  waste_emission_avoided_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_carbon_saved_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Row Level Security (RLS) — Mode Prototipe Terbuka (tanpa login berlapis)
-- Catatan: Untuk produksi multi-user, batasi policy ke authenticated users.
-- ============================================================================
ALTER TABLE public.waste_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_disruptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_detections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carbon_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public prototype access waste_nodes" ON public.waste_nodes;
CREATE POLICY "Public prototype access waste_nodes"
  ON public.waste_nodes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public prototype access road_disruptions" ON public.road_disruptions;
CREATE POLICY "Public prototype access road_disruptions"
  ON public.road_disruptions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public prototype access marketplace_items" ON public.marketplace_items;
CREATE POLICY "Public prototype access marketplace_items"
  ON public.marketplace_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public prototype access waste_detections" ON public.waste_detections;
CREATE POLICY "Public prototype access waste_detections"
  ON public.waste_detections FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public prototype access carbon_state" ON public.carbon_state;
CREATE POLICY "Public prototype access carbon_state"
  ON public.carbon_state FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================
-- Storage Bucket untuk Foto Scan Tong (waste-scans)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('waste-scans', 'waste-scans', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read waste-scans" ON storage.objects;
CREATE POLICY "Public read waste-scans"
  ON storage.objects FOR SELECT USING (bucket_id = 'waste-scans');

DROP POLICY IF EXISTS "Public insert waste-scans" ON storage.objects;
CREATE POLICY "Public insert waste-scans"
  ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'waste-scans');

-- ============================================================================
-- Seed Data Awal Koridor Surabaya (Keputih - Sukolilo - Rungkut SIER - Benowo)
-- ============================================================================
INSERT INTO public.waste_nodes
  (id, name, type, district, lat, lng, capacity_kg, current_load_kg, fill_percentage, status, dominant_waste, alley_radius_meter)
VALUES
  ('bin-keputih-01', 'Central Tong Keputih 01', 'CENTRAL_BIN', 'Keputih', -7.2866, 112.7976, 500, 410, 82, 'RED', 'MIXED_RESIDUAL', NULL),
  ('bin-gebang-01', 'Central Tong Gebang 01', 'CENTRAL_BIN', 'Gebang', -7.2819, 112.8031, 500, 280, 56, 'YELLOW', 'PLASTIC_PET', NULL),
  ('bin-rungkut-01', 'Central Tong Rungkut 01', 'CENTRAL_BIN', 'Rungkut SIER', -7.3191, 112.7724, 500, 390, 78, 'RED', 'CARDBOARD', NULL),
  ('tps-sukolilo', 'TPS Sukolilo', 'TPS', 'Sukolilo', -7.2918, 112.7849, 1000, 820, 82, 'RED', 'MIXED_RESIDUAL', NULL),
  ('alley-keputih-01', 'Gang Sempit Keputih', 'NARROW_ALLEY', 'Keputih', -7.2884, 112.7952, 0, 0, 0, 'GREEN', 'MIXED_RESIDUAL', 150),
  ('alley-galang-01', 'Gang Sempit Gebang', 'NARROW_ALLEY', 'Gebang', -7.2809, 112.8015, 0, 0, 0, 'GREEN', 'MIXED_RESIDUAL', 150),
  ('buyer-sier', 'PT Daur Ulang Plastik SIER', 'INDUSTRY_BUYER', 'Rungkut SIER', -7.3242, 112.7705, 0, 0, 0, 'GREEN', 'PLASTIC_PET', NULL),
  ('buyer-rungkut', 'UMKM Kerajinan Kardus Rungkut', 'INDUSTRY_BUYER', 'Rungkut SIER', -7.3154, 112.7813, 0, 0, 0, 'GREEN', 'CARDBOARD', NULL),
  ('buyer-wonorejo', 'Budidaya Maggot BSF Wonorejo', 'INDUSTRY_BUYER', 'Rungkut SIER', -7.3298, 112.8012, 0, 0, 0, 'GREEN', 'ORGANIC', NULL),
  ('tpa-benowo', 'TPA Benowo', 'TPA_BENOWO', 'Benowo', -7.2134, 112.6345, 0, 0, 0, 'GREEN', 'MIXED_RESIDUAL', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.carbon_state (id)
VALUES ('pilot')
ON CONFLICT (id) DO NOTHING;

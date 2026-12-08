-- Phase 1: Initial Schema for Drama Ranking App
-- Tables: dramas, options, properties, views, settings
-- Storage: media bucket

-- Helper function for single-owner RLS.
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    lower(auth.jwt() ->> 'email') = lower('sufiyanshiraj@gmail.com'),
    false
  );
$$;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. dramas
CREATE TABLE IF NOT EXISTS public.dramas (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT,
  rating NUMERIC(3,1) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 10)),
  genres TEXT[] NOT NULL DEFAULT '{}',
  tags TEXT[] NOT NULL DEFAULT '{}',
  "cast" TEXT[] NOT NULL DEFAULT '{}',
  director TEXT NOT NULL DEFAULT '',
  writer TEXT NOT NULL DEFAULT '',
  release_date DATE,
  total_episodes TEXT NOT NULL DEFAULT '',
  where_to_watch TEXT[] NOT NULL DEFAULT '{}',
  click_to_watch TEXT NOT NULL DEFAULT '',
  release_status TEXT,
  watch_status TEXT,
  available_in_drama_key BOOLEAN NOT NULL DEFAULT false,
  watch_order INTEGER,
  note JSONB,
  cover_path TEXT,
  cover_thumb_path TEXT,
  rank_position DOUBLE PRECISION,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dramas_rank_position ON public.dramas (rank_position NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_dramas_watch_order ON public.dramas (watch_order NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_dramas_watch_status ON public.dramas (watch_status);

CREATE TRIGGER trg_dramas_updated_at
  BEFORE UPDATE ON public.dramas
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. options (managed option lists for select, multi-select, and status)
CREATE TABLE IF NOT EXISTS public.options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'default',
  group_name TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (property, name)
);

CREATE INDEX IF NOT EXISTS idx_options_property_order ON public.options (property, sort_order);

-- 3. properties (system + custom property definitions)
CREATE TABLE IF NOT EXISTS public.properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('text', 'number', 'select', 'multi-select', 'date', 'checkbox', 'url', 'status')),
  is_system BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 4. views (saved gallery/table views)
CREATE TABLE IF NOT EXISTS public.views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  layout TEXT NOT NULL DEFAULT 'gallery' CHECK (layout IN ('gallery', 'table')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false
);

-- 5. settings (site-wide settings such as banner image)
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_settings_updated_at
  BEFORE UPDATE ON public.settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enable Row-Level Security on all tables
ALTER TABLE public.dramas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Public read-only policies
CREATE POLICY "Public read dramas" ON public.dramas FOR SELECT USING (true);
CREATE POLICY "Public read options" ON public.options FOR SELECT USING (true);
CREATE POLICY "Public read properties" ON public.properties FOR SELECT USING (true);
CREATE POLICY "Public read views" ON public.views FOR SELECT USING (true);
CREATE POLICY "Public read settings" ON public.settings FOR SELECT USING (true);

-- Owner-only write policies
CREATE POLICY "Owner insert dramas" ON public.dramas FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "Owner update dramas" ON public.dramas FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "Owner delete dramas" ON public.dramas FOR DELETE USING (public.is_owner());

CREATE POLICY "Owner insert options" ON public.options FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "Owner update options" ON public.options FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "Owner delete options" ON public.options FOR DELETE USING (public.is_owner());

CREATE POLICY "Owner insert properties" ON public.properties FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "Owner update properties" ON public.properties FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "Owner delete properties" ON public.properties FOR DELETE USING (public.is_owner());

CREATE POLICY "Owner insert views" ON public.views FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "Owner update views" ON public.views FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "Owner delete views" ON public.views FOR DELETE USING (public.is_owner());

CREATE POLICY "Owner insert settings" ON public.settings FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "Owner update settings" ON public.settings FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "Owner delete settings" ON public.settings FOR DELETE USING (public.is_owner());

-- Schema & table privileges (ensures anon/authenticated/service_role can access tables subject to RLS)
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner() TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;

-- Storage bucket for covers and banner
INSERT INTO storage.buckets (id, name, public)
VALUES ('media', 'media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read media" ON storage.objects
  FOR SELECT USING (bucket_id = 'media');

CREATE POLICY "Owner upload media" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'media' AND public.is_owner());

CREATE POLICY "Owner update media" ON storage.objects
  FOR UPDATE USING (bucket_id = 'media' AND public.is_owner());

CREATE POLICY "Owner delete media" ON storage.objects
  FOR DELETE USING (bucket_id = 'media' AND public.is_owner());

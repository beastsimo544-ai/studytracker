-- Add lightweight JSONB cloud preferences sync columns on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferences_json jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS preferences_updated_at timestamptz;

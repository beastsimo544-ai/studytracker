-- Add dedicated profile_quote column on profiles for personal user quotes/bios
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_quote text;

-- Cross-device live timer sync between Web & Android app via Supabase Realtime
-- Idempotent. Run once in Supabase Dashboard -> SQL Editor.
-- Note: public.profiles already has REPLICA IDENTITY FULL, supabase_realtime publication,
-- and owner SELECT/UPDATE RLS policies. Works cleanly even when Ghost Mode is enabled.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_timer_state jsonb;

-- Weighted Ultradian Focus Score metrics & Deep Focus Mode state
-- Safe to run multiple times (idempotent).

ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS focus_score integer CHECK (focus_score >= 0 AND focus_score <= 100),
  ADD COLUMN IF NOT EXISTS longest_block_minutes integer CHECK (longest_block_minutes >= 0),
  ADD COLUMN IF NOT EXISTS early_switches integer NOT NULL DEFAULT 0 CHECK (early_switches >= 0);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deep_focus_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deep_focus_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_created_focus
  ON public.study_sessions (user_id, created_at DESC);

COMMENT ON COLUMN public.study_sessions.focus_score IS
  'Weighted ultradian focus score (0-100%) rewarding uninterrupted 90-minute focus blocks and penalizing early context switches (<60m).';
COMMENT ON COLUMN public.study_sessions.longest_block_minutes IS
  'Duration in minutes of the longest uninterrupted focus block within this session.';
COMMENT ON COLUMN public.study_sessions.early_switches IS
  'Number of breaks or distracting-site switches taken before completing a 60-minute uninterrupted block.';
COMMENT ON COLUMN public.profiles.deep_focus_enabled IS
  'Real-time Deep Focus Mode toggle synced between the web timer and Chrome extension (blocks both Distracting and Neutral tabs).';

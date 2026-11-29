-- StudyTracker Performance Indexes Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: speeds up RLS ownership checks, leaderboards, and time-range queries as user count grows.

CREATE INDEX IF NOT EXISTS study_sessions_user_created_idx
  ON public.study_sessions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS subjects_user_created_idx
  ON public.subjects (user_id, created_at);

CREATE INDEX IF NOT EXISTS exams_user_date_idx
  ON public.exams (user_id, exam_date);

CREATE INDEX IF NOT EXISTS friendships_requester_status_idx
  ON public.friendships (requester_id, status, addressee_id);

CREATE INDEX IF NOT EXISTS friendships_addressee_status_idx
  ON public.friendships (addressee_id, status, requester_id);

CREATE INDEX IF NOT EXISTS friendships_requester_created_idx
  ON public.friendships (requester_id, created_at DESC);

CREATE INDEX IF NOT EXISTS study_group_members_user_group_idx
  ON public.study_group_members (user_id, group_id);

CREATE INDEX IF NOT EXISTS study_challenges_creator_created_idx
  ON public.study_challenges (creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS profiles_user_id_idx
  ON public.profiles (user_id);

CREATE INDEX IF NOT EXISTS profiles_live_studying_idx
  ON public.profiles (studying_started_at)
  WHERE studying_started_at IS NOT NULL;

ANALYZE public.profiles;
ANALYZE public.subjects;
ANALYZE public.study_sessions;
ANALYZE public.exams;
ANALYZE public.screen_time_logs;
ANALYZE public.friendships;
ANALYZE public.study_groups;
ANALYZE public.study_group_members;
ANALYZE public.study_challenges;
ANALYZE public.study_challenge_participants;
ANALYZE public.user_feedback;

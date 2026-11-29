-- StudyTracker Security, RLS Lock-Down, Usage Quotas & Beta Feedback Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: can be re-run without duplicating policies or triggers.

-- 1. Block all unauthenticated (`anon`) table and sequence access
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;

-- 2. Create frictionless in-app Beta Feedback table
CREATE TABLE IF NOT EXISTS public.user_feedback (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email text,
  category text NOT NULL CHECK (category IN ('bug', 'feature', 'feedback')),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 5 AND 2000),
  page_path text,
  platform text NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'android')),
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_feedback_user_created_idx
  ON public.user_feedback (user_id, created_at DESC);

GRANT SELECT, INSERT ON public.user_feedback TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 3. Guarantee Row Level Security (RLS) is enabled on EVERY public table
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.screen_time_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.study_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.study_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.study_challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_feedback ENABLE ROW LEVEL SECURITY;

-- 4. Lock down core per-user tables so every read/write/delete requires auth.uid()

-- subjects
DROP POLICY IF EXISTS "Users can view own subjects" ON public.subjects;
CREATE POLICY "Users can view own subjects" ON public.subjects
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own subjects" ON public.subjects;
CREATE POLICY "Users can insert own subjects" ON public.subjects
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own subjects" ON public.subjects;
CREATE POLICY "Users can update own subjects" ON public.subjects
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own subjects" ON public.subjects;
CREATE POLICY "Users can delete own subjects" ON public.subjects
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- study_sessions (INSERT/UPDATE/DELETE strictly own; SELECT includes accepted friends & groupmates for leaderboards/challenges)
DROP POLICY IF EXISTS "Users can view own sessions" ON public.study_sessions;
DROP POLICY IF EXISTS "Users can view friends study sessions" ON public.study_sessions;
CREATE POLICY "Users can view friends study sessions" ON public.study_sessions
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.friendships f
      WHERE f.status = 'accepted'
        AND (
          (f.requester_id = (SELECT auth.uid()) AND f.addressee_id = public.study_sessions.user_id)
          OR (f.addressee_id = (SELECT auth.uid()) AND f.requester_id = public.study_sessions.user_id)
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.study_group_members m1
      JOIN public.study_group_members m2 ON m1.group_id = m2.group_id
      WHERE m1.user_id = (SELECT auth.uid())
        AND m2.user_id = public.study_sessions.user_id
    )
  );

DROP POLICY IF EXISTS "Users can insert own sessions" ON public.study_sessions;
CREATE POLICY "Users can insert own sessions" ON public.study_sessions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own sessions" ON public.study_sessions;
CREATE POLICY "Users can update own sessions" ON public.study_sessions
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own sessions" ON public.study_sessions;
CREATE POLICY "Users can delete own sessions" ON public.study_sessions
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- exams
DROP POLICY IF EXISTS "Users can view own exams" ON public.exams;
CREATE POLICY "Users can view own exams" ON public.exams
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own exams" ON public.exams;
CREATE POLICY "Users can insert own exams" ON public.exams
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own exams" ON public.exams;
CREATE POLICY "Users can update own exams" ON public.exams
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own exams" ON public.exams;
CREATE POLICY "Users can delete own exams" ON public.exams
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- screen_time_logs
DROP POLICY IF EXISTS "Users can view own screen time logs" ON public.screen_time_logs;
CREATE POLICY "Users can view own screen time logs" ON public.screen_time_logs
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own screen time logs" ON public.screen_time_logs;
CREATE POLICY "Users can insert own screen time logs" ON public.screen_time_logs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own screen time logs" ON public.screen_time_logs;
CREATE POLICY "Users can update own screen time logs" ON public.screen_time_logs
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own screen time logs" ON public.screen_time_logs;
CREATE POLICY "Users can delete own screen time logs" ON public.screen_time_logs
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- profiles (SELECT for authenticated friend search/leaderboard; writes strictly own user_id)
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
CREATE POLICY "Users can delete own profile" ON public.profiles
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- user_feedback (testers can submit & read their own reports only)
DROP POLICY IF EXISTS "Users can view own feedback" ON public.user_feedback;
CREATE POLICY "Users can view own feedback" ON public.user_feedback
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can submit own feedback" ON public.user_feedback;
CREATE POLICY "Users can submit own feedback" ON public.user_feedback
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- Tighten WITH CHECK on challenge updates without introducing RLS recursion
DROP POLICY IF EXISTS "Participants and group members can update study challenges" ON public.study_challenges;
CREATE POLICY "Participants and group members can update study challenges"
  ON public.study_challenges
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = creator_id
    OR EXISTS (
      SELECT 1
      FROM public.study_challenge_participants scp
      WHERE scp.challenge_id = public.study_challenges.id
        AND scp.user_id = (SELECT auth.uid())
    )
    OR (
      scope = 'group'
      AND group_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.study_group_members sgm
        WHERE sgm.group_id = public.study_challenges.group_id
          AND sgm.user_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    creator_id IS NOT NULL
    AND char_length(trim(title)) BETWEEN 1 AND 80
  );

DROP POLICY IF EXISTS "Users or challenge creators can update challenge participants" ON public.study_challenge_participants;
CREATE POLICY "Users or challenge creators can update challenge participants"
  ON public.study_challenge_participants
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.study_challenges sc
      WHERE sc.id = public.study_challenge_participants.challenge_id
        AND sc.creator_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.study_challenges sc
      WHERE sc.id = public.study_challenge_participants.challenge_id
        AND sc.creator_id = (SELECT auth.uid())
    )
  );

-- 5. Enforce DB-level usage quotas, anti-abuse caps & safe input validation
CREATE OR REPLACE FUNCTION public.enforce_studytracker_write_limits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  recent_count integer;
  total_count integer;
  clean_val text;
BEGIN
  -- Skip server-side service_role and SQL editor migrations
  IF current_setting('role', true) <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'study_sessions' THEN
    IF NEW.duration IS NULL OR NEW.duration < 1 OR NEW.duration > 86400 THEN
      RAISE EXCEPTION 'Study session duration must be between 1 second and 24 hours.';
    END IF;
    clean_val := btrim(regexp_replace(coalesce(NEW.subject, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g'));
    IF char_length(clean_val) < 1 OR char_length(clean_val) > 80 THEN
      RAISE EXCEPTION 'Subject must be between 1 and 80 characters.';
    END IF;
    NEW.subject := clean_val;

    IF NEW.note IS NOT NULL THEN
      NEW.note := nullif(left(btrim(regexp_replace(NEW.note, E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F<>]', '', 'g')), 500), '');
    END IF;

    IF TG_OP = 'INSERT' THEN
      SELECT count(*) INTO recent_count
      FROM public.study_sessions
      WHERE user_id = NEW.user_id
        AND created_at >= now() - interval '24 hours';

      IF recent_count >= 60 THEN
        RAISE EXCEPTION 'Daily rate limit reached: maximum 60 study sessions per 24 hours.';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'subjects' THEN
    clean_val := btrim(regexp_replace(coalesce(NEW.name, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g'));
    IF char_length(clean_val) < 1 OR char_length(clean_val) > 60 THEN
      RAISE EXCEPTION 'Subject name must be between 1 and 60 characters.';
    END IF;
    NEW.name := clean_val;

    IF TG_OP = 'INSERT' THEN
      SELECT count(*) INTO total_count
      FROM public.subjects
      WHERE user_id = NEW.user_id;

      IF total_count >= 50 THEN
        RAISE EXCEPTION 'Subject limit reached: maximum 50 subjects per account.';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'exams' THEN
    clean_val := btrim(regexp_replace(coalesce(NEW.title, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g'));
    IF char_length(clean_val) < 1 OR char_length(clean_val) > 100 THEN
      RAISE EXCEPTION 'Exam title must be between 1 and 100 characters.';
    END IF;
    NEW.title := clean_val;

    IF NEW.subject IS NOT NULL THEN
      NEW.subject := nullif(left(btrim(regexp_replace(NEW.subject, E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 60), '');
    END IF;

    IF TG_OP = 'INSERT' THEN
      SELECT count(*) INTO total_count
      FROM public.exams
      WHERE user_id = NEW.user_id;

      IF total_count >= 60 THEN
        RAISE EXCEPTION 'Exam limit reached: maximum 60 exams per account.';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'friendships' AND TG_OP = 'INSERT' THEN
    SELECT count(*) INTO recent_count
    FROM public.friendships
    WHERE requester_id = NEW.requester_id
      AND created_at >= now() - interval '24 hours';

    IF recent_count >= 25 THEN
      RAISE EXCEPTION 'Daily friend request limit reached (max 25 per 24 hours).';
    END IF;

  ELSIF TG_TABLE_NAME = 'study_groups' THEN
    clean_val := btrim(regexp_replace(coalesce(NEW.name, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g'));
    IF char_length(clean_val) < 1 OR char_length(clean_val) > 60 THEN
      RAISE EXCEPTION 'Group name must be between 1 and 60 characters.';
    END IF;
    NEW.name := clean_val;

    IF NEW.champion_quote IS NOT NULL THEN
      NEW.champion_quote := nullif(left(btrim(regexp_replace(NEW.champion_quote, E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 160), '');
    END IF;

    IF TG_OP = 'INSERT' THEN
      SELECT count(*) INTO total_count
      FROM public.study_groups
      WHERE created_by = NEW.created_by;

      IF total_count >= 15 THEN
        RAISE EXCEPTION 'Group limit reached: maximum 15 study groups created per user.';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'study_challenges' THEN
    NEW.title := left(btrim(regexp_replace(coalesce(NEW.title, ''), E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 80);
    IF TG_OP = 'INSERT' THEN
      SELECT count(*) INTO recent_count
      FROM public.study_challenges
      WHERE creator_id = NEW.creator_id
        AND created_at >= now() - interval '24 hours';

      IF recent_count >= 15 THEN
        RAISE EXCEPTION 'Daily challenge limit reached (max 15 challenges per 24 hours).';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'user_feedback' AND TG_OP = 'INSERT' THEN
    NEW.message := left(btrim(regexp_replace(coalesce(NEW.message, ''), E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F<>]', '', 'g')), 2000);
    IF char_length(NEW.message) < 5 THEN
      RAISE EXCEPTION 'Feedback message must be at least 5 characters.';
    END IF;

    SELECT count(*) INTO recent_count
    FROM public.user_feedback
    WHERE user_id = NEW.user_id
      AND created_at >= now() - interval '24 hours';

    IF recent_count >= 10 THEN
      RAISE EXCEPTION 'Feedback rate limit reached (max 10 reports per 24 hours).';
    END IF;

  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.daily_goal_minutes IS NOT NULL THEN
      NEW.daily_goal_minutes := greatest(5, least(1440, NEW.daily_goal_minutes));
    END IF;
    IF NEW.username IS NOT NULL THEN
      NEW.username := nullif(left(btrim(regexp_replace(NEW.username, E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 30), '');
    END IF;
    IF NEW.champion_quote IS NOT NULL THEN
      NEW.champion_quote := nullif(left(btrim(regexp_replace(NEW.champion_quote, E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 160), '');
    END IF;
    IF NEW.studying_subject IS NOT NULL THEN
      NEW.studying_subject := nullif(left(btrim(regexp_replace(NEW.studying_subject, E'[\\x00-\\x1F\\x7F<>]', '', 'g')), 80), '');
    END IF;
    IF NEW.avatar_url IS NOT NULL AND btrim(NEW.avatar_url) <> '' THEN
      IF NOT (
        btrim(NEW.avatar_url) ~* '^https?://'
        OR btrim(NEW.avatar_url) ~* '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$'
      ) THEN
        RAISE EXCEPTION 'Invalid avatar image URL format.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_limits_study_sessions ON public.study_sessions;
CREATE TRIGGER enforce_limits_study_sessions
  BEFORE INSERT OR UPDATE ON public.study_sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_subjects ON public.subjects;
CREATE TRIGGER enforce_limits_subjects
  BEFORE INSERT OR UPDATE ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_exams ON public.exams;
CREATE TRIGGER enforce_limits_exams
  BEFORE INSERT OR UPDATE ON public.exams
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_friendships ON public.friendships;
CREATE TRIGGER enforce_limits_friendships
  BEFORE INSERT ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_study_groups ON public.study_groups;
CREATE TRIGGER enforce_limits_study_groups
  BEFORE INSERT OR UPDATE ON public.study_groups
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_study_challenges ON public.study_challenges;
CREATE TRIGGER enforce_limits_study_challenges
  BEFORE INSERT OR UPDATE ON public.study_challenges
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_user_feedback ON public.user_feedback;
CREATE TRIGGER enforce_limits_user_feedback
  BEFORE INSERT ON public.user_feedback
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

DROP TRIGGER IF EXISTS enforce_limits_profiles ON public.profiles;
CREATE TRIGGER enforce_limits_profiles
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_studytracker_write_limits();

-- 6. Verification check: every table in public schema should show rowsecurity = true
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

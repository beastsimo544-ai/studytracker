-- Ghost Mode: hide live studying status & keep study hours private to yourself
-- Idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Add ghost_mode flag on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ghost_mode boolean NOT NULL DEFAULT false;

-- 2. Auto-clear live studying status whenever ghost_mode is enabled
CREATE OR REPLACE FUNCTION public.clear_live_status_when_ghost_mode_enabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE(NEW.ghost_mode, false) = true THEN
    NEW.studying_subject := NULL;
    NEW.studying_started_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clear_live_status_when_ghost_mode_enabled_trigger ON public.profiles;
CREATE TRIGGER clear_live_status_when_ghost_mode_enabled_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_live_status_when_ghost_mode_enabled();

-- 3. Enforce ghost_mode in study_sessions SELECT RLS (owner & admins keep access)
DROP POLICY IF EXISTS "Users can view friends study sessions" ON public.study_sessions;
CREATE POLICY "Users can view friends study sessions" ON public.study_sessions
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_current_user_admin()
    OR (
      EXISTS (
        SELECT 1
        FROM public.friendships f
        WHERE f.status = 'accepted'
          AND (
            (f.requester_id = (SELECT auth.uid()) AND f.addressee_id = public.study_sessions.user_id)
            OR (f.addressee_id = (SELECT auth.uid()) AND f.requester_id = public.study_sessions.user_id)
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.profiles gp
        WHERE gp.user_id = public.study_sessions.user_id
          AND COALESCE(gp.ghost_mode, false) = true
      )
    )
    OR (
      EXISTS (
        SELECT 1
        FROM public.study_group_members m1
        JOIN public.study_group_members m2 ON m1.group_id = m2.group_id
        WHERE m1.user_id = (SELECT auth.uid())
          AND m2.user_id = public.study_sessions.user_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.profiles gp
        WHERE gp.user_id = public.study_sessions.user_id
          AND COALESCE(gp.ghost_mode, false) = true
      )
    )
  );

-- 4. Exclude ghost_mode users from Global Daily Rank leaderboard (preserves country_code & 4 AM reset)
DROP FUNCTION IF EXISTS public.get_global_daily_leaderboard(integer);
DROP FUNCTION IF EXISTS public.get_global_daily_leaderboard(integer, integer);
DROP FUNCTION IF EXISTS public.get_global_daily_leaderboard(integer, integer, integer);

CREATE OR REPLACE FUNCTION public.get_global_daily_leaderboard(
  p_limit integer DEFAULT 100,
  p_day_offset integer DEFAULT 0,
  p_tz_offset_minutes integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 100), 200));
  v_day_offset integer := GREATEST(0, LEAST(COALESCE(p_day_offset, 0), 89));
  v_tz_minutes integer := GREATEST(-720, LEAST(COALESCE(p_tz_offset_minutes, 0), 840));
  v_local_now timestamp := (now() AT TIME ZONE 'UTC') + make_interval(mins => v_tz_minutes);
  v_local_study_day_start timestamp := date_trunc('day', v_local_now - interval '4 hours') + interval '4 hours' - make_interval(days => v_day_offset);
  v_day_start timestamptz := (v_local_study_day_start - make_interval(mins => v_tz_minutes)) AT TIME ZONE 'UTC';
  v_day_end timestamptz := v_day_start + interval '1 day';
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Authentication required.');
  END IF;

  WITH subject_totals AS (
    SELECT
      ss.user_id,
      ss.subject,
      SUM(ss.duration)::bigint AS subject_seconds
    FROM public.study_sessions ss
    WHERE ss.created_at >= v_day_start
      AND ss.created_at < v_day_end
      AND ss.duration > 0
    GROUP BY ss.user_id, ss.subject
  ),
  top_subjects AS (
    SELECT DISTINCT ON (st.user_id)
      st.user_id,
      st.subject AS top_subject
    FROM subject_totals st
    ORDER BY st.user_id, st.subject_seconds DESC, st.subject ASC
  ),
  daily_totals AS (
    SELECT
      ss.user_id,
      COALESCE(SUM(ss.duration), 0)::bigint AS today_seconds,
      COUNT(*)::integer AS sessions_count
    FROM public.study_sessions ss
    WHERE ss.created_at >= v_day_start
      AND ss.created_at < v_day_end
      AND ss.duration > 0
    GROUP BY ss.user_id
  ),
  profile_dedup AS (
    SELECT DISTINCT ON (p.user_id)
      p.user_id,
      p.username,
      p.avatar_url,
      p.country_code,
      p.profile_effect,
      p.champion_quote,
      p.studying_subject,
      p.studying_started_at,
      p.plan,
      p.is_comped,
      p.premium_expires_at
    FROM public.profiles p
    WHERE p.user_id IS NOT NULL
      AND COALESCE(p.ghost_mode, false) = false
    ORDER BY p.user_id
  ),
  all_scored AS (
    SELECT
      p.user_id,
      COALESCE(NULLIF(btrim(p.username), ''), 'student_' || left(p.user_id::text, 4)) AS display_username,
      (NULLIF(btrim(p.username), '') IS NOT NULL) AS has_custom_username,
      p.avatar_url,
      p.country_code,
      p.profile_effect,
      p.champion_quote,
      (
        p.plan = 'pro'
        OR COALESCE(p.is_comped, false)
        OR (p.premium_expires_at IS NOT NULL AND p.premium_expires_at > now())
      ) AS is_pro,
      COALESCE(d.today_seconds, 0)::bigint AS today_seconds,
      COALESCE(d.sessions_count, 0)::integer AS sessions_count,
      ts.top_subject,
      (
        v_day_offset = 0
        AND p.studying_subject IS NOT NULL
        AND p.studying_started_at IS NOT NULL
        AND p.studying_started_at >= now() - interval '6 hours'
        AND p.studying_started_at <= now() + interval '5 minutes'
      ) AS is_studying_live,
      CASE
        WHEN v_day_offset = 0
          AND p.studying_subject IS NOT NULL
          AND p.studying_started_at IS NOT NULL
          AND p.studying_started_at >= now() - interval '6 hours'
          AND p.studying_started_at <= now() + interval '5 minutes'
        THEN p.studying_subject
        ELSE NULL
      END AS active_studying_subject,
      CASE
        WHEN v_day_offset = 0
          AND p.studying_subject IS NOT NULL
          AND p.studying_started_at IS NOT NULL
          AND p.studying_started_at >= now() - interval '6 hours'
          AND p.studying_started_at <= now() + interval '5 minutes'
        THEN p.studying_started_at
        ELSE NULL
      END AS active_studying_started_at
    FROM profile_dedup p
    LEFT JOIN daily_totals d ON d.user_id = p.user_id
    LEFT JOIN top_subjects ts ON ts.user_id = p.user_id
  ),
  all_ranked AS (
    SELECT
      s.*,
      ROW_NUMBER() OVER (
        ORDER BY
          s.today_seconds DESC,
          s.is_studying_live DESC,
          lower(s.display_username) ASC,
          s.user_id ASC
      )::integer AS rank,
      LAG(s.today_seconds) OVER (
        ORDER BY
          s.today_seconds DESC,
          s.is_studying_live DESC,
          lower(s.display_username) ASC,
          s.user_id ASC
      )::bigint AS next_rank_seconds
    FROM all_scored s
  ),
  stats AS (
    SELECT
      COUNT(*)::integer AS total_users,
      COUNT(*) FILTER (WHERE ar.today_seconds > 0)::integer AS active_today_count,
      COALESCE(SUM(ar.today_seconds), 0)::bigint AS total_global_seconds
    FROM all_ranked ar
  ),
  my_entry AS (
    SELECT
      jsonb_build_object(
        'rank', ar.rank,
        'user_id', ar.user_id,
        'username', ar.display_username,
        'has_custom_username', ar.has_custom_username,
        'avatar_url', ar.avatar_url,
        'country_code', ar.country_code,
        'profile_effect', ar.profile_effect,
        'champion_quote', ar.champion_quote,
        'is_pro', ar.is_pro,
        'today_seconds', ar.today_seconds,
        'sessions_count', ar.sessions_count,
        'top_subject', ar.top_subject,
        'studying_subject', ar.active_studying_subject,
        'studying_started_at', ar.active_studying_started_at,
        'is_self', true,
        'next_rank_seconds', ar.next_rank_seconds
      ) AS payload
    FROM all_ranked ar
    WHERE ar.user_id = v_uid
    LIMIT 1
  ),
  top_entries AS (
    SELECT
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'rank', ar.rank,
            'user_id', ar.user_id,
            'username', ar.display_username,
            'has_custom_username', ar.has_custom_username,
            'avatar_url', ar.avatar_url,
            'country_code', ar.country_code,
            'profile_effect', ar.profile_effect,
            'champion_quote', ar.champion_quote,
            'is_pro', ar.is_pro,
            'today_seconds', ar.today_seconds,
            'sessions_count', ar.sessions_count,
            'top_subject', ar.top_subject,
            'studying_subject', ar.active_studying_subject,
            'studying_started_at', ar.active_studying_started_at,
            'is_self', (ar.user_id = v_uid)
          )
          ORDER BY ar.rank ASC
        ),
        '[]'::jsonb
      ) AS entries
    FROM (
      SELECT *
      FROM all_ranked
      ORDER BY rank ASC
      LIMIT v_limit
    ) ar
  )
  SELECT jsonb_build_object(
    'day_start_utc', v_day_start,
    'day_offset', v_day_offset,
    'total_users', st.total_users,
    'active_today_count', st.active_today_count,
    'total_global_seconds', st.total_global_seconds,
    'my_rank', me.payload,
    'entries', te.entries
  )
  INTO v_result
  FROM stats st
  CROSS JOIN top_entries te
  LEFT JOIN my_entry me ON true;

  RETURN COALESCE(
    v_result,
    jsonb_build_object(
      'day_start_utc', v_day_start,
      'day_offset', v_day_offset,
      'total_users', 0,
      'active_today_count', 0,
      'total_global_seconds', 0,
      'my_rank', NULL,
      'entries', '[]'::jsonb
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_global_daily_leaderboard(integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_global_daily_leaderboard(integer, integer, integer) TO authenticated;

-- 5. Exclude other users in ghost_mode from friends & study-group activity summary RPC
DROP FUNCTION IF EXISTS public.get_friends_activity_summary(timestamptz);

CREATE OR REPLACE FUNCTION public.get_friends_activity_summary(
  p_since timestamptz DEFAULT (now() - interval '90 days')
)
RETURNS TABLE (
  user_id uuid,
  subject text,
  duration bigint,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_since timestamptz := GREATEST(
    COALESCE(p_since, now() - interval '90 days'),
    now() - interval '120 days'
  );
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH visible_users AS (
    SELECT v_uid AS uid
    UNION
    SELECT CASE
      WHEN f.requester_id = v_uid THEN f.addressee_id
      ELSE f.requester_id
    END AS uid
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
    UNION
    SELECT gm2.user_id AS uid
    FROM public.study_group_members gm1
    JOIN public.study_group_members gm2
      ON gm2.group_id = gm1.group_id
    WHERE gm1.user_id = v_uid
  )
  SELECT
    ss.user_id,
    ss.subject,
    SUM(ss.duration)::bigint AS duration,
    MAX(ss.created_at) AS created_at
  FROM public.study_sessions ss
  INNER JOIN visible_users vu ON vu.uid = ss.user_id
  WHERE ss.created_at >= v_since
    AND ss.duration > 0
    AND (
      ss.user_id = v_uid
      OR NOT EXISTS (
        SELECT 1
        FROM public.profiles gp
        WHERE gp.user_id = ss.user_id
          AND COALESCE(gp.ghost_mode, false) = true
      )
    )
  GROUP BY ss.user_id, ss.subject, date_trunc('hour', ss.created_at)
  ORDER BY MAX(ss.created_at) DESC
  LIMIT 2500;
END;
$$;

REVOKE ALL ON FUNCTION public.get_friends_activity_summary(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_friends_activity_summary(timestamptz) TO authenticated;

-- 6. Hide ghost_mode users from public profile card RPC (preserves country_code, now_playing, share_listening)
CREATE OR REPLACE FUNCTION public.get_public_study_profile(target_username text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := regexp_replace(coalesce(trim(target_username), ''), '^@+', '');
  v_user_id uuid;
  v_username text;
  v_avatar_url text;
  v_profile_quote text;
  v_profile_effect text;
  v_country_code text;
  v_daily_goal integer := 120;
  v_studying_subject text;
  v_studying_started_at timestamptz;
  v_is_studying boolean := false;
  v_now_playing jsonb;
  v_share_listening boolean := true;
  v_visible_now_playing jsonb := NULL;
  v_total_seconds bigint := 0;
  v_today_seconds bigint := 0;
  v_week_seconds bigint := 0;
  v_days_studied integer := 0;
  v_streak integer := 0;
  v_check_day date := current_date;
  v_exams jsonb := '[]'::jsonb;
BEGIN
  IF length(v_clean) < 2 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    p.user_id, p.username, p.avatar_url, p.profile_quote, p.profile_effect,
    p.country_code, coalesce(p.daily_goal_minutes, 120),
    p.studying_subject, p.studying_started_at,
    p.now_playing, coalesce(p.share_listening, true)
  INTO
    v_user_id, v_username, v_avatar_url, v_profile_quote, v_profile_effect,
    v_country_code, v_daily_goal, v_studying_subject, v_studying_started_at,
    v_now_playing, v_share_listening
  FROM public.profiles p
  WHERE lower(p.username) = lower(v_clean)
    AND coalesce(p.is_public_profile, false) = true
    AND coalesce(p.ghost_mode, false) = false
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF v_studying_subject IS NOT NULL
     AND v_studying_started_at IS NOT NULL
     AND v_studying_started_at > (now() - interval '6 hours') THEN
    v_is_studying := true;
  END IF;

  IF v_share_listening
     AND v_now_playing IS NOT NULL
     AND (v_now_playing->>'updated_at') ~ '^\d{4}-\d{2}-\d{2}T'
     AND (v_now_playing->>'updated_at')::timestamptz > (now() - interval '5 minutes') THEN
    v_visible_now_playing := v_now_playing;
  END IF;

  SELECT
    coalesce(sum(s.duration), 0),
    coalesce(sum(CASE WHEN (s.created_at AT TIME ZONE 'UTC')::date = current_date THEN s.duration ELSE 0 END), 0),
    coalesce(sum(CASE WHEN s.created_at >= date_trunc('week', now()) THEN s.duration ELSE 0 END), 0),
    count(DISTINCT (s.created_at AT TIME ZONE 'UTC')::date)::integer
  INTO v_total_seconds, v_today_seconds, v_week_seconds, v_days_studied
  FROM public.study_sessions s
  WHERE s.user_id = v_user_id AND s.duration > 0;

  IF NOT EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.user_id = v_user_id AND s.duration > 0
      AND (s.created_at AT TIME ZONE 'UTC')::date = v_check_day
  ) THEN
    v_check_day := v_check_day - 1;
  END IF;

  WHILE EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.user_id = v_user_id AND s.duration > 0
      AND (s.created_at AT TIME ZONE 'UTC')::date = v_check_day
  ) AND v_streak < 3650 LOOP
    v_streak := v_streak + 1;
    v_check_day := v_check_day - 1;
  END LOOP;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object('title', e.title, 'subject', e.subject, 'exam_date', e.exam_date)
      ORDER BY e.exam_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_exams
  FROM public.exams e
  WHERE e.user_id = v_user_id
    AND e.exam_date >= current_date::text;

  RETURN jsonb_build_object(
    'found', true,
    'username', v_username,
    'avatar_url', v_avatar_url,
    'profile_quote', v_profile_quote,
    'profile_effect', v_profile_effect,
    'country_code', v_country_code,
    'daily_goal_minutes', v_daily_goal,
    'is_studying_now', v_is_studying,
    'studying_subject', CASE WHEN v_is_studying THEN v_studying_subject ELSE NULL END,
    'now_playing', v_visible_now_playing,
    'total_study_seconds', v_total_seconds,
    'today_study_seconds', v_today_seconds,
    'week_study_seconds', v_week_seconds,
    'days_studied', v_days_studied,
    'current_streak', v_streak,
    'upcoming_exams', coalesce(v_exams, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_study_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_study_profile(text) TO anon, authenticated;

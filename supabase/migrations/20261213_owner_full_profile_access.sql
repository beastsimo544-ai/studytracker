-- Owner full access to all user profiles, study data & countries + country_code in Global Daily Rank
-- Idempotent. Run once in Supabase Dashboard -> SQL Editor.

CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.is_admin FROM public.profiles p WHERE p.user_id = auth.uid() LIMIT 1),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

-- 1. Allow owner (is_admin = true) to read any user's study sessions
DROP POLICY IF EXISTS "Users can view friends study sessions" ON public.study_sessions;
CREATE POLICY "Users can view friends study sessions" ON public.study_sessions
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_current_user_admin()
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

-- 2. Allow friends, groupmates, and owner (is_admin = true) to read subject colors on profiles
DROP POLICY IF EXISTS "Users can view own subjects" ON public.subjects;
CREATE POLICY "Users can view own subjects" ON public.subjects
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_current_user_admin()
    OR EXISTS (
      SELECT 1
      FROM public.friendships f
      WHERE f.status = 'accepted'
        AND (
          (f.requester_id = (SELECT auth.uid()) AND f.addressee_id = public.subjects.user_id)
          OR (f.addressee_id = (SELECT auth.uid()) AND f.requester_id = public.subjects.user_id)
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.study_group_members m1
      JOIN public.study_group_members m2 ON m1.group_id = m2.group_id
      WHERE m1.user_id = (SELECT auth.uid())
        AND m2.user_id = public.subjects.user_id
    )
  );

-- 3. Allow owner (is_admin = true) to read any user's exams & screen-time summary
CREATE OR REPLACE FUNCTION public.get_friend_profile_extras(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_viewer uuid := auth.uid();
  v_allowed boolean := false;
  v_exams jsonb := '[]'::jsonb;
  v_screen_time jsonb := jsonb_build_object(
    'has_data', false,
    'total_seconds', 0,
    'distracting_seconds', 0,
    'study_seconds', 0
  );
  v_has_target_hours boolean := false;
BEGIN
  IF v_viewer IS NULL OR target_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'exams', '[]'::jsonb,
      'screen_time_today', v_screen_time
    );
  END IF;

  IF v_viewer = target_user_id THEN
    v_allowed := true;
  ELSIF public.is_current_user_admin() THEN
    v_allowed := true;
  ELSIF EXISTS (
    SELECT 1
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (
        (f.requester_id = v_viewer AND f.addressee_id = target_user_id)
        OR (f.addressee_id = v_viewer AND f.requester_id = target_user_id)
      )
  ) THEN
    v_allowed := true;
  ELSIF EXISTS (
    SELECT 1
    FROM public.study_group_members m1
    JOIN public.study_group_members m2 ON m1.group_id = m2.group_id
    WHERE m1.user_id = v_viewer
      AND m2.user_id = target_user_id
  ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'exams', '[]'::jsonb,
      'screen_time_today', v_screen_time
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'exams'
  ) THEN
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'exams'
        AND column_name = 'target_hours'
    ) INTO v_has_target_hours;

    IF v_has_target_hours THEN
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'subject', e.subject,
            'exam_date', e.exam_date,
            'target_hours', e.target_hours
          )
          ORDER BY e.exam_date ASC
        ),
        '[]'::jsonb
      )
      INTO v_exams
      FROM public.exams e
      WHERE e.user_id = target_user_id;
    ELSE
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'subject', e.subject,
            'exam_date', e.exam_date,
            'target_hours', null
          )
          ORDER BY e.exam_date ASC
        ),
        '[]'::jsonb
      )
      INTO v_exams
      FROM public.exams e
      WHERE e.user_id = target_user_id;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'screen_time_logs'
  ) THEN
    SELECT jsonb_build_object(
      'has_data', count(*) > 0,
      'total_seconds', coalesce(sum(s.total_seconds), 0)::integer,
      'distracting_seconds', coalesce(sum(s.distracting_seconds), 0)::integer,
      'study_seconds', coalesce(sum(s.study_seconds), 0)::integer
    )
    INTO v_screen_time
    FROM public.screen_time_logs s
    WHERE s.user_id = target_user_id
      AND (
        s.log_date = CURRENT_DATE
        OR (s.log_date >= CURRENT_DATE - 1 AND s.updated_at >= now() - interval '24 hours')
      );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'exams', v_exams,
    'screen_time_today', v_screen_time
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_friend_profile_extras(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friend_profile_extras(uuid) TO authenticated;

-- 4. Include country_code in Global Daily Rank leaderboard entries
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

-- 5. Searchable Owner directory for all users & their countries
CREATE OR REPLACE FUNCTION public.admin_list_all_users(
  p_search text DEFAULT '',
  p_limit integer DEFAULT 150
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := lower(btrim(COALESCE(p_search, '')));
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 150), 500));
  v_users jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RETURN jsonb_build_object('error', 'Admin access required.');
  END IF;

  WITH totals AS (
    SELECT
      ss.user_id,
      COALESCE(SUM(ss.duration), 0)::bigint AS total_study_seconds
    FROM public.study_sessions ss
    WHERE ss.duration > 0
    GROUP BY ss.user_id
  ),
  matched AS (
    SELECT
      p.user_id,
      COALESCE(NULLIF(btrim(p.username), ''), 'student_' || left(p.user_id::text, 4)) AS username,
      p.avatar_url,
      p.country_code,
      p.plan,
      p.is_comped,
      p.premium_expires_at,
      p.studying_subject,
      p.studying_started_at,
      COALESCE(t.total_study_seconds, 0)::bigint AS total_study_seconds
    FROM public.profiles p
    LEFT JOIN totals t ON t.user_id = p.user_id
    WHERE p.user_id IS NOT NULL
      AND (
        v_clean = ''
        OR lower(COALESCE(p.username, '')) LIKE '%' || v_clean || '%'
        OR lower(COALESCE(p.country_code, '')) LIKE '%' || v_clean || '%'
      )
    ORDER BY
      COALESCE(t.total_study_seconds, 0) DESC,
      lower(COALESCE(p.username, '')) ASC
    LIMIT v_limit
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'user_id', m.user_id,
        'username', m.username,
        'avatar_url', m.avatar_url,
        'country_code', m.country_code,
        'plan', m.plan,
        'is_comped', m.is_comped,
        'premium_expires_at', m.premium_expires_at,
        'studying_subject', m.studying_subject,
        'studying_started_at', m.studying_started_at,
        'total_study_seconds', m.total_study_seconds
      )
      ORDER BY m.total_study_seconds DESC, lower(m.username) ASC
    ),
    '[]'::jsonb
  )
  INTO v_users
  FROM matched m;

  RETURN jsonb_build_object('ok', true, 'users', v_users);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_all_users(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_all_users(text, integer) TO authenticated;

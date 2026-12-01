-- StudyTracker Global Daily Rank Leaderboard Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: can be re-run without duplicating indexes or functions.

CREATE INDEX IF NOT EXISTS study_sessions_created_at_user_idx
  ON public.study_sessions (created_at DESC, user_id);

CREATE OR REPLACE FUNCTION public.get_global_daily_leaderboard(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 100), 200));
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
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
      AND ss.duration > 0
    GROUP BY ss.user_id
  ),
  profile_dedup AS (
    SELECT DISTINCT ON (p.user_id)
      p.user_id,
      p.username,
      p.avatar_url,
      p.profile_effect,
      p.studying_subject,
      p.studying_started_at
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
      p.profile_effect,
      COALESCE(d.today_seconds, 0)::bigint AS today_seconds,
      COALESCE(d.sessions_count, 0)::integer AS sessions_count,
      ts.top_subject,
      (
        p.studying_subject IS NOT NULL
        AND p.studying_started_at IS NOT NULL
        AND p.studying_started_at >= now() - interval '6 hours'
        AND p.studying_started_at <= now() + interval '5 minutes'
      ) AS is_studying_live,
      CASE
        WHEN p.studying_subject IS NOT NULL
          AND p.studying_started_at IS NOT NULL
          AND p.studying_started_at >= now() - interval '6 hours'
          AND p.studying_started_at <= now() + interval '5 minutes'
        THEN p.studying_subject
        ELSE NULL
      END AS active_studying_subject,
      CASE
        WHEN p.studying_subject IS NOT NULL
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
        'profile_effect', ar.profile_effect,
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
            'profile_effect', ar.profile_effect,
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
      'total_users', 0,
      'active_today_count', 0,
      'total_global_seconds', 0,
      'my_rank', NULL,
      'entries', '[]'::jsonb
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_global_daily_leaderboard(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_global_daily_leaderboard(integer) TO authenticated;

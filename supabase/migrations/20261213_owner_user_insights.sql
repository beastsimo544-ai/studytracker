-- Owner-Only User Insights (Friends, Sent/Received Invitations, Referrals & Study Metrics) + Platform KPIs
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

-- 1. Detailed per-user inspector (Owner Only: is_admin = true)
CREATE OR REPLACE FUNCTION public.admin_get_user_insights(p_target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_account jsonb;
  v_metrics jsonb;
  v_friends jsonb := '[]'::jsonb;
  v_sent_requests jsonb := '[]'::jsonb;
  v_received_requests jsonb := '[]'::jsonb;
  v_invited_by jsonb := NULL;
  v_referrals_sent jsonb := '[]'::jsonb;
  v_subjects_count integer := 0;
  v_exams_count integer := 0;
  v_groups_count integer := 0;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Admin access required.');
  END IF;

  IF p_target_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Target user required.');
  END IF;

  SELECT jsonb_build_object(
    'user_id', p_target_user_id,
    'email', u.email,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'username', p.username,
    'country_code', p.country_code,
    'plan', p.plan,
    'subscription_status', p.subscription_status,
    'is_comped', COALESCE(p.is_comped, false),
    'is_admin', COALESCE(p.is_admin, false),
    'free_trial_claimed', COALESCE(p.free_trial_claimed, false),
    'free_trial_started_at', p.free_trial_started_at,
    'premium_expires_at', p.premium_expires_at,
    'daily_goal_minutes', COALESCE(p.daily_goal_minutes, 120),
    'referral_code', p.referral_code
  )
  INTO v_account
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.user_id
  WHERE p.user_id = p_target_user_id
  LIMIT 1;

  IF v_account IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'User profile not found.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'subjects'
  ) THEN
    SELECT COUNT(*)::integer INTO v_subjects_count
    FROM public.subjects s
    WHERE s.user_id = p_target_user_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'exams'
  ) THEN
    SELECT COUNT(*)::integer INTO v_exams_count
    FROM public.exams e
    WHERE e.user_id = p_target_user_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'study_group_members'
  ) THEN
    SELECT COUNT(*)::integer INTO v_groups_count
    FROM public.study_group_members gm
    WHERE gm.user_id = p_target_user_id;
  END IF;

  SELECT jsonb_build_object(
    'total_study_seconds', COALESCE(SUM(ss.duration), 0)::bigint,
    'today_study_seconds', COALESCE(SUM(CASE WHEN ss.created_at >= now() - interval '24 hours' THEN ss.duration ELSE 0 END), 0)::bigint,
    'last_7d_seconds', COALESCE(SUM(CASE WHEN ss.created_at >= now() - interval '7 days' THEN ss.duration ELSE 0 END), 0)::bigint,
    'last_30d_seconds', COALESCE(SUM(CASE WHEN ss.created_at >= now() - interval '30 days' THEN ss.duration ELSE 0 END), 0)::bigint,
    'sessions_count', COUNT(*)::integer,
    'active_days_count', COUNT(DISTINCT (ss.created_at AT TIME ZONE 'UTC')::date)::integer,
    'avg_session_seconds', COALESCE(ROUND(AVG(ss.duration)), 0)::bigint,
    'longest_session_seconds', COALESCE(MAX(ss.duration), 0)::bigint,
    'last_session_at', MAX(ss.created_at),
    'subjects_count', v_subjects_count,
    'exams_count', v_exams_count,
    'groups_count', v_groups_count
  )
  INTO v_metrics
  FROM public.study_sessions ss
  WHERE ss.user_id = p_target_user_id
    AND ss.duration > 0;

  -- Accepted friends
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'friendship_id', f.id,
        'user_id', other_p.user_id,
        'username', COALESCE(NULLIF(btrim(other_p.username), ''), 'student_' || left(other_p.user_id::text, 4)),
        'avatar_url', other_p.avatar_url,
        'country_code', other_p.country_code,
        'created_at', f.created_at
      )
      ORDER BY f.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_friends
  FROM public.friendships f
  JOIN public.profiles other_p
    ON other_p.user_id = CASE WHEN f.requester_id = p_target_user_id THEN f.addressee_id ELSE f.requester_id END
  WHERE f.status = 'accepted'
    AND (f.requester_id = p_target_user_id OR f.addressee_id = p_target_user_id);

  -- Outgoing pending friend invitations sent by this user
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'friendship_id', f.id,
        'user_id', other_p.user_id,
        'username', COALESCE(NULLIF(btrim(other_p.username), ''), 'student_' || left(other_p.user_id::text, 4)),
        'avatar_url', other_p.avatar_url,
        'country_code', other_p.country_code,
        'created_at', f.created_at
      )
      ORDER BY f.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_sent_requests
  FROM public.friendships f
  JOIN public.profiles other_p ON other_p.user_id = f.addressee_id
  WHERE f.status = 'pending'
    AND f.requester_id = p_target_user_id;

  -- Incoming pending friend invitations received by this user
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'friendship_id', f.id,
        'user_id', other_p.user_id,
        'username', COALESCE(NULLIF(btrim(other_p.username), ''), 'student_' || left(other_p.user_id::text, 4)),
        'avatar_url', other_p.avatar_url,
        'country_code', other_p.country_code,
        'created_at', f.created_at
      )
      ORDER BY f.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_received_requests
  FROM public.friendships f
  JOIN public.profiles other_p ON other_p.user_id = f.requester_id
  WHERE f.status = 'pending'
    AND f.addressee_id = p_target_user_id;

  -- Referral links (who invited them & who they invited)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'referrals'
  ) THEN
    SELECT jsonb_build_object(
      'referral_id', r.id,
      'user_id', rp.user_id,
      'username', COALESCE(NULLIF(btrim(rp.username), ''), 'student_' || left(rp.user_id::text, 4)),
      'avatar_url', rp.avatar_url,
      'country_code', rp.country_code,
      'status', r.status,
      'active_days_count', r.active_days_count,
      'total_study_minutes', r.total_study_minutes,
      'created_at', r.created_at,
      'completed_at', r.completed_at
    )
    INTO v_invited_by
    FROM public.referrals r
    JOIN public.profiles rp ON rp.user_id = r.referrer_id
    WHERE r.referee_id = p_target_user_id
    LIMIT 1;

    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'referral_id', r.id,
          'user_id', rp.user_id,
          'username', COALESCE(NULLIF(btrim(rp.username), ''), 'student_' || left(rp.user_id::text, 4)),
          'avatar_url', rp.avatar_url,
          'country_code', rp.country_code,
          'status', r.status,
          'active_days_count', r.active_days_count,
          'total_study_minutes', r.total_study_minutes,
          'created_at', r.created_at,
          'completed_at', r.completed_at
        )
        ORDER BY r.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_referrals_sent
    FROM public.referrals r
    JOIN public.profiles rp ON rp.user_id = r.referee_id
    WHERE r.referrer_id = p_target_user_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'account', v_account,
    'metrics', v_metrics,
    'friends', v_friends,
    'sent_friend_requests', v_sent_requests,
    'received_friend_requests', v_received_requests,
    'invited_by', v_invited_by,
    'referrals_sent', v_referrals_sent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_user_insights(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_insights(uuid) TO authenticated;

-- 2. Platform-wide Owner KPI summary
CREATE OR REPLACE FUNCTION public.admin_get_platform_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_total_users integer := 0;
  v_new_users_7d integer := 0;
  v_pro_users integer := 0;
  v_free_trial_users integer := 0;
  v_active_users_24h integer := 0;
  v_active_users_7d integer := 0;
  v_total_study_seconds bigint := 0;
  v_total_sessions integer := 0;
  v_accepted_friendships integer := 0;
  v_pending_friend_requests integer := 0;
  v_total_referrals integer := 0;
  v_completed_referrals integer := 0;
  v_pending_referrals integer := 0;
  v_top_countries jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Admin access required.');
  END IF;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (
      WHERE p.plan = 'pro'
         OR COALESCE(p.is_comped, false)
         OR (p.premium_expires_at IS NOT NULL AND p.premium_expires_at > now())
    )::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.free_trial_claimed, false))::integer
  INTO v_total_users, v_pro_users, v_free_trial_users
  FROM public.profiles p
  WHERE p.user_id IS NOT NULL;

  SELECT COUNT(*)::integer
  INTO v_new_users_7d
  FROM auth.users u
  WHERE u.created_at >= now() - interval '7 days';

  SELECT
    COUNT(DISTINCT ss.user_id) FILTER (WHERE ss.created_at >= now() - interval '24 hours')::integer,
    COUNT(DISTINCT ss.user_id) FILTER (WHERE ss.created_at >= now() - interval '7 days')::integer,
    COALESCE(SUM(ss.duration), 0)::bigint,
    COUNT(*)::integer
  INTO v_active_users_24h, v_active_users_7d, v_total_study_seconds, v_total_sessions
  FROM public.study_sessions ss
  WHERE ss.duration > 0;

  SELECT
    COUNT(*) FILTER (WHERE f.status = 'accepted')::integer,
    COUNT(*) FILTER (WHERE f.status = 'pending')::integer
  INTO v_accepted_friendships, v_pending_friend_requests
  FROM public.friendships f;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'referrals'
  ) THEN
    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (WHERE r.status = 'completed')::integer,
      COUNT(*) FILTER (WHERE r.status = 'pending')::integer
    INTO v_total_referrals, v_completed_referrals, v_pending_referrals
    FROM public.referrals r;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('country_code', c.country_code, 'users_count', c.cnt)
      ORDER BY c.cnt DESC, c.country_code ASC
    ),
    '[]'::jsonb
  )
  INTO v_top_countries
  FROM (
    SELECT p.country_code, COUNT(*)::integer AS cnt
    FROM public.profiles p
    WHERE p.country_code IS NOT NULL
    GROUP BY p.country_code
    ORDER BY cnt DESC, p.country_code ASC
    LIMIT 8
  ) c;

  RETURN jsonb_build_object(
    'ok', true,
    'metrics', jsonb_build_object(
      'total_users', v_total_users,
      'new_users_7d', v_new_users_7d,
      'pro_users', v_pro_users,
      'free_trial_users', v_free_trial_users,
      'active_users_24h', v_active_users_24h,
      'active_users_7d', v_active_users_7d,
      'total_study_seconds', v_total_study_seconds,
      'total_sessions', v_total_sessions,
      'accepted_friendships', v_accepted_friendships,
      'pending_friend_requests', v_pending_friend_requests,
      'total_referrals', v_total_referrals,
      'completed_referrals', v_completed_referrals,
      'pending_referrals', v_pending_referrals,
      'top_countries', v_top_countries
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_platform_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_platform_metrics() TO authenticated;

-- 3. Enrich admin_list_all_users with social/pending counts & activity metrics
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
      COALESCE(SUM(ss.duration), 0)::bigint AS total_study_seconds,
      COUNT(*)::integer AS sessions_count,
      MAX(ss.created_at) AS last_session_at
    FROM public.study_sessions ss
    WHERE ss.duration > 0
    GROUP BY ss.user_id
  ),
  friend_stats AS (
    SELECT
      uid,
      COUNT(*) FILTER (WHERE status = 'accepted')::integer AS friends_count,
      COUNT(*) FILTER (WHERE status = 'pending' AND dir = 'sent')::integer AS sent_requests_count,
      COUNT(*) FILTER (WHERE status = 'pending' AND dir = 'received')::integer AS received_requests_count
    FROM (
      SELECT f.requester_id AS uid, f.status, 'sent'::text AS dir FROM public.friendships f
      UNION ALL
      SELECT f.addressee_id AS uid, f.status, 'received'::text AS dir FROM public.friendships f
    ) edges
    GROUP BY uid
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
      COALESCE(t.total_study_seconds, 0)::bigint AS total_study_seconds,
      COALESCE(t.sessions_count, 0)::integer AS sessions_count,
      t.last_session_at,
      COALESCE(fs.friends_count, 0)::integer AS friends_count,
      COALESCE(fs.sent_requests_count, 0)::integer AS sent_requests_count,
      COALESCE(fs.received_requests_count, 0)::integer AS received_requests_count
    FROM public.profiles p
    LEFT JOIN totals t ON t.user_id = p.user_id
    LEFT JOIN friend_stats fs ON fs.uid = p.user_id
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
        'total_study_seconds', m.total_study_seconds,
        'sessions_count', m.sessions_count,
        'last_session_at', m.last_session_at,
        'friends_count', m.friends_count,
        'sent_requests_count', m.sent_requests_count,
        'received_requests_count', m.received_requests_count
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

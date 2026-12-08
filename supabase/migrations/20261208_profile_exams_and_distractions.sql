-- Expose summary-only exams and today's distraction totals to accepted friends & groupmates
-- Safe & idempotent: can be re-run in Supabase Dashboard -> SQL Editor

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

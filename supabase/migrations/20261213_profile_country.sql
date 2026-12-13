-- Migration: Profile country (auto-detected from edge IP headers; IP is never stored)
-- Idempotent. Run in Supabase SQL Editor.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS country_code text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_country_code_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_country_code_check
      CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$');
  END IF;
END $$;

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
    p.studying_subject, p.studying_started_at
  INTO
    v_user_id, v_username, v_avatar_url, v_profile_quote, v_profile_effect,
    v_country_code, v_daily_goal, v_studying_subject, v_studying_started_at
  FROM public.profiles p
  WHERE lower(p.username) = lower(v_clean)
    AND coalesce(p.is_public_profile, false) = true
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF v_studying_subject IS NOT NULL
     AND v_studying_started_at IS NOT NULL
     AND v_studying_started_at > (now() - interval '6 hours') THEN
    v_is_studying := true;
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

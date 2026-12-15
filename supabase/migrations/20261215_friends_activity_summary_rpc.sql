-- Pre-aggregated friend & study-group activity RPC to cut bandwidth on /friends
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.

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
  GROUP BY ss.user_id, ss.subject, date_trunc('hour', ss.created_at)
  ORDER BY MAX(ss.created_at) DESC
  LIMIT 2500;
END;
$$;

REVOKE ALL ON FUNCTION public.get_friends_activity_summary(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_friends_activity_summary(timestamptz) TO authenticated;

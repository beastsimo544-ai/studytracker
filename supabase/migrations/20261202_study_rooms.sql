-- StudyTracker Shared Live Study Rooms (Synced Pomodoro Rooms) Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: can be re-run cleanly without duplicating objects.

CREATE TABLE IF NOT EXISTS public.study_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_public boolean NOT NULL DEFAULT true,
  phase text NOT NULL DEFAULT 'idle' CHECK (phase IN ('idle', 'focus', 'break')),
  focus_minutes integer NOT NULL DEFAULT 25 CHECK (focus_minutes BETWEEN 1 AND 180),
  break_minutes integer NOT NULL DEFAULT 5 CHECK (break_minutes BETWEEN 1 AND 60),
  phase_started_at timestamptz,
  phase_ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_room_members (
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS study_rooms_public_created_idx
  ON public.study_rooms (is_public, created_at DESC);

CREATE INDEX IF NOT EXISTS study_room_members_room_seen_idx
  ON public.study_room_members (room_id, last_seen_at DESC);

ALTER TABLE public.study_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can view public or joined study rooms" ON public.study_rooms;
CREATE POLICY "Authenticated can view public or joined study rooms"
  ON public.study_rooms
  FOR SELECT
  TO authenticated
  USING (
    is_public = true
    OR host_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.study_room_members m
      WHERE m.room_id = id AND m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated can view members of visible study rooms" ON public.study_room_members;
CREATE POLICY "Authenticated can view members of visible study rooms"
  ON public.study_room_members
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.study_rooms r
      WHERE r.id = room_id
        AND (
          r.is_public = true
          OR r.host_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.study_room_members m2
            WHERE m2.room_id = r.id AND m2.user_id = auth.uid()
          )
        )
    )
  );

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.study_rooms;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.study_room_members;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END
$$;

CREATE OR REPLACE FUNCTION public.build_study_room_state(p_room_id uuid, p_viewer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_room public.study_rooms;
  v_members jsonb;
BEGIN
  SELECT *
  INTO v_room
  FROM public.study_rooms
  WHERE id = p_room_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'user_id', m.user_id,
        'username', COALESCE(NULLIF(btrim(p.username), ''), 'student_' || left(m.user_id::text, 4)),
        'avatar_url', p.avatar_url,
        'profile_effect', p.profile_effect,
        'is_pro', (
          COALESCE(p.plan, 'free') = 'pro'
          OR COALESCE(p.is_comped, false)
          OR (p.premium_expires_at IS NOT NULL AND p.premium_expires_at > now())
        ),
        'subject', m.subject,
        'joined_at', m.joined_at,
        'last_seen_at', m.last_seen_at,
        'is_host', (m.user_id = v_room.host_id),
        'is_self', (m.user_id = p_viewer_id)
      )
      ORDER BY (m.user_id = v_room.host_id) DESC, m.joined_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_members
  FROM public.study_room_members m
  LEFT JOIN LATERAL (
    SELECT pr.*
    FROM public.profiles pr
    WHERE pr.user_id = m.user_id
    ORDER BY pr.user_id
    LIMIT 1
  ) p ON true
  WHERE m.room_id = p_room_id;

  RETURN jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'name', v_room.name,
    'host_id', v_room.host_id,
    'is_host', (v_room.host_id = p_viewer_id),
    'is_public', v_room.is_public,
    'phase', v_room.phase,
    'focus_minutes', v_room.focus_minutes,
    'break_minutes', v_room.break_minutes,
    'phase_started_at', v_room.phase_started_at,
    'phase_ends_at', v_room.phase_ends_at,
    'server_now', now(),
    'members', v_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.build_study_room_state(uuid, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.create_study_room(
  p_name text,
  p_is_public boolean DEFAULT true,
  p_focus_minutes integer DEFAULT 25,
  p_break_minutes integer DEFAULT 5,
  p_subject text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := NULLIF(left(btrim(COALESCE(p_name, '')), 60), '');
  v_subject text := NULLIF(left(btrim(COALESCE(p_subject, '')), 60), '');
  v_focus integer := GREATEST(1, LEAST(COALESCE(p_focus_minutes, 25), 180));
  v_break integer := GREATEST(1, LEAST(COALESCE(p_break_minutes, 5), 60));
  v_code text;
  v_room_id uuid;
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_i integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  IF v_name IS NULL THEN
    v_name := 'Focus Room';
  END IF;

  LOOP
    v_code := '';
    FOR v_i IN 1..6 LOOP
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.study_rooms sr WHERE sr.code = v_code);
  END LOOP;

  INSERT INTO public.study_rooms (
    code,
    name,
    host_id,
    is_public,
    phase,
    focus_minutes,
    break_minutes
  )
  VALUES (
    v_code,
    v_name,
    v_uid,
    COALESCE(p_is_public, true),
    'idle',
    v_focus,
    v_break
  )
  RETURNING id INTO v_room_id;

  INSERT INTO public.study_room_members (room_id, user_id, subject, joined_at, last_seen_at)
  VALUES (v_room_id, v_uid, v_subject, now(), now())
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET subject = COALESCE(EXCLUDED.subject, public.study_room_members.subject),
        last_seen_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'room', public.build_study_room_state(v_room_id, v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_study_room(text, boolean, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_study_room(text, boolean, integer, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_study_room(
  p_code text,
  p_subject text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(COALESCE(p_code, '')), '\s+', '', 'g'));
  v_subject text := NULLIF(left(btrim(COALESCE(p_subject, '')), 60), '');
  v_room_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a room invite code.');
  END IF;

  SELECT id INTO v_room_id
  FROM public.study_rooms
  WHERE code = v_code
  LIMIT 1;

  IF v_room_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Study room not found. Check the code and try again.');
  END IF;

  DELETE FROM public.study_room_members
  WHERE room_id = v_room_id AND last_seen_at < now() - interval '5 minutes';

  INSERT INTO public.study_room_members (room_id, user_id, subject, joined_at, last_seen_at)
  VALUES (v_room_id, v_uid, v_subject, now(), now())
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET subject = COALESCE(EXCLUDED.subject, public.study_room_members.subject),
        last_seen_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'room', public.build_study_room_state(v_room_id, v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_study_room(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_study_room(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.heartbeat_study_room(
  p_room_id uuid,
  p_subject text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_subject text := NULLIF(left(btrim(COALESCE(p_subject, '')), 60), '');
  v_room public.study_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  SELECT * INTO v_room
  FROM public.study_rooms
  WHERE id = p_room_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Room closed.');
  END IF;

  DELETE FROM public.study_room_members
  WHERE room_id = p_room_id AND last_seen_at < now() - interval '5 minutes';

  INSERT INTO public.study_room_members (room_id, user_id, subject, joined_at, last_seen_at)
  VALUES (p_room_id, v_uid, v_subject, now(), now())
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET subject = CASE WHEN p_subject IS NOT NULL THEN v_subject ELSE public.study_room_members.subject END,
        last_seen_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'room', public.build_study_room_state(p_room_id, v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.heartbeat_study_room(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.heartbeat_study_room(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_study_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host_id uuid;
  v_next_host uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  SELECT host_id INTO v_host_id
  FROM public.study_rooms
  WHERE id = p_room_id
  LIMIT 1;

  DELETE FROM public.study_room_members
  WHERE room_id = p_room_id AND user_id = v_uid;

  SELECT user_id INTO v_next_host
  FROM public.study_room_members
  WHERE room_id = p_room_id
    AND last_seen_at >= now() - interval '5 minutes'
  ORDER BY joined_at ASC
  LIMIT 1;

  IF v_next_host IS NULL THEN
    DELETE FROM public.study_rooms WHERE id = p_room_id;
  ELSIF v_host_id = v_uid THEN
    UPDATE public.study_rooms
    SET host_id = v_next_host
    WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.leave_study_room(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_study_room(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.control_study_room_timer(
  p_room_id uuid,
  p_action text,
  p_focus_minutes integer DEFAULT NULL,
  p_break_minutes integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.study_rooms;
  v_focus integer;
  v_break integer;
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  SELECT * INTO v_room
  FROM public.study_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Study room not found.');
  END IF;

  IF v_room.host_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only the room host can control the synced timer.');
  END IF;

  v_focus := GREATEST(1, LEAST(COALESCE(p_focus_minutes, v_room.focus_minutes), 180));
  v_break := GREATEST(1, LEAST(COALESCE(p_break_minutes, v_room.break_minutes), 60));

  IF p_action = 'start_focus' THEN
    UPDATE public.study_rooms
    SET
      phase = 'focus',
      focus_minutes = v_focus,
      break_minutes = v_break,
      phase_started_at = v_now,
      phase_ends_at = v_now + make_interval(mins => v_focus)
    WHERE id = p_room_id;
  ELSIF p_action = 'start_break' THEN
    UPDATE public.study_rooms
    SET
      phase = 'break',
      focus_minutes = v_focus,
      break_minutes = v_break,
      phase_started_at = v_now,
      phase_ends_at = v_now + make_interval(mins => v_break)
    WHERE id = p_room_id;
  ELSE
    UPDATE public.study_rooms
    SET
      phase = 'idle',
      focus_minutes = v_focus,
      break_minutes = v_break,
      phase_started_at = NULL,
      phase_ends_at = NULL
    WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'room', public.build_study_room_state(p_room_id, v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.control_study_room_timer(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.control_study_room_timer(uuid, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_public_study_rooms()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rooms jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  -- Prune stale members and abandoned rooms
  DELETE FROM public.study_room_members
  WHERE last_seen_at < now() - interval '5 minutes';

  DELETE FROM public.study_rooms r
  WHERE r.created_at < now() - interval '15 minutes'
    AND NOT EXISTS (
      SELECT 1 FROM public.study_room_members m WHERE m.room_id = r.id
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'code', r.code,
        'name', r.name,
        'phase', r.phase,
        'focus_minutes', r.focus_minutes,
        'break_minutes', r.break_minutes,
        'phase_ends_at', r.phase_ends_at,
        'host_username', COALESCE(NULLIF(btrim(hp.username), ''), 'student_' || left(r.host_id::text, 4)),
        'member_count', COALESCE(mc.cnt, 0)
      )
      ORDER BY COALESCE(mc.cnt, 0) DESC, r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rooms
  FROM public.study_rooms r
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::integer AS cnt
    FROM public.study_room_members m
    WHERE m.room_id = r.id
  ) mc ON true
  LEFT JOIN LATERAL (
    SELECT pr.username
    FROM public.profiles pr
    WHERE pr.user_id = r.host_id
    ORDER BY pr.user_id
    LIMIT 1
  ) hp ON true
  WHERE r.is_public = true;

  RETURN jsonb_build_object('ok', true, 'rooms', v_rooms);
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_study_rooms() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_study_rooms() TO authenticated;

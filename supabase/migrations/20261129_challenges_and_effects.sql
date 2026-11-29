-- StudyTracker Friend & Group Challenges + Unlocked Effects Migration
-- Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS unlocked_effects text[] NOT NULL DEFAULT '{}'::text[];

CREATE TABLE IF NOT EXISTS public.study_challenges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('friend', 'group')),
  mode text NOT NULL DEFAULT 'race' CHECK (mode IN ('race', 'coop')),
  group_id bigint REFERENCES public.study_groups(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  target_minutes integer NOT NULL CHECK (target_minutes >= 15 AND target_minutes <= 60000),
  duration_hours integer CHECK (duration_hours IS NULL OR (duration_hours >= 1 AND duration_hours <= 2160)),
  reward_effect_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'declined', 'cancelled')),
  started_at timestamptz,
  ends_at timestamptz,
  winner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.study_challenge_participants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  challenge_id bigint NOT NULL REFERENCES public.study_challenges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  reward_claimed boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (challenge_id, user_id)
);

CREATE INDEX IF NOT EXISTS study_challenges_group_status_idx
  ON public.study_challenges (group_id, status);

CREATE INDEX IF NOT EXISTS study_challenges_creator_idx
  ON public.study_challenges (creator_id);

CREATE INDEX IF NOT EXISTS study_challenge_participants_user_status_idx
  ON public.study_challenge_participants (user_id, status);

CREATE INDEX IF NOT EXISTS study_challenge_participants_challenge_idx
  ON public.study_challenge_participants (challenge_id);

-- Security definer helpers prevent RLS mutual recursion between both tables
CREATE OR REPLACE FUNCTION public.can_access_study_challenge(p_challenge_id bigint)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_challenges sc
    WHERE sc.id = p_challenge_id
      AND (
        sc.creator_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.study_challenge_participants scp
          WHERE scp.challenge_id = sc.id
            AND scp.user_id = auth.uid()
        )
        OR (
          sc.scope = 'group'
          AND sc.group_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.study_group_members sgm
            WHERE sgm.group_id = sc.group_id
              AND sgm.user_id = auth.uid()
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_study_challenge_creator(p_challenge_id bigint)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_challenges sc
    WHERE sc.id = p_challenge_id
      AND sc.creator_id = auth.uid()
  );
$$;

ALTER TABLE public.study_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_challenge_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_challenges_select" ON public.study_challenges;
CREATE POLICY "study_challenges_select"
  ON public.study_challenges
  FOR SELECT
  TO authenticated
  USING (public.can_access_study_challenge(id));

DROP POLICY IF EXISTS "study_challenges_insert" ON public.study_challenges;
CREATE POLICY "study_challenges_insert"
  ON public.study_challenges
  FOR INSERT
  TO authenticated
  WITH CHECK (
    creator_id = auth.uid()
    AND (
      scope = 'friend'
      OR (
        scope = 'group'
        AND group_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.study_group_members sgm
          WHERE sgm.group_id = study_challenges.group_id
            AND sgm.user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS "study_challenges_update" ON public.study_challenges;
CREATE POLICY "study_challenges_update"
  ON public.study_challenges
  FOR UPDATE
  TO authenticated
  USING (public.can_access_study_challenge(id))
  WITH CHECK (public.can_access_study_challenge(id));

DROP POLICY IF EXISTS "study_challenges_delete" ON public.study_challenges;
CREATE POLICY "study_challenges_delete"
  ON public.study_challenges
  FOR DELETE
  TO authenticated
  USING (creator_id = auth.uid());

DROP POLICY IF EXISTS "study_challenge_participants_select" ON public.study_challenge_participants;
CREATE POLICY "study_challenge_participants_select"
  ON public.study_challenge_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.can_access_study_challenge(challenge_id)
  );

DROP POLICY IF EXISTS "study_challenge_participants_insert" ON public.study_challenge_participants;
CREATE POLICY "study_challenge_participants_insert"
  ON public.study_challenge_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_study_challenge_creator(challenge_id)
  );

DROP POLICY IF EXISTS "study_challenge_participants_update" ON public.study_challenge_participants;
CREATE POLICY "study_challenge_participants_update"
  ON public.study_challenge_participants
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_study_challenge_creator(challenge_id)
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_study_challenge_creator(challenge_id)
  );

DROP POLICY IF EXISTS "study_challenge_participants_delete" ON public.study_challenge_participants;
CREATE POLICY "study_challenge_participants_delete"
  ON public.study_challenge_participants
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_study_challenge_creator(challenge_id)
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'study_challenges'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.study_challenges;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'study_challenge_participants'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.study_challenge_participants;
    END IF;
  END IF;
END $$;

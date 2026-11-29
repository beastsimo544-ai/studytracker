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
  created_at timestamptz NOT NULL DEFAULT now()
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

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_challenges TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_challenge_participants TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

ALTER TABLE public.study_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_challenge_participants ENABLE ROW LEVEL SECURITY;

-- Drop any stale policies cleanly before recreating
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('study_challenges', 'study_challenge_participants')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- study_challenges policies (zero recursion, matching study_groups style)
CREATE POLICY "Authenticated users can view study challenges"
  ON public.study_challenges
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can create study challenges"
  ON public.study_challenges
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = creator_id);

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
  WITH CHECK (true);

CREATE POLICY "Creators can delete study challenges"
  ON public.study_challenges
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = creator_id);

-- study_challenge_participants policies
CREATE POLICY "Authenticated users can view challenge participants"
  ON public.study_challenge_participants
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users or challenge creators can add challenge participants"
  ON public.study_challenge_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.study_challenges sc
      WHERE sc.id = public.study_challenge_participants.challenge_id
        AND sc.creator_id = (SELECT auth.uid())
    )
  );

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
  WITH CHECK (true);

CREATE POLICY "Users or challenge creators can delete challenge participants"
  ON public.study_challenge_participants
  FOR DELETE
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.study_challenges sc
      WHERE sc.id = public.study_challenge_participants.challenge_id
        AND sc.creator_id = (SELECT auth.uid())
    )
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

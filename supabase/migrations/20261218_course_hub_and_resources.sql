-- Migration: Course Categorization (study_field, study_major, notion_url) & Shared Course Resource Hub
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

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS study_field text,
  ADD COLUMN IF NOT EXISTS study_major text,
  ADD COLUMN IF NOT EXISTS notion_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_notion_url_valid_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_notion_url_valid_check
      CHECK (
        notion_url IS NULL
        OR (
          notion_url ~* '^https://'
          AND length(notion_url) <= 500
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS profiles_study_field_idx
  ON public.profiles (study_field)
  WHERE study_field IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.course_resources (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  study_field text NOT NULL,
  subject text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 280),
  url text NOT NULL CHECK (url ~* '^https://' AND length(url) <= 500),
  platform text NOT NULL DEFAULT 'web',
  upvotes_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS course_resources_field_votes_idx
  ON public.course_resources (study_field, upvotes_count DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS course_resources_user_idx
  ON public.course_resources (user_id);

CREATE TABLE IF NOT EXISTS public.course_resource_upvotes (
  resource_id bigint NOT NULL REFERENCES public.course_resources(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id, user_id)
);

CREATE OR REPLACE FUNCTION public.sync_course_resource_upvotes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.course_resources
    SET upvotes_count = GREATEST(0, upvotes_count + 1)
    WHERE id = NEW.resource_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.course_resources
    SET upvotes_count = GREATEST(0, upvotes_count - 1)
    WHERE id = OLD.resource_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_course_resource_upvotes_count_trigger ON public.course_resource_upvotes;
CREATE TRIGGER sync_course_resource_upvotes_count_trigger
  AFTER INSERT OR DELETE ON public.course_resource_upvotes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_course_resource_upvotes_count();

ALTER TABLE public.course_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_resource_upvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view course resources" ON public.course_resources;
CREATE POLICY "Authenticated users can view course resources"
  ON public.course_resources
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own course resources" ON public.course_resources;
CREATE POLICY "Users can insert own course resources"
  ON public.course_resources
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own course resources" ON public.course_resources;
CREATE POLICY "Users can update own course resources"
  ON public.course_resources
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Authors or admins can delete course resources" ON public.course_resources;
CREATE POLICY "Authors or admins can delete course resources"
  ON public.course_resources
  FOR DELETE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR public.is_current_user_admin()
  );

DROP POLICY IF EXISTS "Authenticated users can view course resource upvotes" ON public.course_resource_upvotes;
CREATE POLICY "Authenticated users can view course resource upvotes"
  ON public.course_resource_upvotes
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own course resource upvotes" ON public.course_resource_upvotes;
CREATE POLICY "Users can insert own course resource upvotes"
  ON public.course_resource_upvotes
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own course resource upvotes" ON public.course_resource_upvotes;
CREATE POLICY "Users can delete own course resource upvotes"
  ON public.course_resource_upvotes
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

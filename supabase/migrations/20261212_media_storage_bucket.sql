-- Create public Supabase Storage bucket `user-media` for avatars, champion quote photos, and custom profile GIFs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-media',
  'user-media',
  true,
  2097152,
  ARRAY['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png', 'image/gif'];

DROP POLICY IF EXISTS "Public read user-media" ON storage.objects;
CREATE POLICY "Public read user-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'user-media');

DROP POLICY IF EXISTS "Users upload own user-media" ON storage.objects;
CREATE POLICY "Users upload own user-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users update own user-media" ON storage.objects;
CREATE POLICY "Users update own user-media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own user-media" ON storage.objects;
CREATE POLICY "Users delete own user-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Purge expired daily champion quotes from prior days so stale Base64 images stop bloating Postgres & Realtime
UPDATE public.profiles
SET champion_quote = NULL
WHERE champion_quote LIKE 'STQ1:%'
  AND substring(champion_quote from '"d":"([0-9]{4}-[0-9]{2}-[0-9]{2})"') IS NOT NULL
  AND substring(champion_quote from '"d":"([0-9]{4}-[0-9]{2}-[0-9]{2})"') < to_char(CURRENT_DATE, 'YYYY-MM-DD');

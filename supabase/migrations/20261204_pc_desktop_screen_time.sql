-- Allow 'desktop' (StudyTracker PC Guard) in screen_time_logs.source
DO $$
DECLARE
  constraint_rec RECORD;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'screen_time_logs'
  ) THEN
    FOR constraint_rec IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public'
        AND rel.relname = 'screen_time_logs'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) LIKE '%source%'
    LOOP
      EXECUTE format(
        'ALTER TABLE public.screen_time_logs DROP CONSTRAINT IF EXISTS %I',
        constraint_rec.conname
      );
    END LOOP;

    ALTER TABLE public.screen_time_logs
      ADD CONSTRAINT screen_time_logs_source_check
      CHECK (source IN ('extension', 'android', 'desktop'));
  END IF;
END $$;

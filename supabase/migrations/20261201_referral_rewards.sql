-- StudyTracker 2-Slot Friend Referral & Reward System Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: can be re-run without duplicating data, policies, or triggers.

-- 1. Helper: generate unique permanent referral code (STUDY-XXXX)
CREATE OR REPLACE FUNCTION public.generate_unique_referral_code()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_i integer;
  v_pos integer;
  v_attempt integer := 0;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    v_code := 'STUDY-';
    FOR v_i IN 1..CASE WHEN v_attempt <= 16 THEN 4 ELSE 6 END LOOP
      v_pos := 1 + floor(random() * length(v_alphabet))::integer;
      v_code := v_code || substr(v_alphabet, v_pos, 1);
    END LOOP;

    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE upper(p.referral_code) = v_code
    ) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

-- 2. Add referral & premium expiration columns to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invitee_reward_claimed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS referrer_reward_claimed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS premium_expires_at timestamptz;

-- Ensure every existing auth.users account has a profiles row
INSERT INTO public.profiles (user_id, daily_goal_minutes, referral_code)
SELECT u.id, 120, public.generate_unique_referral_code()
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1
  FROM public.profiles p
  WHERE p.user_id = u.id
);

-- Backfill unique referral codes for any existing profile missing one
DO $$
DECLARE
  v_row record;
BEGIN
  FOR v_row IN
    SELECT ctid
    FROM public.profiles
    WHERE referral_code IS NULL OR btrim(referral_code) = ''
  LOOP
    UPDATE public.profiles
    SET referral_code = public.generate_unique_referral_code()
    WHERE ctid = v_row.ctid;
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ALTER COLUMN referral_code SET DEFAULT public.generate_unique_referral_code();

ALTER TABLE public.profiles
  ALTER COLUMN referral_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_exact_uidx
  ON public.profiles (referral_code);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_uidx
  ON public.profiles (upper(referral_code));

CREATE INDEX IF NOT EXISTS profiles_referred_by_user_id_idx
  ON public.profiles (referred_by_user_id)
  WHERE referred_by_user_id IS NOT NULL;

-- 3. Protect billing + referral reward columns from direct authenticated client edits
-- IMPORTANT: checks current_user = 'authenticated' (not current_setting('role', true)),
-- so SECURITY DEFINER triggers/RPCs owned by postgres can legitimately award referrals.
CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan := 'free';
      NEW.subscription_status := NULL;
      NEW.paddle_customer_id := NULL;
      NEW.paddle_subscription_id := NULL;
      NEW.paddle_price_id := NULL;
      NEW.current_period_end := NULL;
      NEW.cancel_at_period_end := false;
      NEW.is_comped := false;
      NEW.referral_code := public.generate_unique_referral_code();
      NEW.referred_by_user_id := NULL;
      NEW.invitee_reward_claimed := false;
      NEW.referrer_reward_claimed := false;
      NEW.premium_expires_at := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.plan := OLD.plan;
      NEW.subscription_status := OLD.subscription_status;
      NEW.paddle_customer_id := OLD.paddle_customer_id;
      NEW.paddle_subscription_id := OLD.paddle_subscription_id;
      NEW.paddle_price_id := OLD.paddle_price_id;
      NEW.current_period_end := OLD.current_period_end;
      NEW.cancel_at_period_end := OLD.cancel_at_period_end;
      NEW.is_comped := OLD.is_comped;
      NEW.referral_code := OLD.referral_code;
      NEW.referred_by_user_id := OLD.referred_by_user_id;
      NEW.invitee_reward_claimed := OLD.invitee_reward_claimed;
      NEW.referrer_reward_claimed := OLD.referrer_reward_claimed;
      NEW.premium_expires_at := OLD.premium_expires_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_billing_columns_trigger ON public.profiles;

CREATE TRIGGER protect_profile_billing_columns_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_billing_columns();

-- 4. Create public.referrals tracking table with RLS & Realtime
CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  active_days_count integer NOT NULL DEFAULT 0 CHECK (active_days_count >= 0),
  total_study_minutes integer NOT NULL DEFAULT 0 CHECK (total_study_minutes >= 0),
  invitee_reward_granted boolean NOT NULL DEFAULT false,
  referrer_reward_granted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT referrals_referee_unique UNIQUE (referee_id),
  CONSTRAINT referrals_no_self_referral CHECK (referrer_id <> referee_id)
);

CREATE INDEX IF NOT EXISTS referrals_referrer_status_idx
  ON public.referrals (referrer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS referrals_referee_pending_idx
  ON public.referrals (referee_id)
  WHERE status = 'pending';

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.referrals FROM anon;
REVOKE ALL ON public.referrals FROM authenticated;
GRANT SELECT ON public.referrals TO authenticated;

DROP POLICY IF EXISTS "Users can view own referrals" ON public.referrals;
CREATE POLICY "Users can view own referrals"
  ON public.referrals
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = referrer_id
    OR (SELECT auth.uid()) = referee_id
  );

ALTER TABLE public.referrals REPLICA IDENTITY FULL;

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
        AND tablename = 'referrals'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.referrals;
    END IF;
  END IF;
END $$;

-- 5. Internal profile ensurer (no assumption of unique constraint on profiles.user_id)
CREATE OR REPLACE FUNCTION public.ensure_profile_row(p_user_id uuid)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_prof public.profiles;
BEGIN
  SELECT *
  INTO v_prof
  FROM public.profiles
  WHERE user_id = p_user_id
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.profiles (user_id, daily_goal_minutes, referral_code)
    VALUES (p_user_id, 120, public.generate_unique_referral_code())
    RETURNING * INTO v_prof;
  ELSIF v_prof.referral_code IS NULL OR btrim(v_prof.referral_code) = '' THEN
    UPDATE public.profiles
    SET referral_code = public.generate_unique_referral_code()
    WHERE user_id = p_user_id
    RETURNING * INTO v_prof;
  END IF;

  RETURN v_prof;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_profile_row(uuid) FROM PUBLIC;

-- 6. Atomic progress & 2-slot reward fulfillment function
CREATE OR REPLACE FUNCTION public.evaluate_referral_progress_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_ref public.referrals;
  v_active_days integer := 0;
  v_total_minutes integer := 0;
  v_referee_claimed boolean := false;
  v_referrer_claimed boolean := false;
  v_invitee_granted boolean := false;
  v_referrer_granted boolean := false;
  v_now timestamptz := now();
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('evaluated', false);
  END IF;

  SELECT *
  INTO v_ref
  FROM public.referrals
  WHERE referee_id = p_user_id
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('evaluated', false);
  END IF;

  -- Valid study sessions: duration >= 60s
  SELECT
    COUNT(DISTINCT (created_at AT TIME ZONE 'UTC')::date)::integer,
    FLOOR(COALESCE(SUM(duration), 0) / 60.0)::integer
  INTO v_active_days, v_total_minutes
  FROM public.study_sessions
  WHERE user_id = p_user_id
    AND duration >= 60;

  IF v_active_days >= 5 AND v_total_minutes >= 600 THEN
    -- Ensure both profiles exist, then lock both in deterministic user_id order
    PERFORM public.ensure_profile_row(v_ref.referee_id);
    PERFORM public.ensure_profile_row(v_ref.referrer_id);

    PERFORM 1
    FROM public.profiles
    WHERE user_id IN (v_ref.referee_id, v_ref.referrer_id)
    ORDER BY user_id ASC
    FOR UPDATE;

    SELECT invitee_reward_claimed
    INTO v_referee_claimed
    FROM public.profiles
    WHERE user_id = v_ref.referee_id
    LIMIT 1;

    SELECT referrer_reward_claimed
    INTO v_referrer_claimed
    FROM public.profiles
    WHERE user_id = v_ref.referrer_id
    LIMIT 1;

    IF NOT COALESCE(v_referee_claimed, false) THEN
      UPDATE public.profiles
      SET
        premium_expires_at = GREATEST(COALESCE(premium_expires_at, v_now), v_now) + interval '30 days',
        invitee_reward_claimed = true
      WHERE user_id = v_ref.referee_id;
      v_invitee_granted := true;
    END IF;

    IF NOT COALESCE(v_referrer_claimed, false) THEN
      UPDATE public.profiles
      SET
        premium_expires_at = GREATEST(COALESCE(premium_expires_at, v_now), v_now) + interval '30 days',
        referrer_reward_claimed = true
      WHERE user_id = v_ref.referrer_id;
      v_referrer_granted := true;
    END IF;

    UPDATE public.referrals
    SET
      status = 'completed',
      active_days_count = v_active_days,
      total_study_minutes = v_total_minutes,
      invitee_reward_granted = v_invitee_granted,
      referrer_reward_granted = v_referrer_granted,
      completed_at = v_now
    WHERE id = v_ref.id;

    RETURN jsonb_build_object(
      'evaluated', true,
      'completed', true,
      'active_days_count', v_active_days,
      'total_study_minutes', v_total_minutes,
      'invitee_reward_granted', v_invitee_granted,
      'referrer_reward_granted', v_referrer_granted
    );
  END IF;

  UPDATE public.referrals
  SET
    active_days_count = v_active_days,
    total_study_minutes = v_total_minutes
  WHERE id = v_ref.id;

  RETURN jsonb_build_object(
    'evaluated', true,
    'completed', false,
    'active_days_count', v_active_days,
    'total_study_minutes', v_total_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_referral_progress_for_user(uuid) FROM PUBLIC;

-- Trigger on study_sessions completion so every saved session advances & fulfills referrals
CREATE OR REPLACE FUNCTION public.trg_study_sessions_referral_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  BEGIN
    PERFORM public.evaluate_referral_progress_for_user(NEW.user_id);
  EXCEPTION
    WHEN OTHERS THEN
      RAISE WARNING 'Referral progress evaluation failed for user %: %', NEW.user_id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_study_sessions_referral_progress ON public.study_sessions;

CREATE TRIGGER trg_study_sessions_referral_progress
  AFTER INSERT ON public.study_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_study_sessions_referral_progress();

-- 7. Internal referral linking helper (shared by signup trigger & 24h manual RPC)
CREATE OR REPLACE FUNCTION public.link_referral_internal(
  p_referee_id uuid,
  p_raw_code text,
  p_enforce_24h boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_code text;
  v_referee_email text;
  v_referee_created_at timestamptz;
  v_referee_profile public.profiles;
  v_referrer_profile public.profiles;
  v_referrer_email text;
  v_eval jsonb;
BEGIN
  IF p_referee_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  v_code := upper(btrim(coalesce(p_raw_code, '')));
  IF v_code = '' OR v_code !~ '^[A-Z0-9-]{4,24}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter a valid referral code.');
  END IF;

  SELECT email, created_at
  INTO v_referee_email, v_referee_created_at
  FROM auth.users
  WHERE id = p_referee_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Account record not found.');
  END IF;

  IF p_enforce_24h AND v_referee_created_at < now() - interval '24 hours' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Referral codes can only be redeemed within 24 hours of creating your account.'
    );
  END IF;

  v_referee_profile := public.ensure_profile_row(p_referee_id);

  IF v_referee_profile.referred_by_user_id IS NOT NULL
     OR COALESCE(v_referee_profile.invitee_reward_claimed, false)
     OR EXISTS (SELECT 1 FROM public.referrals r WHERE r.referee_id = p_referee_id) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'This account has already claimed or linked a referral code.'
    );
  END IF;

  SELECT *
  INTO v_referrer_profile
  FROM public.profiles
  WHERE upper(referral_code) = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Invalid referral code. Check the code and try again.'
    );
  END IF;

  IF v_referrer_profile.user_id = p_referee_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'You cannot use your own referral code.'
    );
  END IF;

  SELECT email
  INTO v_referrer_email
  FROM auth.users
  WHERE id = v_referrer_profile.user_id;

  IF lower(btrim(coalesce(v_referee_email, ''))) <> ''
     AND lower(btrim(coalesce(v_referee_email, ''))) = lower(btrim(coalesce(v_referrer_email, ''))) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Self-referrals with the same email address are not allowed.'
    );
  END IF;

  UPDATE public.profiles
  SET referred_by_user_id = v_referrer_profile.user_id
  WHERE user_id = p_referee_id;

  INSERT INTO public.referrals (referrer_id, referee_id, status)
  VALUES (v_referrer_profile.user_id, p_referee_id, 'pending');

  v_eval := public.evaluate_referral_progress_for_user(p_referee_id);

  RETURN jsonb_build_object(
    'ok', true,
    'referrer_username', v_referrer_profile.username,
    'evaluation', v_eval
  );
END;
$$;

REVOKE ALL ON FUNCTION public.link_referral_internal(uuid, text, boolean) FROM PUBLIC;

-- 8. Auth signup trigger: auto-provision profile + referral_code, and attach metadata referral_code if provided
CREATE OR REPLACE FUNCTION public.handle_new_user_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_meta_code text;
BEGIN
  PERFORM public.ensure_profile_row(NEW.id);

  v_meta_code := nullif(btrim(coalesce(NEW.raw_user_meta_data ->> 'referral_code', '')), '');
  IF v_meta_code IS NOT NULL THEN
    BEGIN
      PERFORM public.link_referral_internal(NEW.id, v_meta_code, false);
    EXCEPTION
      WHEN OTHERS THEN
        NULL;
    END;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_referral() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created_referral ON auth.users;

CREATE TRIGGER on_auth_user_created_referral
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_referral();

-- 9. Client-callable RPCs
CREATE OR REPLACE FUNCTION public.lookup_referral_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_prof public.profiles;
BEGIN
  v_code := upper(btrim(coalesce(p_code, '')));
  IF v_code = '' OR v_code !~ '^[A-Z0-9-]{4,24}$' THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT *
  INTO v_prof
  FROM public.profiles
  WHERE upper(referral_code) = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_prof.referral_code,
    'referrer_username', v_prof.username
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_referral_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_referral_code(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.redeem_referral_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please sign in first.');
  END IF;

  RETURN public.link_referral_internal(v_uid, p_code, true);
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_referral_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_referral_code(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_referral_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prof public.profiles;
  v_created_at timestamptz;
  v_invitee_row jsonb;
  v_referrer_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Authentication required.');
  END IF;

  PERFORM public.ensure_profile_row(v_uid);
  PERFORM public.evaluate_referral_progress_for_user(v_uid);

  SELECT *
  INTO v_prof
  FROM public.profiles
  WHERE user_id = v_uid
  LIMIT 1;

  SELECT created_at
  INTO v_created_at
  FROM auth.users
  WHERE id = v_uid;

  SELECT jsonb_build_object(
    'id', r.id,
    'referrer_id', r.referrer_id,
    'referee_id', r.referee_id,
    'status', r.status,
    'active_days_count', r.active_days_count,
    'total_study_minutes', r.total_study_minutes,
    'invitee_reward_granted', r.invitee_reward_granted,
    'referrer_reward_granted', r.referrer_reward_granted,
    'created_at', r.created_at,
    'completed_at', r.completed_at,
    'partner_username', p.username
  )
  INTO v_invitee_row
  FROM public.referrals r
  LEFT JOIN public.profiles p ON p.user_id = r.referrer_id
  WHERE r.referee_id = v_uid
  LIMIT 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'referrer_id', r.referrer_id,
        'referee_id', r.referee_id,
        'status', r.status,
        'active_days_count', r.active_days_count,
        'total_study_minutes', r.total_study_minutes,
        'invitee_reward_granted', r.invitee_reward_granted,
        'referrer_reward_granted', r.referrer_reward_granted,
        'created_at', r.created_at,
        'completed_at', r.completed_at,
        'partner_username', p.username
      )
      ORDER BY
        r.referrer_reward_granted DESC,
        (r.status = 'completed') DESC,
        r.total_study_minutes DESC,
        r.active_days_count DESC,
        r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_referrer_rows
  FROM public.referrals r
  LEFT JOIN public.profiles p ON p.user_id = r.referee_id
  WHERE r.referrer_id = v_uid;

  RETURN jsonb_build_object(
    'referral_code', v_prof.referral_code,
    'referred_by_user_id', v_prof.referred_by_user_id,
    'invitee_reward_claimed', COALESCE(v_prof.invitee_reward_claimed, false),
    'referrer_reward_claimed', COALESCE(v_prof.referrer_reward_claimed, false),
    'premium_expires_at', v_prof.premium_expires_at,
    'account_created_at', v_created_at,
    'can_redeem_code', (
      v_prof.referred_by_user_id IS NULL
      AND NOT COALESCE(v_prof.invitee_reward_claimed, false)
      AND v_created_at IS NOT NULL
      AND v_created_at >= now() - interval '24 hours'
    ),
    'redeem_window_ends_at', CASE
      WHEN v_created_at IS NOT NULL THEN v_created_at + interval '24 hours'
      ELSE NULL
    END,
    'invitee_referral', v_invitee_row,
    'referrer_referrals', v_referrer_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_referral_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_referral_summary() TO authenticated;

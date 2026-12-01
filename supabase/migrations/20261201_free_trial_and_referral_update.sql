-- StudyTracker No-Card 1-Month Free Trial & Referral Update Migration
-- Paste into Supabase Dashboard -> SQL Editor and click "Run".
-- Safe & idempotent: can be re-run without duplicating data or functions.

-- 1. Add welcome free trial columns to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS free_trial_claimed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS free_trial_started_at timestamptz;

-- 2. Lock billing, referral, and free-trial columns from direct authenticated client edits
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
      NEW.free_trial_claimed := false;
      NEW.free_trial_started_at := NULL;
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
      NEW.free_trial_claimed := OLD.free_trial_claimed;
      NEW.free_trial_started_at := OLD.free_trial_started_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. RPC: One-click No-Card 1-Month Welcome Free Trial activation
CREATE OR REPLACE FUNCTION public.claim_free_trial()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prof public.profiles;
  v_now timestamptz := now();
  v_expires_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please sign in first.');
  END IF;

  v_prof := public.ensure_profile_row(v_uid);

  IF COALESCE(v_prof.free_trial_claimed, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Your 1-month free Pro trial has already been activated.'
    );
  END IF;

  UPDATE public.profiles
  SET
    free_trial_claimed = true,
    free_trial_started_at = v_now,
    premium_expires_at = GREATEST(COALESCE(premium_expires_at, v_now), v_now) + interval '30 days'
  WHERE user_id = v_uid
  RETURNING premium_expires_at INTO v_expires_at;

  RETURN jsonb_build_object(
    'ok', true,
    'free_trial_started_at', v_now,
    'premium_expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_free_trial() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_free_trial() TO authenticated;

-- 4. Updated referral fulfillment: awards Referrer (+1 month) when referee completes 5 days & 10 hours
--    (New accounts already receive 1 month free via claim_free_trial without a card.)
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
    PERFORM public.ensure_profile_row(v_ref.referee_id);
    PERFORM public.ensure_profile_row(v_ref.referrer_id);

    PERFORM 1
    FROM public.profiles
    WHERE user_id IN (v_ref.referee_id, v_ref.referrer_id)
    ORDER BY user_id ASC
    FOR UPDATE;

    SELECT referrer_reward_claimed
    INTO v_referrer_claimed
    FROM public.profiles
    WHERE user_id = v_ref.referrer_id
    LIMIT 1;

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

-- 5. Updated referral summary RPC including welcome free trial fields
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
    'free_trial_claimed', COALESCE(v_prof.free_trial_claimed, false),
    'free_trial_started_at', v_prof.free_trial_started_at,
    'premium_expires_at', v_prof.premium_expires_at,
    'account_created_at', v_created_at,
    'can_redeem_code', (
      v_prof.referred_by_user_id IS NULL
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

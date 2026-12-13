import { supabase } from "@/lib/supabase";

export interface OwnerFriendLink {
  friendship_id: number;
  user_id: string;
  username: string;
  avatar_url: string | null;
  country_code: string | null;
  created_at: string;
}

export interface OwnerReferralLink {
  referral_id: string;
  user_id: string;
  username: string;
  avatar_url: string | null;
  country_code: string | null;
  status: "pending" | "completed";
  active_days_count: number;
  total_study_minutes: number;
  created_at: string;
  completed_at: string | null;
}

export interface OwnerUserInsights {
  account: {
    user_id: string;
    email: string | null;
    created_at: string | null;
    last_sign_in_at: string | null;
    username: string | null;
    country_code: string | null;
    plan: string | null;
    subscription_status: string | null;
    is_comped: boolean;
    is_admin: boolean;
    free_trial_claimed: boolean;
    free_trial_started_at: string | null;
    premium_expires_at: string | null;
    daily_goal_minutes: number;
    referral_code: string | null;
  };
  metrics: {
    total_study_seconds: number;
    today_study_seconds: number;
    last_7d_seconds: number;
    last_30d_seconds: number;
    sessions_count: number;
    active_days_count: number;
    avg_session_seconds: number;
    longest_session_seconds: number;
    last_session_at: string | null;
    subjects_count: number;
    exams_count: number;
    groups_count: number;
  };
  friends: OwnerFriendLink[];
  sent_friend_requests: OwnerFriendLink[];
  received_friend_requests: OwnerFriendLink[];
  invited_by: OwnerReferralLink | null;
  referrals_sent: OwnerReferralLink[];
}

export interface OwnerPlatformMetrics {
  total_users: number;
  new_users_7d: number;
  pro_users: number;
  free_trial_users: number;
  active_users_24h: number;
  active_users_7d: number;
  total_study_seconds: number;
  total_sessions: number;
  accepted_friendships: number;
  pending_friend_requests: number;
  total_referrals: number;
  completed_referrals: number;
  pending_referrals: number;
  top_countries: Array<{ country_code: string; users_count: number }>;
}

function isRpcMissing(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("42883") ||
    lower.includes("pgrst202")
  );
}

export async function adminGetUserInsights(targetUserId: string): Promise<{
  ok: boolean;
  data?: OwnerUserInsights;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("admin_get_user_insights", {
      p_target_user_id: targetUserId,
    });
    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as
      | ({ ok?: boolean; error?: string } & Partial<OwnerUserInsights>)
      | null;
    if (!payload?.ok || !payload.account || !payload.metrics) {
      return {
        ok: false,
        error: payload?.error || "Could not load owner insights.",
      };
    }
    return {
      ok: true,
      data: {
        account: payload.account,
        metrics: payload.metrics,
        friends: Array.isArray(payload.friends) ? payload.friends : [],
        sent_friend_requests: Array.isArray(payload.sent_friend_requests)
          ? payload.sent_friend_requests
          : [],
        received_friend_requests: Array.isArray(payload.received_friend_requests)
          ? payload.received_friend_requests
          : [],
        invited_by: payload.invited_by ?? null,
        referrals_sent: Array.isArray(payload.referrals_sent)
          ? payload.referrals_sent
          : [],
      },
    };
  } catch {
    return { ok: false, error: "Network error while loading user insights." };
  }
}

export async function adminGetPlatformMetrics(): Promise<{
  ok: boolean;
  metrics?: OwnerPlatformMetrics;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("admin_get_platform_metrics");
    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      metrics?: OwnerPlatformMetrics;
      error?: string;
    } | null;
    if (!payload?.ok || !payload.metrics) {
      return {
        ok: false,
        error: payload?.error || "Could not load platform metrics.",
      };
    }
    return { ok: true, metrics: payload.metrics };
  } catch {
    return { ok: false, error: "Network error while loading platform metrics." };
  }
}

import { supabase } from "@/lib/supabase";

export const FREE_MAX_SUBJECTS = 5;
export const FREE_MAX_EXAMS = 3;
export const BILLING_UPDATED_EVENT = "studytracker:billing-updated";

export function dispatchBillingUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(BILLING_UPDATED_EVENT));
}

export function isProfileRowPro(row: {
  plan?: unknown;
  is_comped?: unknown;
  premium_expires_at?: unknown;
} | null | undefined): boolean {
  if (!row) return false;
  if (row.plan === "pro" || Boolean(row.is_comped)) return true;
  if (typeof row.premium_expires_at === "string" && row.premium_expires_at) {
    const expiryMs = new Date(row.premium_expires_at).getTime();
    if (Number.isFinite(expiryMs) && expiryMs > Date.now()) {
      return true;
    }
  }
  return false;
}

export interface BillingProfile {
  plan: "free" | "pro";
  subscriptionStatus: string | null;
  paddleCustomerId: string | null;
  paddleSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isComped: boolean;
  isAdmin: boolean;
  premiumExpiresAt: string | null;
  hasReferralPremium: boolean;
  freeTrialClaimed: boolean;
  freeTrialStartedAt: string | null;
  isPro: boolean;
}

export const DEFAULT_BILLING_PROFILE: BillingProfile = {
  plan: "free",
  subscriptionStatus: null,
  paddleCustomerId: null,
  paddleSubscriptionId: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  isComped: false,
  isAdmin: false,
  premiumExpiresAt: null,
  hasReferralPremium: false,
  freeTrialClaimed: false,
  freeTrialStartedAt: null,
  isPro: false,
};

export async function loadUserBillingProfile(
  userId: string
): Promise<BillingProfile> {
  try {
    type RawBillingRow = {
      plan?: unknown;
      subscription_status?: unknown;
      paddle_customer_id?: unknown;
      paddle_subscription_id?: unknown;
      current_period_end?: unknown;
      cancel_at_period_end?: unknown;
      is_comped?: unknown;
      is_admin?: unknown;
      premium_expires_at?: unknown;
      free_trial_claimed?: unknown;
      free_trial_started_at?: unknown;
    };

    let res = await supabase
      .from("profiles")
      .select(
        "plan, subscription_status, paddle_customer_id, paddle_subscription_id, current_period_end, cancel_at_period_end, is_comped, is_admin, premium_expires_at, free_trial_claimed, free_trial_started_at"
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (res.error && res.error.message.toLowerCase().includes("is_admin")) {
      res = (await supabase
        .from("profiles")
        .select(
          "plan, subscription_status, paddle_customer_id, paddle_subscription_id, current_period_end, cancel_at_period_end, is_comped, premium_expires_at, free_trial_claimed, free_trial_started_at"
        )
        .eq("user_id", userId)
        .maybeSingle()) as typeof res;
    }

    if (
      res.error &&
      (res.error.message.toLowerCase().includes("free_trial_claimed") ||
        res.error.message.toLowerCase().includes("free_trial_started_at"))
    ) {
      res = (await supabase
        .from("profiles")
        .select(
          "plan, subscription_status, paddle_customer_id, paddle_subscription_id, current_period_end, cancel_at_period_end, is_comped, premium_expires_at"
        )
        .eq("user_id", userId)
        .maybeSingle()) as typeof res;
    }

    if (
      res.error &&
      res.error.message.toLowerCase().includes("premium_expires_at")
    ) {
      res = (await supabase
        .from("profiles")
        .select(
          "plan, subscription_status, paddle_customer_id, paddle_subscription_id, current_period_end, cancel_at_period_end, is_comped"
        )
        .eq("user_id", userId)
        .maybeSingle()) as typeof res;
    }

    const data = res.data as RawBillingRow | null;
    if (res.error || !data) {
      return DEFAULT_BILLING_PROFILE;
    }

    const plan = data.plan === "pro" ? "pro" : "free";
    const isComped = Boolean(data.is_comped);
    const premiumExpiresAt =
      typeof data.premium_expires_at === "string"
        ? data.premium_expires_at
        : null;
    const expiryMs = premiumExpiresAt ? new Date(premiumExpiresAt).getTime() : NaN;
    const hasReferralPremium = Number.isFinite(expiryMs) && expiryMs > Date.now();
    const freeTrialClaimed = Boolean(data.free_trial_claimed);
    const freeTrialStartedAt =
      typeof data.free_trial_started_at === "string"
        ? data.free_trial_started_at
        : null;

    return {
      plan,
      subscriptionStatus:
        typeof data.subscription_status === "string"
          ? data.subscription_status
          : null,
      paddleCustomerId:
        typeof data.paddle_customer_id === "string"
          ? data.paddle_customer_id
          : null,
      paddleSubscriptionId:
        typeof data.paddle_subscription_id === "string"
          ? data.paddle_subscription_id
          : null,
      currentPeriodEnd:
        typeof data.current_period_end === "string"
          ? data.current_period_end
          : null,
      cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
      isComped,
      isAdmin: Boolean(data.is_admin),
      premiumExpiresAt,
      hasReferralPremium,
      freeTrialClaimed,
      freeTrialStartedAt,
      isPro: plan === "pro" || isComped || hasReferralPremium,
    };
  } catch {
    return DEFAULT_BILLING_PROFILE;
  }
}

export async function claimFreeTrial(): Promise<{
  ok: boolean;
  premiumExpiresAt?: string | null;
  error?: string;
  schemaMissing?: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc("claim_free_trial");

    if (error) {
      const lower = error.message.toLowerCase();
      const schemaMissing =
        lower.includes("could not find the function") ||
        lower.includes("does not exist") ||
        lower.includes("schema cache") ||
        lower.includes("42883");

      return {
        ok: false,
        schemaMissing,
        error: error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      error?: string;
      premium_expires_at?: string | null;
    } | null;

    if (!payload?.ok) {
      return {
        ok: false,
        error: payload?.error || "Could not activate your free trial.",
      };
    }

    return {
      ok: true,
      premiumExpiresAt: payload.premium_expires_at ?? null,
    };
  } catch {
    return {
      ok: false,
      error: "Network error while activating your free trial.",
    };
  }
}

export async function openPaddleBillingPortal(): Promise<{
  url?: string;
  error?: string;
}> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const accessToken = session?.access_token;
    if (!accessToken) {
      return { error: "Please sign in again to manage billing." };
    }

    const res = await fetch("/api/paddle/portal", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    const body = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !body.url) {
      return {
        error: body.error || "Unable to open Paddle billing portal right now.",
      };
    }

    return { url: body.url };
  } catch {
    return { error: "Network error while opening Paddle billing portal." };
  }
}

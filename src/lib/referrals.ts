import {
  GOLDEN_TARGET_QUALIFIED_INVITES,
  countCompletedReferrals,
  hasUnlockedGoldenCoupon,
} from "@/lib/golden-coupon";
import { SITE_URL } from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

export {
  GOLDEN_TARGET_QUALIFIED_INVITES,
  countCompletedReferrals,
  hasUnlockedGoldenCoupon,
};

export const REFERRAL_REQUIRED_DAYS = 5;
export const REFERRAL_REQUIRED_MINUTES = 600;
export const REFERRAL_REWARD_DAYS = 30;
export const REFERRAL_UPDATED_EVENT = "studytracker-referral-updated";
export const PENDING_REFERRAL_STORAGE_KEY = "studytracker_pending_referral_code_v1";

const PENDING_REFERRAL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ReferralRecord {
  id: string;
  referrer_id: string;
  referee_id: string;
  status: "pending" | "completed";
  active_days_count: number;
  total_study_minutes: number;
  invitee_reward_granted: boolean;
  referrer_reward_granted: boolean;
  created_at: string;
  completed_at: string | null;
  partner_username: string | null;
}

export interface ReferralSummary {
  referral_code: string;
  referred_by_user_id: string | null;
  invitee_reward_claimed: boolean;
  referrer_reward_claimed: boolean;
  free_trial_claimed: boolean;
  free_trial_started_at: string | null;
  premium_expires_at: string | null;
  account_created_at: string | null;
  can_redeem_code: boolean;
  redeem_window_ends_at: string | null;
  invitee_referral: ReferralRecord | null;
  referrer_referrals: ReferralRecord[];
}

export interface ReferralLookupResult {
  valid: boolean;
  code?: string;
  referrerUsername?: string | null;
  schemaMissing?: boolean;
}

export interface RedeemReferralResult {
  ok: boolean;
  referrerUsername?: string | null;
  error?: string;
  schemaMissing?: boolean;
}

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function buildInviteUrl(code: string): string {
  const clean = normalizeReferralCode(code);
  return `${SITE_URL}/invite/${encodeURIComponent(clean)}`;
}

export function savePendingReferralCode(rawCode: string): void {
  if (typeof window === "undefined") return;
  const code = normalizeReferralCode(rawCode);
  if (!/^[A-Z0-9-]{4,24}$/.test(code)) return;

  try {
    localStorage.setItem(
      PENDING_REFERRAL_STORAGE_KEY,
      JSON.stringify({ code, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readPendingReferralCode(): string | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: unknown; savedAt?: unknown };
    if (
      typeof parsed.code !== "string" ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > PENDING_REFERRAL_MAX_AGE_MS
    ) {
      localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
      return null;
    }

    const code = normalizeReferralCode(parsed.code);
    return /^[A-Z0-9-]{4,24}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function formatStudyHoursProgress(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Number(totalMinutes) || 0);
  const hours = Math.min(REFERRAL_REQUIRED_MINUTES / 60, safeMinutes / 60);
  if (hours >= 10) return "10";
  if (Number.isInteger(hours)) return String(hours);
  return hours.toFixed(1).replace(/\.0$/, "");
}

export function dispatchReferralUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REFERRAL_UPDATED_EVENT));
}

export function isReferralSchemaMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("42883") ||
    lower.includes("42p01")
  );
}

export async function lookupReferralCode(
  rawCode: string
): Promise<ReferralLookupResult> {
  const code = normalizeReferralCode(rawCode);
  if (!/^[A-Z0-9-]{4,24}$/.test(code)) {
    return { valid: false };
  }

  try {
    const { data, error } = await supabase.rpc("lookup_referral_code", {
      p_code: code,
    });

    if (error) {
      return {
        valid: false,
        schemaMissing: isReferralSchemaMissingError(error.message),
      };
    }

    const payload = data as {
      valid?: boolean;
      code?: string;
      referrer_username?: string | null;
    } | null;

    if (!payload?.valid) {
      return { valid: false };
    }

    return {
      valid: true,
      code: payload.code || code,
      referrerUsername: payload.referrer_username ?? null,
    };
  } catch {
    return { valid: false };
  }
}

export async function loadReferralSummary(): Promise<{
  data: ReferralSummary | null;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("get_my_referral_summary");
    if (error) {
      return {
        data: null,
        schemaMissing: isReferralSchemaMissingError(error.message),
        error: error.message,
      };
    }

    const payload = data as (Partial<ReferralSummary> & { error?: string }) | null;
    if (!payload || payload.error || typeof payload.referral_code !== "string") {
      return {
        data: null,
        error: payload?.error || "Unable to load referral details.",
      };
    }

    return {
      data: {
        referral_code: payload.referral_code,
        referred_by_user_id: payload.referred_by_user_id ?? null,
        invitee_reward_claimed: Boolean(payload.invitee_reward_claimed),
        referrer_reward_claimed: Boolean(payload.referrer_reward_claimed),
        free_trial_claimed: Boolean(payload.free_trial_claimed),
        free_trial_started_at: payload.free_trial_started_at ?? null,
        premium_expires_at: payload.premium_expires_at ?? null,
        account_created_at: payload.account_created_at ?? null,
        can_redeem_code: Boolean(payload.can_redeem_code),
        redeem_window_ends_at: payload.redeem_window_ends_at ?? null,
        invitee_referral: payload.invitee_referral ?? null,
        referrer_referrals: Array.isArray(payload.referrer_referrals)
          ? payload.referrer_referrals
          : [],
      },
    };
  } catch {
    return {
      data: null,
      error: "Network error while loading referrals.",
    };
  }
}

export async function redeemReferralCode(
  rawCode: string
): Promise<RedeemReferralResult> {
  const code = normalizeReferralCode(rawCode);
  if (!/^[A-Z0-9-]{4,24}$/.test(code)) {
    return {
      ok: false,
      error: "Please enter a valid referral code.",
    };
  }

  try {
    const { data, error } = await supabase.rpc("redeem_referral_code", {
      p_code: code,
    });

    if (error) {
      return {
        ok: false,
        schemaMissing: isReferralSchemaMissingError(error.message),
        error: error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      error?: string;
      referrer_username?: string | null;
    } | null;

    if (!payload?.ok) {
      return {
        ok: false,
        error: payload?.error || "Could not apply referral code.",
      };
    }

    return {
      ok: true,
      referrerUsername: payload.referrer_username ?? null,
    };
  } catch {
    return {
      ok: false,
      error: "Network error while applying referral code.",
    };
  }
}

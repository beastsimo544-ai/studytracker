import { supabase } from "@/lib/supabase";

export interface PromoCodeRow {
  code: string;
  duration_days: number | null;
  is_lifetime: boolean;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  active: boolean;
  note: string | null;
  created_at: string;
}

export interface RedeemPromoResult {
  ok: boolean;
  code?: string;
  isLifetime?: boolean;
  durationDays?: number | null;
  premiumExpiresAt?: string | null;
  error?: string;
  schemaMissing?: boolean;
}

export interface AdminGiftResult {
  ok: boolean;
  userId?: string;
  username?: string | null;
  email?: string | null;
  isLifetime?: boolean;
  durationDays?: number | null;
  premiumExpiresAt?: string | null;
  error?: string;
  schemaMissing?: boolean;
}

function isRpcMissing(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("42883")
  );
}

export async function redeemGiftPromoCode(
  rawCode: string
): Promise<RedeemPromoResult> {
  try {
    const { data, error } = await supabase.rpc("redeem_promo_code", {
      p_code: rawCode.trim(),
    });

    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: isRpcMissing(error.message)
          ? "Gift code system not enabled yet — run the Supabase migration first."
          : error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      code?: string;
      is_lifetime?: boolean;
      duration_days?: number | null;
      premium_expires_at?: string | null;
      error?: string;
    } | null;

    if (!payload?.ok) {
      return {
        ok: false,
        error: payload?.error || "Could not redeem gift code.",
      };
    }

    return {
      ok: true,
      code: payload.code,
      isLifetime: Boolean(payload.is_lifetime),
      durationDays: payload.duration_days ?? null,
      premiumExpiresAt: payload.premium_expires_at ?? null,
    };
  } catch {
    return { ok: false, error: "Network error while checking gift code." };
  }
}

export async function adminListPromoCodes(): Promise<{
  ok: boolean;
  codes: PromoCodeRow[];
  error?: string;
  schemaMissing?: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc("admin_list_promo_codes");
    if (error) {
      return {
        ok: false,
        codes: [],
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      codes?: PromoCodeRow[];
      error?: string;
    } | null;
    if (!payload?.ok) {
      return {
        ok: false,
        codes: [],
        error: payload?.error || "Could not load promo codes.",
      };
    }
    return {
      ok: true,
      codes: Array.isArray(payload.codes) ? payload.codes : [],
    };
  } catch {
    return { ok: false, codes: [], error: "Network error." };
  }
}

export async function adminCreatePromoCode(options: {
  code?: string;
  durationDays?: number;
  isLifetime?: boolean;
  maxUses?: number;
  expiresInDays?: number | null;
  note?: string;
}): Promise<{
  ok: boolean;
  promo?: PromoCodeRow;
  error?: string;
  schemaMissing?: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc("admin_create_promo_code", {
      p_code: options.code?.trim() || null,
      p_duration_days: options.isLifetime ? 30 : options.durationDays ?? 30,
      p_is_lifetime: Boolean(options.isLifetime),
      p_max_uses: options.maxUses ?? 1,
      p_expires_in_days: options.expiresInDays ?? null,
      p_note: options.note?.trim() || null,
    });

    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      promo?: PromoCodeRow;
      error?: string;
    } | null;

    if (!payload?.ok || !payload.promo) {
      return {
        ok: false,
        error: payload?.error || "Could not create promo code.",
      };
    }

    return { ok: true, promo: payload.promo };
  } catch {
    return { ok: false, error: "Network error while creating promo code." };
  }
}

export async function adminTogglePromoCode(
  code: string,
  active: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc("admin_toggle_promo_code", {
      p_code: code,
      p_active: active,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    const payload = data as { ok?: boolean; error?: string } | null;
    if (!payload?.ok) {
      return { ok: false, error: payload?.error || "Could not update code." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error." };
  }
}

export async function adminGiftProToUser(
  identifier: string,
  durationDays: number,
  isLifetime: boolean
): Promise<AdminGiftResult> {
  try {
    const { data, error } = await supabase.rpc("admin_gift_pro_to_user", {
      p_identifier: identifier.trim(),
      p_duration_days: durationDays,
      p_is_lifetime: isLifetime,
    });

    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      user_id?: string;
      username?: string | null;
      email?: string | null;
      is_lifetime?: boolean;
      duration_days?: number | null;
      premium_expires_at?: string | null;
      error?: string;
    } | null;

    if (!payload?.ok) {
      return {
        ok: false,
        error: payload?.error || "Could not gift Pro to user.",
      };
    }

    return {
      ok: true,
      userId: payload.user_id,
      username: payload.username ?? null,
      email: payload.email ?? null,
      isLifetime: Boolean(payload.is_lifetime),
      durationDays: payload.duration_days ?? null,
      premiumExpiresAt: payload.premium_expires_at ?? null,
    };
  } catch {
    return { ok: false, error: "Network error while gifting Pro." };
  }
}

export interface AdminUserDirectoryRow {
  user_id: string;
  username: string;
  avatar_url: string | null;
  country_code: string | null;
  plan: string | null;
  is_comped: boolean | null;
  premium_expires_at: string | null;
  studying_subject: string | null;
  studying_started_at: string | null;
  total_study_seconds: number;
  sessions_count?: number;
  last_session_at?: string | null;
  friends_count?: number;
  sent_requests_count?: number;
  received_requests_count?: number;
}

export async function adminListAllUsers(
  search = "",
  limit = 150
): Promise<{
  ok: boolean;
  users: AdminUserDirectoryRow[];
  error?: string;
  schemaMissing?: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc("admin_list_all_users", {
      p_search: search.trim(),
      p_limit: limit,
    });
    if (error) {
      return {
        ok: false,
        users: [],
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      users?: AdminUserDirectoryRow[];
      error?: string;
    } | null;
    if (!payload?.ok) {
      return {
        ok: false,
        users: [],
        error: payload?.error || "Could not load users directory.",
      };
    }
    return {
      ok: true,
      users: Array.isArray(payload.users) ? payload.users : [],
    };
  } catch {
    return { ok: false, users: [], error: "Network error." };
  }
}

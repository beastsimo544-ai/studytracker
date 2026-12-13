import { supabase } from "@/lib/supabase";

export interface GlobalRankEntry {
  rank: number;
  user_id: string;
  username: string;
  has_custom_username: boolean;
  avatar_url: string | null;
  country_code?: string | null;
  profile_effect: string | null;
  champion_quote?: string | null;
  is_pro?: boolean;
  today_seconds: number;
  sessions_count: number;
  top_subject: string | null;
  studying_subject: string | null;
  studying_started_at: string | null;
  is_self: boolean;
  next_rank_seconds?: number | null;
}

export interface GlobalDailyLeaderboardData {
  day_start_utc: string;
  day_offset?: number;
  total_users: number;
  active_today_count: number;
  total_global_seconds: number;
  my_rank: GlobalRankEntry | null;
  entries: GlobalRankEntry[];
}

export function isGlobalRankSchemaMissing(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("get_global_daily_leaderboard") &&
    (lower.includes("could not find") ||
      lower.includes("does not exist") ||
      lower.includes("schema cache") ||
      lower.includes("pgrst202") ||
      lower.includes("42883"))
  );
}

export async function loadGlobalDailyLeaderboard(
  limit = 100,
  dayOffset = 0
): Promise<{
  data: GlobalDailyLeaderboardData | null;
  schemaMissing?: boolean;
  pastDaysMigrationPending?: boolean;
  error?: string;
}> {
  const safeOffset = Math.max(0, Math.min(89, Math.floor(dayOffset) || 0));
  const tzOffsetMinutes =
    typeof window !== "undefined" ? -new Date().getTimezoneOffset() : 0;

  try {
    let { data, error } = await supabase.rpc("get_global_daily_leaderboard", {
      p_limit: limit,
      p_day_offset: safeOffset,
      p_tz_offset_minutes: tzOffsetMinutes,
    });

    if (error && isGlobalRankSchemaMissing(error.message)) {
      const legacy = await supabase.rpc(
        "get_global_daily_leaderboard",
        safeOffset === 0
          ? { p_limit: limit }
          : { p_limit: limit, p_day_offset: safeOffset }
      );
      data = legacy.data;
      error = legacy.error;
    }

    if (error) {
      const missingFn = isGlobalRankSchemaMissing(error.message);
      return {
        data: null,
        schemaMissing: safeOffset === 0 ? missingFn : false,
        pastDaysMigrationPending: safeOffset > 0 && missingFn,
        error: error.message,
      };
    }

    const payload = data as
      | (Partial<GlobalDailyLeaderboardData> & { error?: string })
      | null;

    if (!payload || payload.error) {
      return {
        data: null,
        error: payload?.error || "Could not load Global Daily Rank.",
      };
    }

    return {
      data: {
        day_start_utc:
          typeof payload.day_start_utc === "string"
            ? payload.day_start_utc
            : new Date().toISOString(),
        day_offset:
          typeof payload.day_offset === "number"
            ? payload.day_offset
            : safeOffset,
        total_users: Number(payload.total_users) || 0,
        active_today_count: Number(payload.active_today_count) || 0,
        total_global_seconds: Number(payload.total_global_seconds) || 0,
        my_rank: payload.my_rank ?? null,
        entries: Array.isArray(payload.entries) ? payload.entries : [],
      },
    };
  } catch {
    return {
      data: null,
      error: "Network error while loading Global Daily Rank.",
    };
  }
}

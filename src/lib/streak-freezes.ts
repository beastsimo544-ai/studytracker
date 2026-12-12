import {
  computeStreaksWithFreezes,
  toLocalIsoDateKey,
} from "@/lib/streak-math";
import { supabase } from "@/lib/supabase";

export { computeStreaksWithFreezes, toLocalIsoDateKey };

export type StreakFreezeState = {
  dates: string[];
  usedThisMonth: number;
  remainingThisMonth: number;
  monthlyLimit: number;
  schemaMissing?: boolean;
};

const MONTHLY_FREEZE_LIMIT = 2;

function getLocalStorageKey(userId: string): string {
  return `studytracker_streak_freezes_${userId}`;
}

function readLocalFreezes(userId: string): StreakFreezeState {
  const currMonthPrefix = toLocalIsoDateKey(new Date()).slice(0, 7);
  if (typeof window === "undefined") {
    return {
      dates: [],
      usedThisMonth: 0,
      remainingThisMonth: MONTHLY_FREEZE_LIMIT,
      monthlyLimit: MONTHLY_FREEZE_LIMIT,
    };
  }
  try {
    const raw = localStorage.getItem(getLocalStorageKey(userId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const dates = Array.isArray(parsed)
      ? parsed.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : [];
    const usedThisMonth = dates.filter((d) => d.startsWith(currMonthPrefix)).length;
    return {
      dates,
      usedThisMonth,
      remainingThisMonth: Math.max(0, MONTHLY_FREEZE_LIMIT - usedThisMonth),
      monthlyLimit: MONTHLY_FREEZE_LIMIT,
    };
  } catch {
    return {
      dates: [],
      usedThisMonth: 0,
      remainingThisMonth: MONTHLY_FREEZE_LIMIT,
      monthlyLimit: MONTHLY_FREEZE_LIMIT,
    };
  }
}

function saveLocalFreezes(userId: string, dates: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getLocalStorageKey(userId), JSON.stringify(dates));
  } catch {
    // Ignore storage quota errors
  }
}

function isRpcMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("42883") ||
    lower.includes("streak_freezes")
  );
}

export async function loadStreakFreezes(
  userId: string
): Promise<StreakFreezeState> {
  try {
    const { data, error } = await supabase.rpc("get_my_streak_freezes");

    if (error) {
      const local = readLocalFreezes(userId);
      return {
        ...local,
        schemaMissing: isRpcMissingError(error.message),
      };
    }

    const payload = data as {
      ok?: boolean;
      dates?: unknown;
      used_this_month?: unknown;
      remaining_this_month?: unknown;
      monthly_limit?: unknown;
    } | null;

    if (!payload?.ok) {
      return readLocalFreezes(userId);
    }

    const dates = Array.isArray(payload.dates)
      ? payload.dates.filter((d): d is string => typeof d === "string")
      : [];
    const monthlyLimit = Number(payload.monthly_limit) || MONTHLY_FREEZE_LIMIT;
    const usedThisMonth = Number(payload.used_this_month) || 0;
    const remainingThisMonth =
      typeof payload.remaining_this_month === "number"
        ? payload.remaining_this_month
        : Math.max(0, monthlyLimit - usedThisMonth);

    saveLocalFreezes(userId, dates);

    return {
      dates,
      usedThisMonth,
      remainingThisMonth,
      monthlyLimit,
      schemaMissing: false,
    };
  } catch {
    return readLocalFreezes(userId);
  }
}

export async function activateStreakFreeze(
  userId: string,
  dateKey: string
): Promise<{
  ok: boolean;
  state?: StreakFreezeState;
  error?: string;
  schemaMissing?: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc("use_streak_freeze", {
      p_date: dateKey,
    });

    if (error) {
      if (isRpcMissingError(error.message)) {
        const current = readLocalFreezes(userId);
        const monthPrefix = dateKey.slice(0, 7);
        const usedInTargetMonth = current.dates.filter((d) =>
          d.startsWith(monthPrefix)
        ).length;
        if (current.dates.includes(dateKey)) {
          return { ok: true, state: { ...current, schemaMissing: true }, schemaMissing: true };
        }
        if (usedInTargetMonth >= MONTHLY_FREEZE_LIMIT) {
          return {
            ok: false,
            error: "You have used both Streak Freezes for this month (2/2).",
            schemaMissing: true,
          };
        }
        const nextDates = Array.from(new Set([dateKey, ...current.dates]));
        saveLocalFreezes(userId, nextDates);
        const currMonthPrefix = toLocalIsoDateKey(new Date()).slice(0, 7);
        const usedThisMonth = nextDates.filter((d) =>
          d.startsWith(currMonthPrefix)
        ).length;
        return {
          ok: true,
          schemaMissing: true,
          state: {
            dates: nextDates,
            usedThisMonth,
            remainingThisMonth: Math.max(0, MONTHLY_FREEZE_LIMIT - usedThisMonth),
            monthlyLimit: MONTHLY_FREEZE_LIMIT,
            schemaMissing: true,
          },
        };
      }
      return { ok: false, error: error.message };
    }

    const payload = data as {
      ok?: boolean;
      error?: string;
      dates?: unknown;
      used_this_month?: unknown;
      remaining_this_month?: unknown;
      monthly_limit?: unknown;
    } | null;

    if (!payload?.ok) {
      return {
        ok: false,
        error: payload?.error || "Could not activate Streak Freeze.",
      };
    }

    const dates = Array.isArray(payload.dates)
      ? payload.dates.filter((d): d is string => typeof d === "string")
      : [];
    const monthlyLimit = Number(payload.monthly_limit) || MONTHLY_FREEZE_LIMIT;
    const usedThisMonth = Number(payload.used_this_month) || 0;
    const remainingThisMonth =
      typeof payload.remaining_this_month === "number"
        ? payload.remaining_this_month
        : Math.max(0, monthlyLimit - usedThisMonth);

    saveLocalFreezes(userId, dates);

    return {
      ok: true,
      state: {
        dates,
        usedThisMonth,
        remainingThisMonth,
        monthlyLimit,
        schemaMissing: false,
      },
    };
  } catch {
    return { ok: false, error: "Network error while saving Streak Freeze." };
  }
}

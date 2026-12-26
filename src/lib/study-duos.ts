import { supabase } from "@/lib/supabase";

export type StudyDuoRow = {
  id: number;
  user_a: string;
  user_b: string;
  requested_by: string;
  status: "pending" | "active";
  daily_min_minutes: number;
  created_at: string;
  accepted_at: string | null;
};

export type DuoStreakStats = {
  sharedStreak: number;
  myTodaySeconds: number;
  partnerTodaySeconds: number;
  myHitToday: boolean;
  partnerHitToday: boolean;
  bothHitToday: boolean;
};

export function orderPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function toLocalKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isSchemaMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("study_duos") ||
    msg.includes("does not exist")
  );
}

export function computeDuoSharedStreak(
  mySessions: Array<{ duration: number; created_at: string }>,
  partnerSessions: Array<{ duration: number; created_at: string }>,
  minMinutes: number
): DuoStreakStats {
  const minSeconds = Math.max(60, minMinutes * 60);
  const myByDay: Record<string, number> = {};
  const partnerByDay: Record<string, number> = {};

  for (const s of mySessions) {
    if (s.duration <= 0) continue;
    const key = toLocalKey(new Date(s.created_at));
    myByDay[key] = (myByDay[key] || 0) + s.duration;
  }
  for (const s of partnerSessions) {
    if (s.duration <= 0) continue;
    const key = toLocalKey(new Date(s.created_at));
    partnerByDay[key] = (partnerByDay[key] || 0) + s.duration;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = toLocalKey(today);

  const myTodaySeconds = myByDay[todayKey] || 0;
  const partnerTodaySeconds = partnerByDay[todayKey] || 0;
  const myHitToday = myTodaySeconds >= minSeconds;
  const partnerHitToday = partnerTodaySeconds >= minSeconds;
  const bothHitToday = myHitToday && partnerHitToday;

  const checkDate = new Date(today);
  if (!bothHitToday) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  let sharedStreak = 0;
  for (let i = 0; i < 365; i += 1) {
    const key = toLocalKey(checkDate);
    if (
      (myByDay[key] || 0) >= minSeconds &&
      (partnerByDay[key] || 0) >= minSeconds
    ) {
      sharedStreak += 1;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return {
    sharedStreak,
    myTodaySeconds,
    partnerTodaySeconds,
    myHitToday,
    partnerHitToday,
    bothHitToday,
  };
}

export async function fetchUserStudyDuos(userId: string): Promise<{
  ok: boolean;
  duos: StudyDuoRow[];
  setupRequired?: boolean;
  error?: string;
}> {
  const { data, error } = await supabase
    .from("study_duos")
    .select(
      "id, user_a, user_b, requested_by, status, daily_min_minutes, created_at, accepted_at"
    )
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) {
    if (isSchemaMissingError(error)) {
      return { ok: false, duos: [], setupRequired: true };
    }
    return { ok: false, duos: [], error: error.message };
  }

  return { ok: true, duos: (data || []) as StudyDuoRow[] };
}

export async function requestStudyDuo(
  userId: string,
  friendId: string,
  dailyMinMinutes = 30
): Promise<{
  ok: boolean;
  duo?: StudyDuoRow;
  setupRequired?: boolean;
  error?: string;
}> {
  const [userA, userB] = orderPair(userId, friendId);
  const clampedMin = Math.max(5, Math.min(600, Math.round(dailyMinMinutes)));

  const { data, error } = await supabase
    .from("study_duos")
    .insert({
      user_a: userA,
      user_b: userB,
      requested_by: userId,
      status: "pending",
      daily_min_minutes: clampedMin,
    })
    .select(
      "id, user_a, user_b, requested_by, status, daily_min_minutes, created_at, accepted_at"
    )
    .single();

  if (error) {
    if (isSchemaMissingError(error)) {
      return {
        ok: false,
        setupRequired: true,
        error: "Run 20261212_study_duos.sql in Supabase first.",
      };
    }
    return { ok: false, error: error.message };
  }

  return { ok: true, duo: data as StudyDuoRow };
}

export async function acceptStudyDuo(
  duoId: number
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("study_duos")
    .update({ status: "active", accepted_at: new Date().toISOString() })
    .eq("id", duoId);

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function removeStudyDuo(
  duoId: number
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from("study_duos").delete().eq("id", duoId);
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

const STREAK_RESCUE_STORAGE_PREFIX = "studytracker_duo_rescue_v1_";

export function getStreakRescueMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function canUseMonthlyStreakRescue(
  userId: string,
  partnerId: string,
  now = new Date()
): boolean {
  if (typeof window === "undefined" || !userId || !partnerId) return true;
  try {
    const key = `${STREAK_RESCUE_STORAGE_PREFIX}${userId}_${partnerId}`;
    const lastUsedMonth = window.localStorage.getItem(key);
    return lastUsedMonth !== getStreakRescueMonthKey(now);
  } catch {
    return true;
  }
}

export function recordMonthlyStreakRescue(
  userId: string,
  partnerId: string,
  now = new Date()
): void {
  if (typeof window === "undefined" || !userId || !partnerId) return;
  try {
    const key = `${STREAK_RESCUE_STORAGE_PREFIX}${userId}_${partnerId}`;
    window.localStorage.setItem(key, getStreakRescueMonthKey(now));
  } catch {
    // Ignore storage quota errors
  }
}

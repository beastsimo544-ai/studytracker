import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type WeeklyPledge = {
  weekKey: string;
  targetHours: number;
  createdAt: string;
};

export function getCurrentWeekKey(date: Date = new Date()): string {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  const diffToMonday = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - diffToMonday);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, "0");
  const d = String(copy.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getKey(userId: string | null): string {
  return `studytracker_weekly_pledge_v1_${userId || "guest"}`;
}

export function loadWeeklyPledge(userId: string | null): WeeklyPledge | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WeeklyPledge>;
    const currentWeek = getCurrentWeekKey();
    if (
      parsed &&
      parsed.weekKey === currentWeek &&
      typeof parsed.targetHours === "number" &&
      parsed.targetHours > 0
    ) {
      return {
        weekKey: parsed.weekKey,
        targetHours: parsed.targetHours,
        createdAt: parsed.createdAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveWeeklyPledge(
  userId: string | null,
  targetHours: number
): WeeklyPledge | null {
  if (typeof window === "undefined") return null;
  const safeHours = Math.max(1, Math.min(120, Math.round(targetHours)));
  const pledge: WeeklyPledge = {
    weekKey: getCurrentWeekKey(),
    targetHours: safeHours,
    createdAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(getKey(userId), JSON.stringify(pledge));
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore quota errors
  }
  return pledge;
}

export function clearWeeklyPledge(userId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getKey(userId));
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage errors
  }
}

export type WeekdayGoalSchedule = {
  enabled: boolean;
  weekdayMinutes: number;
  weekendMinutes: number;
};

export const WEEKDAY_GOALS_UPDATED_EVENT = "studytracker-weekday-goals-updated";

export const DEFAULT_WEEKDAY_GOAL_SCHEDULE: WeekdayGoalSchedule = {
  enabled: false,
  weekdayMinutes: 180,
  weekendMinutes: 300,
};

function getKey(userId: string | null): string {
  return `studytracker_weekday_goals_v1_${userId || "guest"}`;
}

export function loadWeekdayGoalSchedule(
  userId: string | null
): WeekdayGoalSchedule {
  if (typeof window === "undefined") return { ...DEFAULT_WEEKDAY_GOAL_SCHEDULE };
  try {
    const raw = window.localStorage.getItem(getKey(userId));
    if (!raw) return { ...DEFAULT_WEEKDAY_GOAL_SCHEDULE };
    const parsed = JSON.parse(raw) as Partial<WeekdayGoalSchedule>;
    return {
      enabled: Boolean(parsed.enabled),
      weekdayMinutes:
        typeof parsed.weekdayMinutes === "number" &&
        Number.isFinite(parsed.weekdayMinutes)
          ? Math.max(15, Math.min(1440, Math.round(parsed.weekdayMinutes)))
          : DEFAULT_WEEKDAY_GOAL_SCHEDULE.weekdayMinutes,
      weekendMinutes:
        typeof parsed.weekendMinutes === "number" &&
        Number.isFinite(parsed.weekendMinutes)
          ? Math.max(15, Math.min(1440, Math.round(parsed.weekendMinutes)))
          : DEFAULT_WEEKDAY_GOAL_SCHEDULE.weekendMinutes,
    };
  } catch {
    return { ...DEFAULT_WEEKDAY_GOAL_SCHEDULE };
  }
}

export function saveWeekdayGoalSchedule(
  userId: string | null,
  schedule: WeekdayGoalSchedule
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getKey(userId), JSON.stringify(schedule));
    window.dispatchEvent(new CustomEvent(WEEKDAY_GOALS_UPDATED_EVENT));
    if (userId) {
      window.dispatchEvent(
        new CustomEvent("studytracker-local-pref-changed", {
          detail: { userId },
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveDailyGoalForDate(
  date: Date,
  fallbackMinutes: number,
  schedule?: WeekdayGoalSchedule | null
): number {
  if (!schedule || !schedule.enabled) return fallbackMinutes;
  const day = date.getDay();
  const isWeekend = day === 0 || day === 6;
  return isWeekend ? schedule.weekendMinutes : schedule.weekdayMinutes;
}

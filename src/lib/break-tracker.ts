export const BREAK_LOGS_UPDATED_EVENT = "studytracker-break-logs-updated";
export const LIVE_BREAK_STATUS_TOKEN = "__BREAK__";

export function isLiveBreakStatus(subject: string | null | undefined): boolean {
  return (subject || "").trim() === LIVE_BREAK_STATUS_TOKEN;
}

export type DailyBreakMap = Record<string, number>;

export type ActiveBreakState = {
  startedAtMs: number;
  autoResumeStudy: boolean;
};

const BREAK_LOGS_STORAGE_PREFIX = "studytracker_break_logs_v1_";
const ACTIVE_BREAK_STORAGE_PREFIX = "studytracker_active_break_v1_";
const MAX_STORED_DAYS = 60;
const MAX_ACTIVE_BREAK_AGE_MS = 8 * 60 * 60 * 1000;

export function toBreakDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function pruneBreakMap(
  map: DailyBreakMap,
  maxDays: number = MAX_STORED_DAYS
): DailyBreakMap {
  const entries = Object.entries(map)
    .filter(
      ([key, val]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        typeof val === "number" &&
        Number.isFinite(val) &&
        val > 0
    )
    .sort(([a], [b]) => a.localeCompare(b));

  const trimmed = entries.slice(-Math.max(1, Math.round(maxDays)));
  const clean: DailyBreakMap = {};
  for (const [key, secs] of trimmed) {
    clean[key] = Math.round(secs);
  }
  return clean;
}

function getBreakLogsKey(userId: string | null): string {
  return `${BREAK_LOGS_STORAGE_PREFIX}${userId || "guest"}`;
}

function getActiveBreakKey(userId: string | null): string {
  return `${ACTIVE_BREAK_STORAGE_PREFIX}${userId || "guest"}`;
}

export function loadDailyBreakMap(userId: string | null): DailyBreakMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getBreakLogsKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return pruneBreakMap(parsed as DailyBreakMap);
  } catch {
    return {};
  }
}

export function recordBreakSeconds(
  userId: string | null,
  seconds: number,
  date: Date = new Date()
): DailyBreakMap {
  const safeSeconds = Math.round(seconds);
  const current = loadDailyBreakMap(userId);
  if (!Number.isFinite(safeSeconds) || safeSeconds < 5) {
    return current;
  }

  const key = toBreakDateKey(date);
  const updated = pruneBreakMap({
    ...current,
    [key]: (current[key] || 0) + safeSeconds,
  });

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        getBreakLogsKey(userId),
        JSON.stringify(updated)
      );
      window.dispatchEvent(new CustomEvent(BREAK_LOGS_UPDATED_EVENT));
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

  return updated;
}

export function getBreakSummary(
  map: DailyBreakMap,
  referenceNow: Date = new Date()
): {
  todaySeconds: number;
  weekSeconds: number;
  monthSeconds: number;
  totalSeconds: number;
} {
  const todayKey = toBreakDateKey(referenceNow);
  const monthPrefix = todayKey.slice(0, 7);

  // Monday-start current week matching Dashboard
  const weekStart = new Date(referenceNow);
  const dayOfWeek = referenceNow.getDay();
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  weekStart.setDate(referenceNow.getDate() - daysSinceMonday);
  weekStart.setHours(0, 0, 0, 0);

  const weekKeys = new Set<string>();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    weekKeys.add(toBreakDateKey(d));
  }

  let todaySeconds = 0;
  let weekSeconds = 0;
  let monthSeconds = 0;
  let totalSeconds = 0;

  for (const [key, secs] of Object.entries(map)) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
      typeof secs !== "number" ||
      !Number.isFinite(secs) ||
      secs <= 0
    ) {
      continue;
    }
    const clean = Math.round(secs);
    totalSeconds += clean;
    if (key === todayKey) {
      todaySeconds += clean;
    }
    if (weekKeys.has(key)) {
      weekSeconds += clean;
    }
    if (key.startsWith(monthPrefix)) {
      monthSeconds += clean;
    }
  }

  return {
    todaySeconds,
    weekSeconds,
    monthSeconds,
    totalSeconds,
  };
}

export function loadActiveBreak(
  userId: string | null
): ActiveBreakState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getActiveBreakKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveBreakState>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.startedAtMs !== "number" ||
      !Number.isFinite(parsed.startedAtMs)
    ) {
      return null;
    }
    const age = Date.now() - parsed.startedAtMs;
    if (age < 0 || age > MAX_ACTIVE_BREAK_AGE_MS) {
      window.localStorage.removeItem(getActiveBreakKey(userId));
      return null;
    }
    return {
      startedAtMs: parsed.startedAtMs,
      autoResumeStudy: Boolean(parsed.autoResumeStudy),
    };
  } catch {
    return null;
  }
}

export function saveActiveBreak(
  userId: string | null,
  state: ActiveBreakState | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!state) {
      window.localStorage.removeItem(getActiveBreakKey(userId));
    } else {
      window.localStorage.setItem(
        getActiveBreakKey(userId),
        JSON.stringify(state)
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

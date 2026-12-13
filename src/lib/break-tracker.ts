import {
  getStudyDayDate,
  toCalendarDateKey,
  toStudyDayKey,
} from "./study-day.ts";

export const BREAK_LOGS_UPDATED_EVENT = "studytracker-break-logs-updated";
export const LIVE_BREAK_STATUS_TOKEN = "__BREAK__";

export type BreakTypeId =
  | "rest"
  | "toilet"
  | "meal"
  | "water"
  | "walk"
  | "custom";

export const BREAK_TYPE_PRESETS: Array<{
  id: Exclude<BreakTypeId, "custom">;
  emoji: string;
  label: string;
  shortLabel: string;
}> = [
  { id: "rest", emoji: "🛋️", label: "Rest Break", shortLabel: "Rest" },
  { id: "toilet", emoji: "🚻", label: "Toilet Break", shortLabel: "Toilet" },
  { id: "meal", emoji: "🍽️", label: "Meal / Snack", shortLabel: "Meal" },
  { id: "water", emoji: "💧", label: "Water / Coffee", shortLabel: "Water" },
  { id: "walk", emoji: "🚶", label: "Walk / Stretch", shortLabel: "Walk" },
];

export function isLiveBreakStatus(subject: string | null | undefined): boolean {
  const trimmed = (subject || "").trim();
  return (
    trimmed === LIVE_BREAK_STATUS_TOKEN ||
    trimmed.startsWith(`${LIVE_BREAK_STATUS_TOKEN}:`)
  );
}

export function encodeLiveBreakStatus(
  type?: BreakTypeId | null,
  customLabel?: string | null
): string {
  if (type === "custom") {
    const cleaned = (customLabel || "")
      .replace(/:/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 24);
    if (cleaned) {
      return `${LIVE_BREAK_STATUS_TOKEN}:custom:${cleaned}`;
    }
    return LIVE_BREAK_STATUS_TOKEN;
  }
  const preset = BREAK_TYPE_PRESETS.find((p) => p.id === type);
  return preset
    ? `${LIVE_BREAK_STATUS_TOKEN}:${preset.id}`
    : LIVE_BREAK_STATUS_TOKEN;
}

export function parseLiveBreakStatus(subject: string | null | undefined): {
  isBreak: boolean;
  type: BreakTypeId;
  emoji: string;
  label: string;
  shortLabel: string;
  customLabel: string | null;
} {
  const trimmed = (subject || "").trim();
  if (!isLiveBreakStatus(trimmed)) {
    return {
      isBreak: false,
      type: "rest",
      emoji: "☕",
      label: "On Break",
      shortLabel: "On Break",
      customLabel: null,
    };
  }
  if (trimmed === LIVE_BREAK_STATUS_TOKEN) {
    return {
      isBreak: true,
      type: "rest",
      emoji: "☕",
      label: "On Break",
      shortLabel: "On Break",
      customLabel: null,
    };
  }
  const restPart = trimmed.slice(LIVE_BREAK_STATUS_TOKEN.length + 1);
  if (restPart.startsWith("custom:")) {
    const custom = restPart.slice("custom:".length).trim().slice(0, 24);
    if (custom) {
      return {
        isBreak: true,
        type: "custom",
        emoji: "☕",
        label: custom,
        shortLabel: custom,
        customLabel: custom,
      };
    }
  }
  const preset = BREAK_TYPE_PRESETS.find((p) => p.id === restPart);
  if (preset) {
    return {
      isBreak: true,
      type: preset.id,
      emoji: preset.emoji,
      label: preset.label,
      shortLabel: preset.shortLabel,
      customLabel: null,
    };
  }
  return {
    isBreak: true,
    type: "rest",
    emoji: "☕",
    label: "On Break",
    shortLabel: "On Break",
    customLabel: null,
  };
}

export type DailyBreakMap = Record<string, number>;
export type DailyBreakTypeMap = Record<string, Record<string, number>>;

export type ActiveBreakState = {
  startedAtMs: number;
  autoResumeStudy: boolean;
  breakType?: BreakTypeId;
  customLabel?: string | null;
};

const BREAK_LOGS_STORAGE_PREFIX = "studytracker_break_logs_v1_";
const BREAK_TYPES_STORAGE_PREFIX = "studytracker_break_types_v1_";
const ACTIVE_BREAK_STORAGE_PREFIX = "studytracker_active_break_v1_";
const MAX_STORED_DAYS = 60;
const MAX_ACTIVE_BREAK_AGE_MS = 8 * 60 * 60 * 1000;

export function toBreakDateKey(date: Date = new Date()): string {
  return toStudyDayKey(date);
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

function getBreakTypesKey(userId: string | null): string {
  return `${BREAK_TYPES_STORAGE_PREFIX}${userId || "guest"}`;
}

function getActiveBreakKey(userId: string | null): string {
  return `${ACTIVE_BREAK_STORAGE_PREFIX}${userId || "guest"}`;
}

export function loadDailyBreakTypeMap(
  userId: string | null
): DailyBreakTypeMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getBreakTypesKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: DailyBreakTypeMap = {};
    const sortedKeys = Object.keys(parsed as Record<string, unknown>)
      .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .sort()
      .slice(-30);
    for (const dayKey of sortedKeys) {
      const dayVal = (parsed as Record<string, unknown>)[dayKey];
      if (!dayVal || typeof dayVal !== "object" || Array.isArray(dayVal)) {
        continue;
      }
      const bucket: Record<string, number> = {};
      for (const [labelKey, secs] of Object.entries(
        dayVal as Record<string, unknown>
      )) {
        if (
          typeof secs === "number" &&
          Number.isFinite(secs) &&
          secs > 0 &&
          labelKey.trim()
        ) {
          bucket[labelKey.trim().slice(0, 36)] = Math.round(secs);
        }
      }
      if (Object.keys(bucket).length > 0) {
        clean[dayKey] = bucket;
      }
    }
    return clean;
  } catch {
    return {};
  }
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
  date: Date = new Date(),
  breakMeta?: { breakType?: BreakTypeId; customLabel?: string | null }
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
      if (breakMeta?.breakType) {
        const typeKey =
          breakMeta.breakType === "custom" && breakMeta.customLabel?.trim()
            ? `custom:${breakMeta.customLabel.replace(/:/g, " ").trim().slice(0, 24)}`
            : breakMeta.breakType;
        const typeMap = loadDailyBreakTypeMap(userId);
        const dayBucket = { ...(typeMap[key] || {}) };
        dayBucket[typeKey] = (dayBucket[typeKey] || 0) + safeSeconds;
        const nextTypeMap: DailyBreakTypeMap = {
          ...typeMap,
          [key]: dayBucket,
        };
        const prunedKeys = Object.keys(nextTypeMap).sort().slice(-30);
        const finalTypeMap: DailyBreakTypeMap = {};
        for (const k of prunedKeys) {
          finalTypeMap[k] = nextTypeMap[k];
        }
        window.localStorage.setItem(
          getBreakTypesKey(userId),
          JSON.stringify(finalTypeMap)
        );
      }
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
  const studyToday = getStudyDayDate(referenceNow);
  const todayKey = toCalendarDateKey(studyToday);
  const monthPrefix = todayKey.slice(0, 7);

  // Monday-start current week matching Dashboard
  const weekStart = new Date(studyToday);
  const dayOfWeek = studyToday.getDay();
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  weekStart.setDate(studyToday.getDate() - daysSinceMonday);
  weekStart.setHours(0, 0, 0, 0);

  const weekKeys = new Set<string>();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    weekKeys.add(toCalendarDateKey(d));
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
      breakType:
        typeof parsed.breakType === "string"
          ? (parsed.breakType as BreakTypeId)
          : undefined,
      customLabel:
        typeof parsed.customLabel === "string" ? parsed.customLabel : null,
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

import {
  lookupSubjectSeconds,
  renameSubjectInRecord,
} from "./subject-matching.ts";

export const MANUAL_SUBJECT_GOALS_UPDATED_EVENT =
  "studytracker-manual-subject-goals-updated";

export const MANUAL_SUBJECT_GOALS_STORAGE_PREFIX =
  "studytracker_manual_subject_goals_v1_";

export type ManualSubjectGoalsMap = Record<string, number>;

export type ManualSubjectGoalItem = {
  subject: string;
  targetMinutes: number;
  targetSeconds: number;
  loggedTodaySeconds: number;
  progressPercent: number;
  isDoneToday: boolean;
};

export type ManualSubjectGoalProgress = {
  items: ManualSubjectGoalItem[];
  totalTargetMinutes: number;
  doneCount: number;
  totalCount: number;
};

const MAX_MINUTES_PER_SUBJECT = 1440;
const MAX_SUBJECT_NAME_CHARS = 80;

function getStorageKey(userId: string): string {
  return `${MANUAL_SUBJECT_GOALS_STORAGE_PREFIX}${userId}`;
}

export function sanitizeManualSubjectGoals(
  raw: unknown
): ManualSubjectGoalsMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const out: ManualSubjectGoalsMap = {};
  for (const [rawKey, rawValue] of Object.entries(
    raw as Record<string, unknown>
  )) {
    const subject = rawKey.trim().slice(0, MAX_SUBJECT_NAME_CHARS);
    if (!subject) continue;

    const num = Number(rawValue);
    if (!Number.isFinite(num)) continue;

    const clamped = Math.min(MAX_MINUTES_PER_SUBJECT, Math.round(num));
    if (clamped <= 0) continue;

    out[subject] = clamped;
  }

  return out;
}

export function computeManualSubjectGoalProgress(
  targets: ManualSubjectGoalsMap,
  todaySecondsBySubject: Record<string, number>
): ManualSubjectGoalProgress {
  const sanitized = sanitizeManualSubjectGoals(targets);
  const items: ManualSubjectGoalItem[] = [];
  let totalTargetMinutes = 0;
  let doneCount = 0;

  for (const [subject, targetMinutes] of Object.entries(sanitized)) {
    const targetSeconds = targetMinutes * 60;
    const rawLogged = lookupSubjectSeconds(todaySecondsBySubject, subject);
    const loggedTodaySeconds =
      Number.isFinite(rawLogged) && rawLogged > 0 ? Math.floor(rawLogged) : 0;
    const progressPercent =
      targetSeconds > 0
        ? Math.min(100, Math.round((loggedTodaySeconds / targetSeconds) * 100))
        : 0;
    const isDoneToday = loggedTodaySeconds >= targetSeconds;

    totalTargetMinutes += targetMinutes;
    if (isDoneToday) doneCount += 1;

    items.push({
      subject,
      targetMinutes,
      targetSeconds,
      loggedTodaySeconds,
      progressPercent,
      isDoneToday,
    });
  }

  items.sort(
    (a, b) =>
      b.targetMinutes - a.targetMinutes || a.subject.localeCompare(b.subject)
  );

  return {
    items,
    totalTargetMinutes,
    doneCount,
    totalCount: items.length,
  };
}

export function loadManualSubjectGoals(userId: string): ManualSubjectGoalsMap {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    return sanitizeManualSubjectGoals(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveManualSubjectGoals(
  userId: string,
  map: ManualSubjectGoalsMap
): ManualSubjectGoalsMap {
  const sanitized = sanitizeManualSubjectGoals(map);
  if (typeof window === "undefined" || !userId) return sanitized;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(sanitized)
    );
    window.dispatchEvent(
      new CustomEvent(MANUAL_SUBJECT_GOALS_UPDATED_EVENT, {
        detail: { userId, goals: sanitized },
      })
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota / private-mode errors
  }
  return sanitized;
}

export function setManualSubjectGoalMinutes(
  userId: string,
  subject: string,
  minutes: number
): ManualSubjectGoalsMap {
  const cleanSubject = subject.trim().slice(0, MAX_SUBJECT_NAME_CHARS);
  const current = loadManualSubjectGoals(userId);
  if (!cleanSubject) return current;

  const num = Number(minutes);
  const next: ManualSubjectGoalsMap = { ...current };
  if (!Number.isFinite(num) || Math.round(num) <= 0) {
    delete next[cleanSubject];
  } else {
    next[cleanSubject] = Math.min(MAX_MINUTES_PER_SUBJECT, Math.round(num));
  }
  return saveManualSubjectGoals(userId, next);
}

export function renameSubjectInManualGoals(
  userId: string,
  oldName: string,
  newName: string
): ManualSubjectGoalsMap {
  const current = loadManualSubjectGoals(userId);
  const cleanNew = newName.trim().slice(0, MAX_SUBJECT_NAME_CHARS);
  if (!cleanNew || Object.keys(current).length === 0) return current;
  const next = renameSubjectInRecord(
    current,
    oldName,
    cleanNew,
    (existing, incoming) => Math.min(MAX_MINUTES_PER_SUBJECT, existing + incoming)
  );
  return saveManualSubjectGoals(userId, next);
}

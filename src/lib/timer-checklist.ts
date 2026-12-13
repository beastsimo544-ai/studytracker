import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

const TIMER_CHECKLIST_PREFIX = "studytracker_timer_checklist_v1_";
export const TIMER_CHECKLIST_UPDATED_EVENT =
  "studytracker-timer-checklist-updated";

export type TimerChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type TimerChecklistMap = Record<string, TimerChecklistItem[]>;

const MAX_ITEMS_PER_SUBJECT = 8;
const MAX_SUBJECTS = 25;
const MAX_TEXT_CHARS = 100;

function getChecklistStorageKey(userId: string | null): string {
  return `${TIMER_CHECKLIST_PREFIX}${userId || "anon"}`;
}

function sanitizeChecklistMap(raw: unknown): TimerChecklistMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: TimerChecklistMap = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(
    0,
    MAX_SUBJECTS
  );

  for (const [subjectKey, list] of entries) {
    const cleanSubject = subjectKey.trim().slice(0, 80);
    if (!cleanSubject || !Array.isArray(list)) continue;

    const cleanItems: TimerChecklistItem[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Partial<TimerChecklistItem>;
      const id =
        typeof obj.id === "string" && obj.id.trim().length > 0
          ? obj.id.trim().slice(0, 48)
          : `${cleanItems.length}_${Date.now()}`;
      const text =
        typeof obj.text === "string"
          ? obj.text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_CHARS)
          : "";
      if (!text) continue;
      cleanItems.push({
        id,
        text,
        done: Boolean(obj.done),
      });
      if (cleanItems.length >= MAX_ITEMS_PER_SUBJECT) break;
    }

    if (cleanItems.length > 0) {
      result[cleanSubject] = cleanItems;
    }
  }

  return result;
}

export function loadTimerChecklistMap(
  userId: string | null
): TimerChecklistMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getChecklistStorageKey(userId));
    if (!raw) return {};
    return sanitizeChecklistMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveTimerChecklistMap(
  userId: string | null,
  map: TimerChecklistMap
): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = sanitizeChecklistMap(map);
    window.localStorage.setItem(
      getChecklistStorageKey(userId),
      JSON.stringify(cleaned)
    );
    window.dispatchEvent(new CustomEvent(TIMER_CHECKLIST_UPDATED_EVENT));
    if (userId) {
      notifyLocalPrefChanged(userId);
    }
  } catch {
    // Ignore storage quota errors
  }
}

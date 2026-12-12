import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type ScheduledReviewItem = {
  id: string;
  subject: string;
  topic: string;
  dueDateKey: string;
  intervalDays: number;
  createdAt: string;
  completedAt?: string | null;
};

export const REVIEW_QUEUE_UPDATED_EVENT = "studytracker-review-queue-updated";

function getStorageKey(userId: string | null): string {
  return `studytracker_review_queue_v1_${userId || "guest"}`;
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayLocalKey(): string {
  return toDateKey(new Date());
}

function addDaysToKey(baseDate: Date, days: number): string {
  const copy = new Date(baseDate);
  copy.setHours(12, 0, 0, 0);
  copy.setDate(copy.getDate() + Math.max(1, Math.round(days)));
  return toDateKey(copy);
}

function dispatchReviewUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REVIEW_QUEUE_UPDATED_EVENT));
}

export function loadReviewQueue(userId: string | null): ScheduledReviewItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ScheduledReviewItem =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as ScheduledReviewItem).id === "string" &&
          typeof (item as ScheduledReviewItem).subject === "string" &&
          typeof (item as ScheduledReviewItem).dueDateKey === "string"
      )
      .slice(-80);
  } catch {
    return [];
  }
}

function saveReviewQueue(
  userId: string | null,
  items: ScheduledReviewItem[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(items.slice(-80))
    );
    dispatchReviewUpdated();
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function getDueReviewItems(
  userId: string | null
): ScheduledReviewItem[] {
  const todayKey = getTodayLocalKey();
  return loadReviewQueue(userId)
    .filter((item) => !item.completedAt && item.dueDateKey <= todayKey)
    .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey));
}

export function scheduleReviewItem(
  userId: string | null,
  payload: { subject: string; topic: string; intervalDays: number }
): ScheduledReviewItem {
  const existing = loadReviewQueue(userId);
  const now = new Date();
  const safeInterval = Math.max(1, Math.min(90, Math.round(payload.intervalDays)));
  const item: ScheduledReviewItem = {
    id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    subject: payload.subject.trim().slice(0, 80) || "Study",
    topic: payload.topic.trim().slice(0, 120) || payload.subject.trim().slice(0, 80),
    dueDateKey: addDaysToKey(now, safeInterval),
    intervalDays: safeInterval,
    createdAt: now.toISOString(),
    completedAt: null,
  };
  saveReviewQueue(userId, [...existing, item]);
  return item;
}

export function completeReviewItem(
  userId: string | null,
  id: string
): ScheduledReviewItem[] {
  const nowIso = new Date().toISOString();
  const next = loadReviewQueue(userId).map((item) =>
    item.id === id ? { ...item, completedAt: nowIso } : item
  );
  saveReviewQueue(userId, next);
  return next;
}

export function snoozeReviewItem(
  userId: string | null,
  id: string,
  extraDays = 1
): ScheduledReviewItem[] {
  const nextDue = addDaysToKey(new Date(), extraDays);
  const next = loadReviewQueue(userId).map((item) =>
    item.id === id ? { ...item, dueDateKey: nextDue } : item
  );
  saveReviewQueue(userId, next);
  return next;
}

export function deleteReviewItem(
  userId: string | null,
  id: string
): ScheduledReviewItem[] {
  const next = loadReviewQueue(userId).filter((item) => item.id !== id);
  saveReviewQueue(userId, next);
  return next;
}

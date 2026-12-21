import { subjectsMatch } from "@/lib/subject-matching";
import { supabase } from "@/lib/supabase";

const OFFLINE_QUEUE_KEY = "studytracker_offline_sessions_v1";
export const OFFLINE_QUEUE_UPDATED_EVENT =
  "studytracker-offline-queue-updated";

export type QueuedStudySession = {
  localId: string;
  user_id: string;
  subject: string;
  duration: number;
  note: string | null;
  created_at: string;
  queuedAt: number;
};

function dispatchQueueUpdated(count: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OFFLINE_QUEUE_UPDATED_EVENT, { detail: { count } })
  );
}

export function loadOfflineSessionQueue(): QueuedStudySession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedStudySession =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as QueuedStudySession).localId === "string" &&
        typeof (item as QueuedStudySession).user_id === "string" &&
        typeof (item as QueuedStudySession).subject === "string" &&
        typeof (item as QueuedStudySession).duration === "number"
    );
  } catch {
    return [];
  }
}

function saveOfflineSessionQueue(queue: QueuedStudySession[]): void {
  if (typeof window === "undefined") return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    }
    dispatchQueueUpdated(queue.length);
  } catch {
    // Ignore storage quota errors
  }
}

export function getOfflineQueueCount(userId?: string | null): number {
  const queue = loadOfflineSessionQueue();
  if (!userId) return queue.length;
  return queue.filter((q) => q.user_id === userId).length;
}

export function renameSubjectInOfflineQueue(
  userId: string,
  oldName: string,
  newName: string
): number {
  const cleanNew = newName.trim();
  if (!userId || !cleanNew) return 0;
  const queue = loadOfflineSessionQueue();
  let updatedCount = 0;
  const next = queue.map((entry) => {
    if (
      entry.user_id === userId &&
      subjectsMatch(entry.subject, oldName) &&
      entry.subject !== cleanNew
    ) {
      updatedCount += 1;
      return { ...entry, subject: cleanNew };
    }
    return entry;
  });
  if (updatedCount > 0) {
    saveOfflineSessionQueue(next);
  }
  return updatedCount;
}

export function updateOfflineQueuedSessionNote(
  userId: string,
  createdAtIso: string,
  subject: string,
  note: string | null
): boolean {
  if (!userId || !createdAtIso) return false;
  const queue = loadOfflineSessionQueue();
  let updated = false;
  const next = queue.map((entry) => {
    if (
      !updated &&
      entry.user_id === userId &&
      entry.created_at === createdAtIso &&
      subjectsMatch(entry.subject, subject)
    ) {
      updated = true;
      return { ...entry, note };
    }
    return entry;
  });
  if (updated) {
    saveOfflineSessionQueue(next);
  }
  return updated;
}

export function enqueueOfflineSession(
  session: Omit<QueuedStudySession, "localId" | "queuedAt">
): QueuedStudySession {
  const entry: QueuedStudySession = {
    ...session,
    localId: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: Date.now(),
  };
  const queue = loadOfflineSessionQueue();
  const next = [...queue, entry].slice(-50);
  saveOfflineSessionQueue(next);
  return entry;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  const message =
    typeof err === "string"
      ? err
      : err && typeof err === "object" && "message" in err
        ? String((err as { message?: unknown }).message || "")
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("network request failed") ||
    lower.includes("timeout") ||
    lower.includes("err_internet_disconnected")
  );
}

let isFlushingQueue = false;

export async function flushOfflineSessionQueue(
  userId: string
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (typeof window === "undefined" || isFlushingQueue) {
    return { syncedCount: 0, remainingCount: getOfflineQueueCount(userId) };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { syncedCount: 0, remainingCount: getOfflineQueueCount(userId) };
  }

  const queue = loadOfflineSessionQueue();
  const mine = queue.filter((q) => q.user_id === userId);
  if (mine.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  isFlushingQueue = true;
  const succeededIds = new Set<string>();

  try {
    for (const item of mine) {
      try {
        const res = item.note
          ? await supabase.from("study_sessions").insert({
              user_id: item.user_id,
              subject: item.subject,
              duration: item.duration,
              note: item.note,
              created_at: item.created_at,
            })
          : await supabase.from("study_sessions").insert({
              user_id: item.user_id,
              subject: item.subject,
              duration: item.duration,
              created_at: item.created_at,
            });

        if (res.error && item.note && res.error.message.includes("note")) {
          const fallback = await supabase.from("study_sessions").insert({
            user_id: item.user_id,
            subject: item.subject,
            duration: item.duration,
            created_at: item.created_at,
          });
          if (!fallback.error) {
            succeededIds.add(item.localId);
          }
        } else if (!res.error) {
          succeededIds.add(item.localId);
        }
      } catch {
        // Stop early on offline error
        break;
      }
    }

    if (succeededIds.size > 0) {
      const remaining = loadOfflineSessionQueue().filter(
        (q) => !succeededIds.has(q.localId)
      );
      saveOfflineSessionQueue(remaining);
    }

    return {
      syncedCount: succeededIds.size,
      remainingCount: getOfflineQueueCount(userId),
    };
  } finally {
    isFlushingQueue = false;
  }
}

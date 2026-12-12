import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type ArchivedExamRecord = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours: number | null;
  logged_hours: number;
  final_grade: string | null;
  archived_at: string;
};

export const EXAM_ARCHIVE_UPDATED_EVENT = "studytracker-exam-archive-updated";

function getKey(userId: string | null): string {
  return `studytracker_exam_archive_v1_${userId || "guest"}`;
}

export function loadArchivedExams(
  userId: string | null
): ArchivedExamRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ArchivedExamRecord =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as ArchivedExamRecord).id === "number" &&
          typeof (item as ArchivedExamRecord).title === "string"
      )
      .slice(-100);
  } catch {
    return [];
  }
}

function saveArchivedExams(
  userId: string | null,
  records: ArchivedExamRecord[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getKey(userId),
      JSON.stringify(records.slice(-100))
    );
    window.dispatchEvent(new CustomEvent(EXAM_ARCHIVE_UPDATED_EVENT));
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function archiveExamRecord(
  userId: string | null,
  record: ArchivedExamRecord
): ArchivedExamRecord[] {
  const current = loadArchivedExams(userId).filter((r) => r.id !== record.id);
  const next = [record, ...current];
  saveArchivedExams(userId, next);
  return next;
}

export function deleteArchivedExam(
  userId: string | null,
  id: number
): ArchivedExamRecord[] {
  const next = loadArchivedExams(userId).filter((r) => r.id !== id);
  saveArchivedExams(userId, next);
  return next;
}

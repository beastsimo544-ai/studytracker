import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type ExamChapterItem = {
  id: string;
  title: string;
  done: boolean;
};

export const EXAM_SYLLABUS_UPDATED_EVENT =
  "studytracker-exam-syllabus-updated";

function getStorageKey(userId: string | null): string {
  return `studytracker_exam_syllabus_v1_${userId || "guest"}`;
}

function dispatchSyllabusUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EXAM_SYLLABUS_UPDATED_EVENT));
}

export function loadAllExamSyllabi(
  userId: string | null
): Record<string, ExamChapterItem[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, ExamChapterItem[]> = {};
    for (const [examId, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      clean[examId] = list
        .filter(
          (item): item is ExamChapterItem =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as ExamChapterItem).id === "string" &&
            typeof (item as ExamChapterItem).title === "string"
        )
        .map((item) => ({
          id: item.id,
          title: item.title.trim().slice(0, 100),
          done: Boolean(item.done),
        }))
        .filter((item) => item.title.length > 0)
        .slice(0, 50);
    }
    return clean;
  } catch {
    return {};
  }
}

function saveAllExamSyllabi(
  userId: string | null,
  map: Record<string, ExamChapterItem[]>
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(map));
    dispatchSyllabusUpdated();
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function addExamChapter(
  userId: string | null,
  examId: number,
  title: string
): Record<string, ExamChapterItem[]> {
  const cleaned = title.trim().slice(0, 100);
  const current = loadAllExamSyllabi(userId);
  if (!cleaned) return current;

  const key = String(examId);
  const existing = current[key] ?? [];
  if (existing.length >= 50) return current;

  const nextMap: Record<string, ExamChapterItem[]> = {
    ...current,
    [key]: [
      ...existing,
      {
        id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleaned,
        done: false,
      },
    ],
  };
  saveAllExamSyllabi(userId, nextMap);
  return nextMap;
}

export function bulkAddExamChapters(
  userId: string | null,
  examId: number,
  multilineText: string
): Record<string, ExamChapterItem[]> {
  const current = loadAllExamSyllabi(userId);
  const key = String(examId);
  const existing = current[key] ?? [];
  const slotsLeft = Math.max(0, 50 - existing.length);
  if (slotsLeft === 0) return current;

  const parsedTitles = multilineText
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^[-*•]+\s*/, "")
        .replace(/^\[[ xX]?\]\s*/, "")
        .replace(/^\d+[.)]\s+/, "")
        .trim()
        .slice(0, 100)
    )
    .filter((t) => t.length > 0);

  const existingLower = new Set(existing.map((c) => c.title.toLowerCase()));
  const additions: ExamChapterItem[] = [];
  for (const title of parsedTitles) {
    if (additions.length >= slotsLeft) break;
    if (existingLower.has(title.toLowerCase())) continue;
    existingLower.add(title.toLowerCase());
    additions.push({
      id: `ch_${Date.now()}_${additions.length}_${Math.random().toString(36).slice(2, 5)}`,
      title,
      done: false,
    });
  }

  if (additions.length === 0) return current;

  const nextMap: Record<string, ExamChapterItem[]> = {
    ...current,
    [key]: [...existing, ...additions],
  };
  saveAllExamSyllabi(userId, nextMap);
  return nextMap;
}

export function toggleExamChapter(
  userId: string | null,
  examId: number,
  chapterId: string
): Record<string, ExamChapterItem[]> {
  const current = loadAllExamSyllabi(userId);
  const key = String(examId);
  const existing = current[key];
  if (!existing) return current;

  const nextMap: Record<string, ExamChapterItem[]> = {
    ...current,
    [key]: existing.map((item) =>
      item.id === chapterId ? { ...item, done: !item.done } : item
    ),
  };
  saveAllExamSyllabi(userId, nextMap);
  return nextMap;
}

export function deleteExamChapter(
  userId: string | null,
  examId: number,
  chapterId: string
): Record<string, ExamChapterItem[]> {
  const current = loadAllExamSyllabi(userId);
  const key = String(examId);
  const existing = current[key];
  if (!existing) return current;

  const filtered = existing.filter((item) => item.id !== chapterId);
  const nextMap = { ...current };
  if (filtered.length > 0) {
    nextMap[key] = filtered;
  } else {
    delete nextMap[key];
  }
  saveAllExamSyllabi(userId, nextMap);
  return nextMap;
}

export function getExamSyllabusStats(
  chapters: ExamChapterItem[] | undefined
): {
  total: number;
  done: number;
  percent: number;
  nextChapter: ExamChapterItem | null;
} {
  if (!chapters || chapters.length === 0) {
    return { total: 0, done: 0, percent: 0, nextChapter: null };
  }
  let done = 0;
  let nextChapter: ExamChapterItem | null = null;
  for (const ch of chapters) {
    if (ch.done) {
      done += 1;
    } else if (!nextChapter) {
      nextChapter = ch;
    }
  }
  return {
    total: chapters.length,
    done,
    percent: Math.round((done / chapters.length) * 100),
    nextChapter,
  };
}

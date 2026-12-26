import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type ChapterConfidence = "hard" | "good" | "easy";

export type ExamChapterItem = {
  id: string;
  title: string;
  done: boolean;
  confidence?: ChapterConfidence;
  lastReviewedAt?: string;
};

export const EXAM_SYLLABUS_UPDATED_EVENT =
  "studytracker-exam-syllabus-updated";

function getExamSubjectIndexKey(userId: string | null): string {
  return `studytracker_exam_subject_index_v1_${userId || "guest"}`;
}

export function saveExamSubjectIndex(
  userId: string | null,
  exams: Array<{ id: number; subject: string }>
): void {
  if (typeof window === "undefined") return;
  try {
    const map: Record<string, string> = {};
    for (const ex of exams) {
      if (ex && typeof ex.id === "number" && ex.subject) {
        map[String(ex.id)] = ex.subject.trim();
      }
    }
    window.localStorage.setItem(
      getExamSubjectIndexKey(userId),
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function findSyllabusForSubject(
  userId: string | null,
  subject: string
): { examId: number; chapters: ExamChapterItem[] } | null {
  if (typeof window === "undefined" || !subject) return null;
  try {
    const rawIdx = window.localStorage.getItem(getExamSubjectIndexKey(userId));
    if (!rawIdx) return null;
    const index = JSON.parse(rawIdx) as Record<string, string>;
    const norm = subject.trim().toLowerCase();
    const all = loadAllExamSyllabi(userId);
    for (const [examIdStr, examSubj] of Object.entries(index)) {
      const clean = String(examSubj || "").trim().toLowerCase();
      if (!clean) continue;
      if (clean === norm || clean.includes(norm) || norm.includes(clean)) {
        const chapters = all[examIdStr];
        if (chapters && chapters.length > 0) {
          return { examId: Number(examIdStr), chapters };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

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
          ...(item.confidence === "hard" ||
          item.confidence === "good" ||
          item.confidence === "easy"
            ? { confidence: item.confidence }
            : {}),
          ...(typeof item.lastReviewedAt === "string"
            ? { lastReviewedAt: item.lastReviewedAt }
            : {}),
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

export function setExamChapterConfidence(
  userId: string | null,
  examId: number,
  chapterId: string,
  confidence: ChapterConfidence
): Record<string, ExamChapterItem[]> {
  const current = loadAllExamSyllabi(userId);
  const key = String(examId);
  const existing = current[key];
  if (!existing) return current;

  const nowIso = new Date().toISOString();
  const nextMap: Record<string, ExamChapterItem[]> = {
    ...current,
    [key]: existing.map((item) =>
      item.id === chapterId
        ? {
            ...item,
            confidence,
            lastReviewedAt: nowIso,
            done: confidence === "easy" ? true : confidence === "hard" ? false : item.done,
          }
        : item
    ),
  };
  saveAllExamSyllabi(userId, nextMap);
  return nextMap;
}

export function getExamSyllabusStats(
  chapters: ExamChapterItem[] | undefined
): {
  total: number;
  done: number;
  hardCount: number;
  percent: number;
  nextChapter: ExamChapterItem | null;
} {
  if (!chapters || chapters.length === 0) {
    return { total: 0, done: 0, hardCount: 0, percent: 0, nextChapter: null };
  }
  let done = 0;
  let hardCount = 0;
  let firstHard: ExamChapterItem | null = null;
  let firstUnrated: ExamChapterItem | null = null;
  let firstGoodOpen: ExamChapterItem | null = null;
  for (const ch of chapters) {
    if (ch.done) {
      done += 1;
    }
    if (ch.confidence === "hard") {
      hardCount += 1;
      if (!firstHard) firstHard = ch;
    } else if (!ch.done) {
      if (!ch.confidence && !firstUnrated) {
        firstUnrated = ch;
      } else if (ch.confidence === "good" && !firstGoodOpen) {
        firstGoodOpen = ch;
      }
    }
  }
  return {
    total: chapters.length,
    done,
    hardCount,
    percent: Math.round((done / chapters.length) * 100),
    nextChapter: firstHard ?? firstUnrated ?? firstGoodOpen,
  };
}

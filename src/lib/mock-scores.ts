import { subjectsMatch } from "./subject-matching.ts";

export type MockScoreEntry = {
  id: string;
  examId?: number | null;
  subject: string;
  title: string;
  score: number;
  maxScore: number;
  percent: number;
  date: string;
};

export const MOCK_SCORES_UPDATED_EVENT = "studytracker-mock-scores-updated";

function getStorageKey(userId: string | null): string {
  return `studytracker_mock_scores_v1_${userId || "guest"}`;
}

function dispatchScoresUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MOCK_SCORES_UPDATED_EVENT));
}

export function loadAllMockScores(userId: string | null): MockScoreEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is MockScoreEntry =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as MockScoreEntry).id === "string" &&
          typeof (item as MockScoreEntry).subject === "string" &&
          typeof (item as MockScoreEntry).percent === "number"
      )
      .slice(-120);
  } catch {
    return [];
  }
}

function saveAllMockScores(
  userId: string | null,
  entries: MockScoreEntry[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(entries.slice(-120))
    );
    dispatchScoresUpdated();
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

export function addMockScore(
  userId: string | null,
  payload: {
    examId?: number | null;
    subject: string;
    title: string;
    score: number;
    maxScore: number;
    date: string;
  }
): MockScoreEntry[] {
  const existing = loadAllMockScores(userId);
  const safeMax = Math.max(1, Number(payload.maxScore) || 100);
  const safeScore = Math.max(0, Math.min(safeMax, Number(payload.score) || 0));
  const percent = Math.round((safeScore / safeMax) * 1000) / 10;

  const next: MockScoreEntry = {
    id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    examId: payload.examId ?? null,
    subject: payload.subject.trim().slice(0, 80) || "Study",
    title: payload.title.trim().slice(0, 80) || "Practice Test",
    score: safeScore,
    maxScore: safeMax,
    percent,
    date: payload.date || new Date().toISOString().slice(0, 10),
  };

  const updated = [...existing, next].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  saveAllMockScores(userId, updated);
  return updated;
}

export function deleteMockScore(
  userId: string | null,
  entryId: string
): MockScoreEntry[] {
  const updated = loadAllMockScores(userId).filter((e) => e.id !== entryId);
  saveAllMockScores(userId, updated);
  return updated;
}

export function renameSubjectInMockScores(
  userId: string,
  oldName: string,
  newName: string
): void {
  const cleanNew = newName.trim().slice(0, 80);
  if (!userId || !cleanNew) return;
  const existing = loadAllMockScores(userId);
  let changed = false;
  const next = existing.map((entry) => {
    if (subjectsMatch(entry.subject, oldName) && entry.subject !== cleanNew) {
      changed = true;
      return { ...entry, subject: cleanNew };
    }
    return entry;
  });
  if (changed) {
    saveAllMockScores(userId, next);
  }
}

export function getSubjectMockStats(
  entries: MockScoreEntry[],
  examId?: number | null,
  subject?: string | null
): {
  items: MockScoreEntry[];
  latestPercent: number | null;
  averagePercent: number | null;
  deltaPercent: number | null;
} {
  const items = entries
    .filter((e) => {
      if (examId && e.examId === examId) return true;
      if (subject && subjectsMatch(e.subject, subject)) {
        return true;
      }
      return false;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  if (items.length === 0) {
    return {
      items: [],
      latestPercent: null,
      averagePercent: null,
      deltaPercent: null,
    };
  }

  const latestPercent = items[items.length - 1].percent;
  const sum = items.reduce((acc, item) => acc + item.percent, 0);
  const averagePercent = Math.round((sum / items.length) * 10) / 10;
  const deltaPercent =
    items.length >= 2
      ? Math.round((latestPercent - items[0].percent) * 10) / 10
      : null;

  return { items, latestPercent, averagePercent, deltaPercent };
}

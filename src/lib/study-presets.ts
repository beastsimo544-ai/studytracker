import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type StudyPreset = {
  id: string;
  name: string;
  emoji: string;
  timerMode: "stopwatch" | "pomodoro";
  focusMinutes: number;
  breakMinutes: number;
  subject: string | null;
  isBuiltIn?: boolean;
};

export const DEFAULT_STUDY_PRESETS: StudyPreset[] = [
  {
    id: "builtin_exam_sprint",
    name: "Exam Sprint",
    emoji: "🎯",
    timerMode: "pomodoro",
    focusMinutes: 50,
    breakMinutes: 10,
    subject: null,
    isBuiltIn: true,
  },
  {
    id: "builtin_deep_flow",
    name: "Deep Flow",
    emoji: "⚡",
    timerMode: "stopwatch",
    focusMinutes: 25,
    breakMinutes: 5,
    subject: null,
    isBuiltIn: true,
  },
  {
    id: "builtin_quick_review",
    name: "Quick Review",
    emoji: "📖",
    timerMode: "pomodoro",
    focusMinutes: 25,
    breakMinutes: 5,
    subject: null,
    isBuiltIn: true,
  },
];

const MAX_CUSTOM_PRESETS = 6;

function getStorageKey(userId: string | null): string {
  return `studytracker_custom_presets_v1_${userId || "guest"}`;
}

function readCustomPresets(userId: string | null): StudyPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StudyPreset =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as StudyPreset).id === "string" &&
          typeof (item as StudyPreset).name === "string" &&
          ((item as StudyPreset).timerMode === "stopwatch" ||
            (item as StudyPreset).timerMode === "pomodoro")
      )
      .slice(0, MAX_CUSTOM_PRESETS)
      .map((item) => ({
        id: item.id,
        name: item.name.slice(0, 32),
        emoji: typeof item.emoji === "string" ? item.emoji.slice(0, 4) : "⭐",
        timerMode: item.timerMode,
        focusMinutes: Math.max(5, Math.min(180, Number(item.focusMinutes) || 25)),
        breakMinutes: Math.max(1, Math.min(60, Number(item.breakMinutes) || 5)),
        subject: typeof item.subject === "string" ? item.subject : null,
        isBuiltIn: false,
      }));
  } catch {
    return [];
  }
}

function writeCustomPresets(userId: string | null, presets: StudyPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(presets.slice(0, MAX_CUSTOM_PRESETS))
    );
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStudyPresets(userId: string | null): StudyPreset[] {
  const custom = readCustomPresets(userId);
  return [...custom, ...DEFAULT_STUDY_PRESETS];
}

export function saveCustomStudyPreset(
  userId: string | null,
  preset: Omit<StudyPreset, "id" | "isBuiltIn">
): StudyPreset[] {
  const existing = readCustomPresets(userId);
  const created: StudyPreset = {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: preset.name.trim().slice(0, 32) || "My Preset",
    emoji: preset.emoji || "⭐",
    timerMode: preset.timerMode,
    focusMinutes: Math.max(5, Math.min(180, Math.round(preset.focusMinutes))),
    breakMinutes: Math.max(1, Math.min(60, Math.round(preset.breakMinutes))),
    subject: preset.subject || null,
    isBuiltIn: false,
  };
  const next = [created, ...existing].slice(0, MAX_CUSTOM_PRESETS);
  writeCustomPresets(userId, next);
  return [...next, ...DEFAULT_STUDY_PRESETS];
}

export function deleteCustomStudyPreset(
  userId: string | null,
  id: string
): StudyPreset[] {
  const next = readCustomPresets(userId).filter((p) => p.id !== id);
  writeCustomPresets(userId, next);
  return [...next, ...DEFAULT_STUDY_PRESETS];
}

import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

const BACKUP_VERSION = 1;

export type StudyTrackerLocalBackup = {
  version: number;
  exportedAt: string;
  userId: string | null;
  entries: Record<string, string>;
};

const ALLOWED_PREFIXES = ["studytracker_", "study"];

export function exportLocalStudyBackup(
  userId: string | null
): StudyTrackerLocalBackup {
  const entries: Record<string, string> = {};
  if (typeof window !== "undefined") {
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (
          ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
          !key.startsWith("sb-")
        ) {
          const val = window.localStorage.getItem(key);
          if (typeof val === "string") {
            entries[key] = val;
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    userId,
    entries,
  };
}

export function importLocalStudyBackup(
  rawJson: string,
  userId?: string | null
): { ok: boolean; restoredCount: number; error?: string } {
  if (typeof window === "undefined") {
    return { ok: false, restoredCount: 0, error: "Browser storage unavailable." };
  }

  try {
    const parsed = JSON.parse(rawJson) as Partial<StudyTrackerLocalBackup>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.entries ||
      typeof parsed.entries !== "object" ||
      Array.isArray(parsed.entries)
    ) {
      return {
        ok: false,
        restoredCount: 0,
        error: "Invalid backup file format.",
      };
    }

    let restoredCount = 0;
    for (const [key, val] of Object.entries(parsed.entries)) {
      if (
        typeof key === "string" &&
        typeof val === "string" &&
        ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
        !key.startsWith("sb-")
      ) {
        window.localStorage.setItem(key, val);
        restoredCount += 1;
      }
    }

    if (restoredCount > 0 && userId) {
      notifyLocalPrefChanged(userId);
    }

    return { ok: true, restoredCount };
  } catch {
    return { ok: false, restoredCount: 0, error: "Could not parse JSON backup." };
  }
}

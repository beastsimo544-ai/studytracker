import {
  AMBIENT_BACKGROUND_UPDATED_EVENT,
  applyAmbientBackgroundToDocument,
  loadAmbientBackground,
} from "@/lib/ambient-background";
import { BREAK_LOGS_UPDATED_EVENT } from "@/lib/break-tracker";
import {
  applyColorModeToDocument,
  COLOR_MODE_STORAGE_KEY,
  COLOR_MODE_UPDATED_EVENT,
} from "@/lib/color-mode";
import { EXAM_ARCHIVE_UPDATED_EVENT } from "@/lib/exam-archive";
import { EXAM_SYLLABUS_UPDATED_EVENT } from "@/lib/exam-syllabus";
import { MANUAL_SUBJECT_GOALS_UPDATED_EVENT } from "@/lib/manual-subject-goals";
import { MOCK_SCORES_UPDATED_EVENT } from "@/lib/mock-scores";
import { PRIVACY_PREFS_UPDATED_EVENT } from "@/lib/privacy-prefs";
import {
  applyOledModeToDocument,
  applyProThemeToDocument,
  isValidProThemeId,
  THEME_UPDATED_EVENT,
} from "@/lib/pro-theme";
import { REVIEW_QUEUE_UPDATED_EVENT } from "@/lib/review-queue";
import { STUDY_REWARDS_UPDATED_EVENT } from "@/lib/study-rewards";
import { supabase } from "@/lib/supabase";
import { TIME_BLOCKS_UPDATED_EVENT } from "@/lib/time-blocks";
import { TIMER_CHECKLIST_UPDATED_EVENT } from "@/lib/timer-checklist";
import { WEEKDAY_GOALS_UPDATED_EVENT } from "@/lib/weekday-goals";

export const CLOUD_PREFS_HYDRATED_EVENT = "studytracker-cloud-prefs-hydrated";

const PER_USER_PREFIXES = [
  "studytracker_exam_syllabus_v1_",
  "studytracker_weekday_goals_v1_",
  "studytracker_exam_archive_v1_",
  "studytracker_weekly_pledge_v1_",
  "studytracker_review_queue_v1_",
  "studytracker_custom_presets_v1_",
  "studytracker_time_blocks_v1_",
  "studytracker_mock_scores_v1_",
  "studytracker_dashboard_density_v1_",
  "studytracker_milestones_seen_v1_",
  "studytracker_break_logs_v1_",
  "studytracker_break_types_v1_",
  "studytracker_study_rewards_v1_",
  "studytracker_privacy_prefs_v1_",
  "studytracker_timer_checklist_v1_",
  "studyDailyGoalMode_",
  "studyExamPlannerPrefs_",
  "studytracker_today_focus_v1_",
  "studytracker_manual_subject_goals_v1_",
] as const;

const GLOBAL_SYNC_KEYS = [
  COLOR_MODE_STORAGE_KEY,
  "studytracker_oled_mode_v1",
  "studytracker_ambient_bg_v1",
  "studytracker_ambient_bg_last_v1",
  "studytracker_pro_accent_theme_v1",
  "studyNotificationPrefs",
] as const;

const MAX_PAYLOAD_CHARS = 60_000;
const DEBOUNCE_MS = 2500;

let cloudPrefsSchemaMissing = false;
const pendingTimers = new Map<string, number>();
let visibilityHookedUserId: string | null = null;
let activeSyncUserId: string | null = null;

function getSyncedAtKey(userId: string): string {
  return `studytracker_prefs_synced_at_${userId}`;
}

function readLocalSyncedAt(userId: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(getSyncedAtKey(userId));
    if (!raw) return 0;
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

function writeLocalSyncedAt(userId: string, iso: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getSyncedAtKey(userId), iso);
  } catch {
    // Ignore storage quota errors
  }
}

function isSchemaMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("preferences_json") ||
    lower.includes("preferences_updated_at") ||
    lower.includes("42703") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache")
  );
}

function isAllowedRemoteKeyForUser(key: string, userId: string): boolean {
  if (!key || key.startsWith("sb-")) return false;
  if ((GLOBAL_SYNC_KEYS as readonly string[]).includes(key)) return true;
  const suffix = `_${userId}`;
  return (
    key.endsWith(suffix) &&
    PER_USER_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

export function collectSyncableLocalPreferences(
  userId: string
): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof window === "undefined" || !userId) return entries;

  try {
    let runningChars = 2;
    const suffix = `_${userId}`;
    const matchingKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const matchesUserPrefix =
        key.endsWith(suffix) &&
        PER_USER_PREFIXES.some((prefix) => key.startsWith(prefix));
      const matchesGlobal = (GLOBAL_SYNC_KEYS as readonly string[]).includes(
        key
      );
      if (!matchesUserPrefix && !matchesGlobal) continue;
      matchingKeys.push(key);
    }

    matchingKeys.sort();
    for (const key of matchingKeys) {
      const value = window.localStorage.getItem(key);
      if (typeof value !== "string") continue;
      const nextCost = key.length + value.length + 8;
      if (runningChars + nextCost > MAX_PAYLOAD_CHARS) continue;
      entries[key] = value;
      runningChars += nextCost;
    }
  } catch {
    // Ignore localStorage read errors
  }

  return entries;
}

function dispatchPreferenceHydratedEvents() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CLOUD_PREFS_HYDRATED_EVENT));
  window.dispatchEvent(new CustomEvent(EXAM_SYLLABUS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(MANUAL_SUBJECT_GOALS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(WEEKDAY_GOALS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(EXAM_ARCHIVE_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(REVIEW_QUEUE_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(TIME_BLOCKS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(MOCK_SCORES_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(BREAK_LOGS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(STUDY_REWARDS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(PRIVACY_PREFS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(TIMER_CHECKLIST_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent("study-notification-prefs-changed"));

  const savedOled = window.localStorage.getItem("studytracker_oled_mode_v1");
  applyOledModeToDocument(savedOled === "1");
  applyColorModeToDocument();
  window.dispatchEvent(new CustomEvent(COLOR_MODE_UPDATED_EVENT));
  applyAmbientBackgroundToDocument(loadAmbientBackground());
  window.dispatchEvent(new CustomEvent(AMBIENT_BACKGROUND_UPDATED_EVENT));
  const savedTheme = window.localStorage.getItem(
    "studytracker_pro_accent_theme_v1"
  );
  if (isValidProThemeId(savedTheme)) {
    applyProThemeToDocument(savedTheme);
    window.dispatchEvent(
      new CustomEvent(THEME_UPDATED_EVENT, { detail: { themeId: savedTheme } })
    );
  }
}

const lastPushedSerialized = new Map<string, string>();

export async function pushCloudPreferencesNow(userId: string): Promise<{
  ok: boolean;
  count: number;
  schemaMissing?: boolean;
  error?: string;
}> {
  if (typeof window === "undefined" || !userId) {
    return { ok: false, count: 0, error: "Sign in required." };
  }
  if (cloudPrefsSchemaMissing) {
    return { ok: false, count: 0, schemaMissing: true };
  }

  const pending = pendingTimers.get(userId);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    pendingTimers.delete(userId);
  }

  const entries = collectSyncableLocalPreferences(userId);
  const serialized = JSON.stringify(entries);
  if (serialized.length > MAX_PAYLOAD_CHARS) {
    return {
      ok: false,
      count: Object.keys(entries).length,
      error: "Preferences exceed 60 KB sync cap.",
    };
  }

  if (lastPushedSerialized.get(userId) === serialized) {
    return { ok: true, count: Object.keys(entries).length };
  }

  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        preferences_json: entries,
        preferences_updated_at: nowIso,
      })
      .eq("user_id", userId);

    if (error) {
      if (isSchemaMissingError(error.message || "")) {
        cloudPrefsSchemaMissing = true;
        return { ok: false, count: 0, schemaMissing: true };
      }
      return { ok: false, count: 0, error: error.message };
    }

    lastPushedSerialized.set(userId, serialized);
    writeLocalSyncedAt(userId, nowIso);
    return { ok: true, count: Object.keys(entries).length };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      error: err instanceof Error ? err.message : "Network error during sync.",
    };
  }
}

export function scheduleCloudPreferencesPush(userId: string): void {
  if (typeof window === "undefined" || !userId || cloudPrefsSchemaMissing) {
    return;
  }

  writeLocalSyncedAt(userId, new Date().toISOString());
  activeSyncUserId = userId;

  const existing = pendingTimers.get(userId);
  if (existing !== undefined) {
    window.clearTimeout(existing);
  }

  if (visibilityHookedUserId === null) {
    visibilityHookedUserId = userId;
    document.addEventListener("visibilitychange", () => {
      if (
        document.visibilityState === "hidden" &&
        activeSyncUserId &&
        pendingTimers.has(activeSyncUserId)
      ) {
        void pushCloudPreferencesNow(activeSyncUserId);
      }
    });
  }

  const timerId = window.setTimeout(() => {
    pendingTimers.delete(userId);
    void pushCloudPreferencesNow(userId);
  }, DEBOUNCE_MS);

  pendingTimers.set(userId, timerId);
}

export async function hydrateCloudPreferences(userId: string): Promise<{
  status: "hydrated" | "pushed_local" | "up_to_date" | "schema_missing" | "error";
  appliedCount?: number;
}> {
  if (typeof window === "undefined" || !userId) {
    return { status: "up_to_date" };
  }
  if (cloudPrefsSchemaMissing) {
    return { status: "schema_missing" };
  }

  activeSyncUserId = userId;

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("preferences_json, preferences_updated_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (isSchemaMissingError(error.message || "")) {
        cloudPrefsSchemaMissing = true;
        return { status: "schema_missing" };
      }
      return { status: "error" };
    }

    const remoteRaw = data?.preferences_json;
    const remoteEntries: Record<string, string> = {};
    if (remoteRaw && typeof remoteRaw === "object" && !Array.isArray(remoteRaw)) {
      for (const [key, val] of Object.entries(
        remoteRaw as Record<string, unknown>
      )) {
        if (
          typeof val === "string" &&
          isAllowedRemoteKeyForUser(key, userId)
        ) {
          remoteEntries[key] = val;
        }
      }
    }

    const remoteKeys = Object.keys(remoteEntries);
    const localEntries = collectSyncableLocalPreferences(userId);
    const localKeys = Object.keys(localEntries);

    const remoteUpdatedMs = data?.preferences_updated_at
      ? new Date(String(data.preferences_updated_at)).getTime()
      : 0;
    const localSyncedMs = readLocalSyncedAt(userId);

    const remoteIsNewer =
      Number.isFinite(remoteUpdatedMs) &&
      remoteUpdatedMs > 0 &&
      remoteUpdatedMs > localSyncedMs;
    const hasMissingLocalKey = remoteKeys.some((k) => !(k in localEntries));

    let appliedCount = 0;
    if (remoteKeys.length > 0 && (remoteIsNewer || hasMissingLocalKey)) {
      for (const key of remoteKeys) {
        if (remoteIsNewer || !(key in localEntries)) {
          try {
            window.localStorage.setItem(key, remoteEntries[key]);
            appliedCount += 1;
          } catch {
            // Ignore quota errors
          }
        }
      }
      if (data?.preferences_updated_at) {
        writeLocalSyncedAt(userId, String(data.preferences_updated_at));
      }
      if (appliedCount > 0) {
        dispatchPreferenceHydratedEvents();
      }
    }

    const remoteKeySet = new Set(remoteKeys);
    const hasUnsyncedLocalKey = localKeys.some((k) => !remoteKeySet.has(k));
    if (hasUnsyncedLocalKey) {
      scheduleCloudPreferencesPush(userId);
      return {
        status: appliedCount > 0 ? "hydrated" : "pushed_local",
        appliedCount,
      };
    }

    lastPushedSerialized.set(
      userId,
      JSON.stringify(collectSyncableLocalPreferences(userId))
    );

    return {
      status: appliedCount > 0 ? "hydrated" : "up_to_date",
      appliedCount,
    };
  } catch {
    return { status: "error" };
  }
}

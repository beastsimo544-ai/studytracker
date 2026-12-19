import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import {
  canViewerSeeProfileStats,
  DEFAULT_PRIVACY_PREFS,
  normalizePrivacyPrefs,
  shouldBroadcastLiveStudyStatus,
  type PrivacyPrefs,
} from "@/lib/privacy-prefs-math";
import { supabase } from "@/lib/supabase";

export {
  canViewerSeeProfileStats,
  DEFAULT_PRIVACY_PREFS,
  normalizePrivacyPrefs,
  shouldBroadcastLiveStudyStatus,
  type PrivacyPrefs,
};

const PRIVACY_PREFS_PREFIX = "studytracker_privacy_prefs_v1_";
export const PRIVACY_PREFS_UPDATED_EVENT =
  "studytracker-privacy-prefs-updated";

function getPrivacyStorageKey(userId: string | null): string {
  return `${PRIVACY_PREFS_PREFIX}${userId || "anon"}`;
}

export function loadPrivacyPrefs(userId: string | null): PrivacyPrefs {
  if (typeof window === "undefined") {
    return { ...DEFAULT_PRIVACY_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(getPrivacyStorageKey(userId));
    if (!raw) return { ...DEFAULT_PRIVACY_PREFS };
    const parsed = JSON.parse(raw) as Partial<PrivacyPrefs>;
    return normalizePrivacyPrefs(parsed);
  } catch {
    return { ...DEFAULT_PRIVACY_PREFS };
  }
}

export function savePrivacyPrefs(
  userId: string | null,
  prefs: PrivacyPrefs
): void {
  if (typeof window === "undefined") return;
  try {
    const normalized = normalizePrivacyPrefs(prefs);
    window.localStorage.setItem(
      getPrivacyStorageKey(userId),
      JSON.stringify(normalized)
    );
    window.dispatchEvent(
      new CustomEvent(PRIVACY_PREFS_UPDATED_EVENT, { detail: normalized })
    );
    if (userId) {
      notifyLocalPrefChanged(userId);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncGhostModeSetting(
  userId: string,
  enabled: boolean
): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  const next = normalizePrivacyPrefs({
    ...loadPrivacyPrefs(userId),
    ghostMode: enabled,
  });
  savePrivacyPrefs(userId, next);

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(
        `studytracker_friends_cache_v1_${userId}`
      );
    } catch {
      // Ignore storage errors
    }
  }

  try {
    const payload = enabled
      ? {
          ghost_mode: true,
          studying_subject: null,
          studying_started_at: null,
        }
      : { ghost_mode: false };

    const { error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("user_id", userId);

    if (error) {
      const isMissingColumn =
        error.code === "42703" ||
        error.message.toLowerCase().includes("ghost_mode");

      if (isMissingColumn) {
        if (enabled) {
          await supabase
            .from("profiles")
            .update({
              studying_subject: null,
              studying_started_at: null,
            })
            .eq("user_id", userId);
        }
        return { ok: false, schemaMissing: true, error: error.message };
      }

      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not sync Ghost Mode.",
    };
  }
}

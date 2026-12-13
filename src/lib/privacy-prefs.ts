import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

const PRIVACY_PREFS_PREFIX = "studytracker_privacy_prefs_v1_";
export const PRIVACY_PREFS_UPDATED_EVENT =
  "studytracker-privacy-prefs-updated";

export type PrivacyPrefs = {
  showOnGlobalLive: boolean;
  showOnGlobalLeaderboard: boolean;
  allowFriendRequests: boolean;
  showCountryOnProfile: boolean;
};

export const DEFAULT_PRIVACY_PREFS: PrivacyPrefs = {
  showOnGlobalLive: true,
  showOnGlobalLeaderboard: true,
  allowFriendRequests: true,
  showCountryOnProfile: true,
};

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
    return {
      showOnGlobalLive:
        typeof parsed.showOnGlobalLive === "boolean"
          ? parsed.showOnGlobalLive
          : true,
      showOnGlobalLeaderboard:
        typeof parsed.showOnGlobalLeaderboard === "boolean"
          ? parsed.showOnGlobalLeaderboard
          : true,
      allowFriendRequests:
        typeof parsed.allowFriendRequests === "boolean"
          ? parsed.allowFriendRequests
          : true,
      showCountryOnProfile:
        typeof parsed.showCountryOnProfile === "boolean"
          ? parsed.showCountryOnProfile
          : true,
    };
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
    window.localStorage.setItem(
      getPrivacyStorageKey(userId),
      JSON.stringify(prefs)
    );
    window.dispatchEvent(
      new CustomEvent(PRIVACY_PREFS_UPDATED_EVENT, { detail: prefs })
    );
    if (userId) {
      notifyLocalPrefChanged(userId);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export type PrivacyPrefs = {
  showOnGlobalLive: boolean;
  showOnGlobalLeaderboard: boolean;
  allowFriendRequests: boolean;
  showCountryOnProfile: boolean;
  ghostMode: boolean;
};

export const DEFAULT_PRIVACY_PREFS: PrivacyPrefs = {
  showOnGlobalLive: true,
  showOnGlobalLeaderboard: true,
  allowFriendRequests: true,
  showCountryOnProfile: true,
  ghostMode: false,
};

export function normalizePrivacyPrefs(
  raw: Partial<PrivacyPrefs> | null | undefined
): PrivacyPrefs {
  const parsed = raw && typeof raw === "object" ? raw : {};
  return {
    showOnGlobalLive:
      typeof parsed.showOnGlobalLive === "boolean"
        ? parsed.showOnGlobalLive
        : DEFAULT_PRIVACY_PREFS.showOnGlobalLive,
    showOnGlobalLeaderboard:
      typeof parsed.showOnGlobalLeaderboard === "boolean"
        ? parsed.showOnGlobalLeaderboard
        : DEFAULT_PRIVACY_PREFS.showOnGlobalLeaderboard,
    allowFriendRequests:
      typeof parsed.allowFriendRequests === "boolean"
        ? parsed.allowFriendRequests
        : DEFAULT_PRIVACY_PREFS.allowFriendRequests,
    showCountryOnProfile:
      typeof parsed.showCountryOnProfile === "boolean"
        ? parsed.showCountryOnProfile
        : DEFAULT_PRIVACY_PREFS.showCountryOnProfile,
    ghostMode:
      typeof parsed.ghostMode === "boolean"
        ? parsed.ghostMode
        : DEFAULT_PRIVACY_PREFS.ghostMode,
  };
}

export function shouldBroadcastLiveStudyStatus(
  prefs: Pick<PrivacyPrefs, "ghostMode"> | null | undefined
): boolean {
  return !prefs?.ghostMode;
}

export function canViewerSeeProfileStats(input: {
  isSelf: boolean;
  isFriend: boolean;
  isGroupMate: boolean;
  viewerIsAdmin: boolean;
  targetGhostMode?: boolean | null;
}): boolean {
  if (input.isSelf) return true;
  if (Boolean(input.targetGhostMode) && !input.viewerIsAdmin) return false;
  return Boolean(input.isFriend || input.isGroupMate || input.viewerIsAdmin);
}

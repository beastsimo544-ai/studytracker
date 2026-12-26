export const LIVE_PROFILE_UPDATE_EVENT = "studytracker-live-profile-update";

export type LiveProfilePatch = {
  user_id?: string;
  username?: string | null;
  studying_subject?: string | null;
  studying_started_at?: string | null;
  profile_effect?: string | null;
  now_playing?: unknown;
  share_listening?: boolean | null;
  champion_quote?: string | null;
};

/**
 * Broadcasts a friend profile Realtime UPDATE from NotificationProvider's
 * single filtered WebSocket subscription to other mounted components
 * (e.g. LiveStudyingFriendsCard) so we never open duplicate `profiles` channels.
 */
export function emitLiveProfilePatch(patch: LiveProfilePatch): void {
  if (typeof window === "undefined" || !patch?.user_id) return;
  window.dispatchEvent(
    new CustomEvent<LiveProfilePatch>(LIVE_PROFILE_UPDATE_EVENT, {
      detail: patch,
    })
  );
}

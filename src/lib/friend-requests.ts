export const FRIENDSHIPS_UPDATED_EVENT = "studytracker-friendships-updated";

export type PendingFriendRequest = {
  id: number;
  requesterId: string;
  username: string;
  avatarUrl: string | null;
  createdAt: string;
};

export type FriendshipsUpdatedDetail = {
  source: "notification" | "friends_page";
  action: "accepted" | "rejected" | "cancelled";
  friendshipId: number;
  requesterId?: string;
};

export function notifyFriendshipsUpdated(detail: FriendshipsUpdatedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<FriendshipsUpdatedDetail>(FRIENDSHIPS_UPDATED_EVENT, {
      detail,
    })
  );
}

export function upsertPendingFriendRequest(
  list: PendingFriendRequest[],
  incoming: PendingFriendRequest
): PendingFriendRequest[] {
  const withoutExisting = list.filter((item) => item.id !== incoming.id);
  const next = [...withoutExisting, incoming];
  return next.sort((a, b) => {
    const aTime = Date.parse(a.createdAt);
    const bTime = Date.parse(b.createdAt);
    const safeA = Number.isFinite(aTime) ? aTime : 0;
    const safeB = Number.isFinite(bTime) ? bTime : 0;
    if (safeB !== safeA) return safeB - safeA;
    return b.id - a.id;
  });
}

export function removePendingFriendRequest(
  list: PendingFriendRequest[],
  friendshipId: number
): PendingFriendRequest[] {
  return list.filter((item) => item.id !== friendshipId);
}

export function stripLegacyFriendRequestNotifications<T extends { id: string }>(
  items: T[]
): T[] {
  return items.filter((item) => !item.id.startsWith("freq_"));
}

export function computeNotificationUnreadCount(
  notifications: ReadonlyArray<{ read: boolean }>,
  pendingFriendRequestCount: number
): number {
  const unreadNotifications = notifications.filter((n) => !n.read).length;
  return unreadNotifications + Math.max(0, pendingFriendRequestCount);
}

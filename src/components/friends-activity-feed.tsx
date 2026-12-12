"use client";

import { useEffect, useMemo, useState } from "react";
import UserAvatar from "@/components/user-avatar";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import { computeSessionFocusScore } from "@/lib/session-report";

const MAX_STORED_KUDOS = 100;

function getKudosStorageKey(userId: string): string {
  return `studytracker_friend_kudos_v1_${userId || "guest"}`;
}

function readStoredKudos(userId: string): Record<string, boolean> {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(getKudosStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return {};
    const map: Record<string, boolean> = {};
    for (const k of parsed.slice(-MAX_STORED_KUDOS)) {
      if (typeof k === "string" && k.length > 0) {
        map[k] = true;
      }
    }
    return map;
  } catch {
    return {};
  }
}

function saveStoredKudos(userId: string, map: Record<string, boolean>): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const list = Object.keys(map)
      .filter((k) => map[k])
      .slice(-MAX_STORED_KUDOS);
    window.localStorage.setItem(getKudosStorageKey(userId), JSON.stringify(list));
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export type FeedSessionItem = {
  user_id: string;
  subject: string;
  duration: number;
  created_at: string;
};

export type FeedProfileMeta = {
  username: string;
  avatarUrl: string | null;
};

function formatDurationShort(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatTimeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function FriendsActivityFeed({
  currentUserId,
  sessions,
  profileLookup,
  onSendKudos,
}: {
  currentUserId: string;
  sessions: FeedSessionItem[];
  profileLookup: Record<string, FeedProfileMeta>;
  onSendKudos: (
    friendId: string,
    friendUsername: string,
    subject: string
  ) => Promise<void>;
}) {
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [kudosedKeys, setKudosedKeys] = useState<Record<string, boolean>>(() =>
    readStoredKudos(currentUserId)
  );

  useEffect(() => {
    if (typeof window === "undefined" || !currentUserId) return;
    const handleHydrated = () => {
      setKudosedKeys(readStoredKudos(currentUserId));
    };
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleHydrated);
    return () => {
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleHydrated);
    };
  }, [currentUserId]);

  const recentFeed = useMemo(() => {
    return sessions
      .filter(
        (s) =>
          s.user_id !== currentUserId &&
          s.duration >= 300 &&
          Boolean(profileLookup[s.user_id])
      )
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 6);
  }, [currentUserId, sessions, profileLookup]);

  if (recentFeed.length === 0) {
    return null;
  }

  return (
    <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            ⚡ Friends Activity Feed
          </h2>
          <p className="mt-0.5 text-xs text-white/50">
            Recent finished sessions from your circle — send 1-tap kudos.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {recentFeed.map((item) => {
          const meta = profileLookup[item.user_id];
          const rowKey = `${item.user_id}_${item.created_at}`;
          const focus = computeSessionFocusScore({
            durationSeconds: item.duration,
          });
          const alreadyKudosed = Boolean(kudosedKeys[rowKey]);

          return (
            <div
              key={rowKey}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b]/85 px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar
                  name={meta.username}
                  avatarUrl={meta.avatarUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs text-white/90">
                    <span className="font-semibold text-white">
                      @{meta.username}
                    </span>{" "}
                    studied{" "}
                    <span className="font-semibold text-emerald-300">
                      {item.subject || "Study"}
                    </span>{" "}
                    for {formatDurationShort(item.duration)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-white/45 tabular-nums">
                    {formatTimeAgo(item.created_at)} &middot; Focus Score{" "}
                    <span className="font-semibold text-white/75">
                      {focus.score}/100
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={sendingKey === rowKey || alreadyKudosed}
                onClick={async () => {
                  setSendingKey(rowKey);
                  await onSendKudos(
                    item.user_id,
                    meta.username,
                    item.subject || "Study"
                  );
                  setSendingKey(null);
                  setKudosedKeys((prev) => {
                    const next = { ...prev, [rowKey]: true };
                    saveStoredKudos(currentUserId, next);
                    return next;
                  });
                }}
                className={`h-8 shrink-0 rounded-xl border px-2.5 text-xs font-semibold transition ${
                  alreadyKudosed
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-white/15 bg-[#111113] text-white/80 hover:border-amber-400/40 hover:text-amber-200"
                }`}
              >
                {alreadyKudosed ? "🔥 Sent" : "🔥 Kudos"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ProBadge } from "@/components/pro-gate-badge";
import UserAvatar from "@/components/user-avatar";
import { isProfileRowPro } from "@/lib/billing";
import { isLiveBreakStatus } from "@/lib/break-tracker";
import { resolveSubjectColor } from "@/lib/subject-colors";
import { supabase } from "@/lib/supabase";

const MAX_LIVE_SESSION_MS = 6 * 60 * 60 * 1000;

type LiveStudyingFriend = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  subject: string;
  isOnBreak: boolean;
  startedAtIso: string;
  isPro: boolean;
};

type RawFriendshipRow = {
  requester_id: string;
  addressee_id: string;
  status: string;
};

type RawProfileRow = {
  user_id: string;
  username: string | null;
  avatar_url?: string | null;
  studying_subject?: string | null;
  studying_started_at?: string | null;
  plan?: string | null;
  is_comped?: boolean | null;
  premium_expires_at?: string | null;
};

function formatLiveElapsed(startedAtIso: string, nowMs: number): string {
  if (!startedAtIso || nowMs <= 0) return "";
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return "";

  const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(elapsedSec / 3600);
  const minutes = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }
  return `${minutes}m ${String(secs).padStart(2, "0")}s`;
}

function isActiveSession(
  startedAtIso: string | null | undefined,
  nowMs: number
): boolean {
  if (!startedAtIso) return false;
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return false;
  const diff = nowMs - startMs;
  return diff >= -60_000 && diff <= MAX_LIVE_SESSION_MS;
}

function getProfileHref(friend: LiveStudyingFriend): string {
  if (friend.username && friend.username !== "student") {
    return `/profile?u=${encodeURIComponent(friend.username)}`;
  }
  return `/profile?id=${encodeURIComponent(friend.userId)}`;
}

const LiveStudyingFriendsCard = memo(function LiveStudyingFriendsCard({
  userId,
  variant = "card",
}: {
  userId: string | null;
  variant?: "card" | "minimal";
}) {
  const [liveFriends, setLiveFriends] = useState<LiveStudyingFriend[]>([]);
  const [totalFriendsCount, setTotalFriendsCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);

  const friendIdsRef = useRef<Set<string>>(new Set());
  const profileMetaCacheRef = useRef<
    Map<string, { username: string; avatarUrl: string | null; isPro: boolean }>
  >(new Map());
  const lastFetchAtRef = useRef<number>(0);

  const loadLiveFriends = useCallback(async () => {
    if (!userId) return;
    lastFetchAtRef.current = Date.now();

    try {
      const { data: friendshipRows, error: friendshipError } = await supabase
        .from("friendships")
        .select("requester_id, addressee_id, status")
        .eq("status", "accepted");

      if (friendshipError || !Array.isArray(friendshipRows)) {
        setIsLoading(false);
        return;
      }

      const uniqueFriendIds = Array.from(
        new Set(
          (friendshipRows as RawFriendshipRow[])
            .filter(
              (row) => row.requester_id === userId || row.addressee_id === userId
            )
            .map((row) =>
              row.requester_id === userId ? row.addressee_id : row.requester_id
            )
            .filter((id): id is string => Boolean(id && id !== userId))
        )
      );

      friendIdsRef.current = new Set(uniqueFriendIds);
      setTotalFriendsCount(uniqueFriendIds.length);

      if (uniqueFriendIds.length === 0) {
        setLiveFriends([]);
        setIsLoading(false);
        return;
      }

      // Lightweight status query — excludes heavy avatar_url blobs on every poll
      const statusRes = await supabase
        .from("profiles")
        .select("user_id, studying_subject, studying_started_at")
        .in("user_id", uniqueFriendIds)
        .not("studying_started_at", "is", null);

      const now = Date.now();
      const liveRows = (
        (!statusRes.error && Array.isArray(statusRes.data)
          ? (statusRes.data as RawProfileRow[])
          : []) as RawProfileRow[]
      ).filter((row) => {
        const subject = (row.studying_subject || "").trim();
        return Boolean(
          subject && isActiveSession(row.studying_started_at, now)
        );
      });

      const missingMetaIds = liveRows
        .map((r) => r.user_id)
        .filter((id) => !profileMetaCacheRef.current.has(id));

      if (missingMetaIds.length > 0) {
        const fullMetaRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, plan, is_comped, premium_expires_at"
          )
          .in("user_id", missingMetaIds);

        const resolvedMetaRes = fullMetaRes.error
          ? await supabase
              .from("profiles")
              .select("user_id, username, avatar_url")
              .in("user_id", missingMetaIds)
          : fullMetaRes;

        if (!resolvedMetaRes.error && Array.isArray(resolvedMetaRes.data)) {
          for (const m of resolvedMetaRes.data as RawProfileRow[]) {
            profileMetaCacheRef.current.set(m.user_id, {
              username: (m.username || "").trim() || "student",
              avatarUrl: m.avatar_url ?? null,
              isPro: isProfileRowPro(m),
            });
          }
        }
      }

      const activeList: LiveStudyingFriend[] = liveRows
        .map((row) => {
          const cachedMeta = profileMetaCacheRef.current.get(row.user_id);
          const rawSubject = (row.studying_subject || "").trim();
          return {
            userId: row.user_id,
            username: cachedMeta?.username || "student",
            avatarUrl: cachedMeta?.avatarUrl ?? null,
            subject: rawSubject,
            isOnBreak: isLiveBreakStatus(rawSubject),
            startedAtIso: row.studying_started_at as string,
            isPro: cachedMeta?.isPro ?? false,
          };
        })
        .sort(
          (a, b) =>
            new Date(a.startedAtIso).getTime() -
            new Date(b.startedAtIso).getTime()
        );

      setNowMs(now);
      setLiveFriends(activeList);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    const initialTimer = window.setTimeout(() => {
      void loadLiveFriends();
    }, 0);

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadLiveFriends();
      }
    }, 120_000);

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchAtRef.current >= 30_000
      ) {
        void loadLiveFriends();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    const channel = supabase
      .channel(`timer-live-friends-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
        },
        (payload) => {
          const updatedId = (payload.new as { user_id?: string } | null)?.user_id;
          if (updatedId && friendIdsRef.current.has(updatedId)) {
            void loadLiveFriends();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
        },
        () => {
          void loadLiveFriends();
        }
      )
      .subscribe();

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(refreshInterval);
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [userId, loadLiveFriends]);

  useEffect(() => {
    if (liveFriends.length === 0) return;

    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [liveFriends.length]);

  if (!userId) return null;

  if (variant === "minimal") {
    if (liveFriends.length === 0) return null;

    const studyingCount = liveFriends.filter((f) => !f.isOnBreak).length;
    const breakCount = liveFriends.length - studyingCount;
    const onlyBreaks = studyingCount === 0 && breakCount > 0;

    const summaryTitle = liveFriends
      .map(
        (friend) =>
          `@${friend.username} (${friend.isOnBreak ? "On Break" : friend.subject})`
      )
      .join(", ");

    const statusCopy =
      onlyBreaks
        ? `${breakCount} ${breakCount === 1 ? "friend" : "friends"} on break`
        : breakCount > 0
          ? `${studyingCount} studying · ${breakCount} on break`
          : `${studyingCount} ${studyingCount === 1 ? "friend" : "friends"} studying with you`;

    return (
      <div className="mt-8 flex justify-center">
        <div
          title={summaryTitle}
          className={`inline-flex max-w-full items-center gap-2.5 rounded-full border bg-[#111113]/90 px-3.5 py-1.5 ${
            onlyBreaks ? "border-blue-500/30" : "border-emerald-500/25"
          }`}
        >
          <div className="flex -space-x-2">
            {liveFriends.slice(0, 3).map((friend) => (
              <UserAvatar
                key={friend.userId}
                avatarUrl={friend.avatarUrl}
                name={friend.username}
                size="xs"
                className="ring-2 ring-[#111113]"
              />
            ))}
          </div>
          <span
            className={`flex items-center gap-1.5 text-xs font-medium ${
              onlyBreaks ? "text-blue-200" : "text-emerald-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 animate-pulse rounded-full ${
                onlyBreaks ? "bg-blue-400" : "bg-emerald-400"
              }`}
            />
            <span>{statusCopy}</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Friends studying now"
      className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              liveFriends.length > 0
                ? "animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                : "bg-white/25"
            }`}
          />
          <h2 className="truncate text-xs font-semibold text-white sm:text-sm">
            Friends Studying Now
          </h2>
          {liveFriends.length > 0 && (
            <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
              {liveFriends.length} live
            </span>
          )}
        </div>

        <Link
          href="/friends"
          className="shrink-0 text-xs font-medium text-white/60 transition hover:text-white"
        >
          Friends &rarr;
        </Link>
      </div>

      {isLoading ? (
        <p className="mt-2.5 text-xs text-white/45">
          Checking who&apos;s studying...
        </p>
      ) : liveFriends.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {liveFriends.map((friend) => {
            const subjectColor = friend.isOnBreak
              ? "#60a5fa"
              : resolveSubjectColor(friend.subject);
            const elapsedText = formatLiveElapsed(friend.startedAtIso, nowMs);

            return (
              <Link
                key={friend.userId}
                href={getProfileHref(friend)}
                className={`flex items-center justify-between gap-3 rounded-xl border bg-[#09090b] px-3 py-2.5 transition ${
                  friend.isOnBreak
                    ? "border-blue-500/30 hover:border-blue-400/50"
                    : "border-emerald-500/20 hover:border-emerald-400/40"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative shrink-0">
                    <UserAvatar
                      avatarUrl={friend.avatarUrl}
                      name={friend.username}
                      size="xs"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#09090b] ${
                        friend.isOnBreak ? "bg-blue-400" : "bg-emerald-400"
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-white">
                        @{friend.username}
                      </span>
                      {friend.isPro && <ProBadge size="xs" />}
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: subjectColor }}
                      />
                      {friend.isOnBreak ? (
                        <span className="truncate text-[11px] font-medium text-blue-300">
                          ☕ On Break
                        </span>
                      ) : (
                        <span className="truncate text-[11px] text-white/65">
                          {friend.subject}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {elapsedText && (
                  <span
                    className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                      friend.isOnBreak ? "text-blue-400" : "text-emerald-300"
                    }`}
                  >
                    {elapsedText}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="mt-2.5 text-xs text-white/50">
          {totalFriendsCount === 0 ? (
            <>
              No friends yet —{" "}
              <Link
                href="/friends"
                className="font-medium text-emerald-300 transition hover:text-emerald-200 hover:underline"
              >
                add friends
              </Link>{" "}
              to study together live.
            </>
          ) : (
            `None of your ${totalFriendsCount} ${
              totalFriendsCount === 1 ? "friend is" : "friends are"
            } live right now — start your timer to show up live.`
          )}
        </p>
      )}
    </section>
  );
});

export default LiveStudyingFriendsCard;

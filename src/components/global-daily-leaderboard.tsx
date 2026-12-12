"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import { ProBadge } from "@/components/pro-gate-badge";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import UserAvatar from "@/components/user-avatar";
import { isLiveBreakStatus } from "@/lib/break-tracker";
import {
  loadGlobalDailyLeaderboard,
  type GlobalDailyLeaderboardData,
  type GlobalRankEntry,
} from "@/lib/global-rank";
import {
  getProfileEffectById,
  parseProfileEffectBundle,
  type ProfileEffectId,
} from "@/lib/profile-effects";

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe === 0) return "0m";
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${secs}s`;
}

function formatLiveElapsed(startedAtIso: string, nowMs: number): string {
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return "0m";
  const secs = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function resolveExplicitEffectId(
  rawProfileEffect: string | null
): ProfileEffectId | null {
  if (!rawProfileEffect) return null;
  const parsed = parseProfileEffectBundle(rawProfileEffect);
  if (parsed.effectPref === "none" || parsed.effectPref === "auto") {
    return null;
  }
  return getProfileEffectById(parsed.effectPref)?.id ?? null;
}

export default function GlobalDailyLeaderboard({
  currentUserId,
  friendUserIds,
  pendingUserIds,
  onSendFriendRequest,
}: {
  currentUserId: string | null;
  friendUserIds?: Set<string>;
  pendingUserIds?: Set<string>;
  onSendFriendRequest?: (targetUserId: string, username: string) => Promise<void>;
}) {
  const effectsDisabled = useEffectsDisabled();
  const [data, setData] = useState<GlobalDailyLeaderboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "active">("all");
  const [sendingFriendId, setSendingFriendId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchLeaderboard = useCallback(async (manual = false) => {
    if (manual) {
      setIsRefreshing(true);
    }
    const res = await loadGlobalDailyLeaderboard(100);
    setNowMs(Date.now());
    if (res.data) {
      setData(res.data);
      setSchemaMissing(false);
      setLoadError("");
    } else {
      setSchemaMissing(Boolean(res.schemaMissing));
      setLoadError(res.error || "");
    }
    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    if (!currentUserId) return;
    let active = true;

    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await fetchLeaderboard(false);
    };

    void init();

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLeaderboard(false);
      }
    }, 180000);

    const tickInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(refreshInterval);
      window.clearInterval(tickInterval);
    };
  }, [currentUserId, fetchLeaderboard]);

  const filteredEntries = useMemo(() => {
    if (!data) return [] as GlobalRankEntry[];
    const q = searchQuery.trim().toLowerCase().replace(/^@/, "");
    return data.entries.filter((entry) => {
      if (filterMode === "active" && entry.today_seconds <= 0) {
        return false;
      }
      if (q && !entry.username.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, filterMode, searchQuery]);

  const topSeconds = useMemo(() => {
    if (!data || data.entries.length === 0) return 1;
    return Math.max(1, data.entries[0].today_seconds);
  }, [data]);

  const handleAddFriendClick = async (entry: GlobalRankEntry) => {
    if (!onSendFriendRequest || sendingFriendId) return;
    setSendingFriendId(entry.user_id);
    try {
      await onSendFriendRequest(entry.user_id, entry.username);
    } finally {
      setSendingFriendId(null);
    }
  };

  if (isLoading) {
    return (
      <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:mt-7">
        <div className="space-y-3">
          <div className="h-6 w-1/3 animate-pulse rounded-lg bg-white/[0.06]" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-white/[0.05]" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-white/[0.05]" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-white/[0.05]" />
        </div>
      </section>
    );
  }

  if (schemaMissing) {
    return (
      <section className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 sm:mt-7">
        <h2 className="text-base font-semibold text-amber-200">
          Global Daily Rank Migration Pending
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-amber-100/80 sm:text-sm">
          Run{" "}
          <code className="font-mono text-[11px]">
            supabase/migrations/20261201_global_daily_rank.sql
          </code>{" "}
          in your <strong>Supabase Dashboard &rarr; SQL Editor</strong>, then click
          Refresh to see all users ranked globally each day.
        </p>
        <button
          type="button"
          onClick={() => void fetchLeaderboard(true)}
          className="mt-3 h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
        >
          Refresh
        </button>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:mt-7">
        <p className="text-sm text-white/65">
          {loadError || "Unable to load Global Daily Rank right now."}
        </p>
        <button
          type="button"
          onClick={() => void fetchLeaderboard(true)}
          className="mt-3 h-9 rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-semibold text-white/85 transition hover:border-white/30"
        >
          Try Again
        </button>
      </section>
    );
  }

  const myRank = data.my_rank;
  const secondsBehindNext =
    myRank &&
    myRank.rank > 1 &&
    typeof myRank.next_rank_seconds === "number"
      ? Math.max(60, myRank.next_rank_seconds - myRank.today_seconds + 60)
      : null;

  return (
    <section className="mt-5 space-y-4 sm:mt-7">
      {/* COMMUNITY SUMMARY HEADER */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight sm:text-xl">
                Global Daily Rank
              </h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                Resets daily at 00:00 UTC
              </span>
            </div>
            <p className="mt-1 text-xs text-white/55 sm:text-sm">
              Every StudyTracker student ranked by total tracked study time today.
            </p>
          </div>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchLeaderboard(true)}
            className="h-9 shrink-0 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/45">Studying Today</p>
            <p className="mt-1 font-mono text-base font-bold text-emerald-300 tabular-nums sm:text-lg">
              {data.active_today_count}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/45">Total Ranked Users</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
              {data.total_users}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/45">Global Time Today</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
              {formatDuration(data.total_global_seconds)}
            </p>
          </div>
        </div>
      </div>

      {/* YOUR PINNED GLOBAL RANK BANNER */}
      {myRank && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-9 min-w-12 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-400/15 px-2.5 font-mono text-sm font-bold text-emerald-200 tabular-nums">
                #{myRank.rank}
              </span>
              <UserAvatar
                avatarUrl={myRank.avatar_url}
                name={myRank.username}
                size="sm"
                effectId={resolveExplicitEffectId(myRank.profile_effect)}
              />
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-emerald-200 sm:text-sm">
                    Your Global Rank: #{myRank.rank} of {data.total_users}
                  </p>
                  {myRank.is_pro && <ProBadge size="xs" />}
                </div>
                <p className="mt-0.5 text-xs text-white/65">
                  {myRank.rank === 1 && myRank.today_seconds > 0
                    ? "👑 You are #1 in the world on StudyTracker today!"
                    : secondsBehindNext
                      ? `Study ${formatDuration(secondsBehindNext)} more today to pass #${myRank.rank - 1}.`
                      : "Start a session today to climb the global leaderboard."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="rounded-xl border border-white/15 bg-[#09090b] px-3 py-1.5 text-right">
                <p className="text-[10px] uppercase tracking-wide text-white/45">
                  Your Today
                </p>
                <p className="font-mono text-sm font-bold text-white tabular-nums sm:text-base">
                  {formatDuration(myRank.today_seconds)}
                </p>
              </div>
              {myRank.today_seconds === 0 && (
                <Link
                  href="/timer"
                  className="inline-flex h-9 items-center rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  Start Studying &rarr;
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEARCH & FILTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:px-5">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search @username..."
          aria-label="Filter global leaderboard by username"
          className="h-9 min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-xs outline-none focus:border-white/25 sm:text-sm"
        />

        <div className="inline-flex h-9 items-center rounded-xl border border-white/10 bg-[#09090b] p-1 text-xs">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`h-7 rounded-lg px-3 font-medium transition ${
              filterMode === "all"
                ? "bg-white text-black"
                : "text-white/60 hover:text-white"
            }`}
          >
            All Users ({data.entries.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("active")}
            className={`h-7 rounded-lg px-3 font-medium transition ${
              filterMode === "active"
                ? "bg-white text-black"
                : "text-white/60 hover:text-white"
            }`}
          >
            Studied Today ({data.active_today_count})
          </button>
        </div>
      </div>

      {/* RANKED USER LIST */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-8 text-center text-xs text-white/55 sm:text-sm">
          No users match your filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => {
            const rankBadgeClass =
              entry.rank === 1
                ? "border-amber-400/40 bg-amber-400/15 text-amber-300"
                : entry.rank === 2
                  ? "border-zinc-400/35 bg-zinc-400/10 text-zinc-200"
                  : entry.rank === 3
                    ? "border-orange-400/35 bg-orange-400/15 text-orange-300"
                    : "border-white/10 bg-white/[0.04] text-white/60";

            const effectId = resolveExplicitEffectId(entry.profile_effect);
            const cardEffect = getProfileEffectById(effectId);
            const profileHref = entry.is_self
              ? "/profile"
              : entry.has_custom_username
                ? `/profile?u=${encodeURIComponent(entry.username)}`
                : `/profile?id=${encodeURIComponent(entry.user_id)}`;
            const progressPct =
              entry.today_seconds > 0
                ? Math.max((entry.today_seconds / topSeconds) * 100, 4)
                : 0;
            const isFriend = Boolean(friendUserIds?.has(entry.user_id));
            const isPending = Boolean(pendingUserIds?.has(entry.user_id));
            const isLive = Boolean(
              entry.studying_subject && entry.studying_started_at
            );

            return (
              <div
                key={entry.user_id}
                className={`relative overflow-hidden rounded-2xl border ${
                  !effectsDisabled && cardEffect
                    ? `${cardEffect.borderClass} ${
                        entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                      }`
                    : entry.is_self
                      ? "border-white/25 bg-[#151518]"
                      : "border-white/[0.08] bg-[#111113]"
                }`}
              >
                <ProfileEffectOverlay effectId={effectId} />

                <div className="relative z-10 p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <span
                          className={`inline-flex h-7 min-w-8 shrink-0 items-center justify-center rounded-lg border px-1.5 font-mono text-xs font-bold tabular-nums ${rankBadgeClass}`}
                        >
                          #{entry.rank}
                        </span>

                        <Link href={profileHref} className="shrink-0">
                          <UserAvatar
                            avatarUrl={entry.avatar_url}
                            name={entry.username}
                            size="sm"
                            effectId={effectId}
                          />
                        </Link>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={profileHref}
                              className="truncate font-mono text-sm font-bold text-white transition hover:underline sm:text-base"
                            >
                              @{entry.username}
                            </Link>
                            {entry.is_pro && <ProBadge size="xs" />}
                            {entry.is_self && (
                              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/90">
                                You
                              </span>
                            )}
                            {!entry.is_self && isFriend && (
                              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Friend
                              </span>
                            )}
                            {!entry.is_self && !isFriend && isPending && (
                              <span className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/65">
                                Pending
                              </span>
                            )}
                            <ProfileEffectPill effectId={effectId} />
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {isLive &&
                              entry.studying_started_at &&
                              (isLiveBreakStatus(entry.studying_subject) ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2 py-0.5 text-[11px] text-blue-300 tabular-nums">
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
                                  ☕ <strong>On Break</strong> &middot;{" "}
                                  {formatLiveElapsed(
                                    entry.studying_started_at,
                                    nowMs
                                  )}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300 tabular-nums">
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                                  Studying <strong>{entry.studying_subject}</strong>{" "}
                                  &middot;{" "}
                                  {formatLiveElapsed(
                                    entry.studying_started_at,
                                    nowMs
                                  )}
                                </span>
                              ))}
                            {entry.top_subject && (
                              <span className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-0.5 text-[11px] text-white/70">
                                Top: {entry.top_subject}
                              </span>
                            )}
                            {entry.sessions_count > 0 && (
                              <span className="text-[11px] text-white/45 tabular-nums">
                                {entry.sessions_count}{" "}
                                {entry.sessions_count === 1
                                  ? "session"
                                  : "sessions"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                      <div className="rounded-xl border border-white/15 bg-[#09090b] px-3 py-1.5 text-left sm:min-w-28 sm:text-right">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                          Today
                        </p>
                        <p className="font-mono text-sm font-bold text-white tabular-nums sm:text-base">
                          {formatDuration(entry.today_seconds)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Link
                          href={profileHref}
                          className="inline-flex h-8 items-center rounded-lg border border-white/12 bg-white/[0.03] px-2.5 text-xs font-medium text-white/80 transition hover:border-white/25 hover:text-white"
                        >
                          Profile
                        </Link>

                        {!entry.is_self &&
                          !isFriend &&
                          !isPending &&
                          onSendFriendRequest && (
                            <button
                              type="button"
                              disabled={sendingFriendId === entry.user_id}
                              onClick={() => void handleAddFriendClick(entry)}
                              className="h-8 rounded-lg bg-white px-2.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                            >
                              {sendingFriendId === entry.user_id
                                ? "Sending..."
                                : "+ Add"}
                            </button>
                          )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-white transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChampionQuoteBanner, {
  type ChampionQuoteInfo,
} from "@/components/champion-quote-banner";
import { useNotifications } from "@/components/notification-provider";
import NameplateEffect, {
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import { ProBadge } from "@/components/pro-gate-badge";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import UserAvatar from "@/components/user-avatar";
import { isLiveBreakStatus, parseLiveBreakStatus } from "@/lib/break-tracker";
import { formatCountryBadge } from "@/lib/country-format";
import { getStudyDayDate, toCalendarDateKey } from "@/lib/study-day";
import {
  encodeDailyChampionQuote,
  parseDailyChampionQuote,
  type ChampionQuoteDraft,
} from "@/lib/champion-quote";
import {
  loadGlobalDailyLeaderboard,
  type GlobalDailyLeaderboardData,
  type GlobalRankEntry,
} from "@/lib/global-rank";
import { uploadImageDataUrlToStorage } from "@/lib/media-storage";
import { resolveDisplayNameplateFromProfileEffect } from "@/lib/nameplate-effects";
import {
  getProfileEffectById,
  parseProfileEffectBundle,
  type ProfileEffectId,
} from "@/lib/profile-effects";
import { supabase } from "@/lib/supabase";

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

const MAX_GLOBAL_PAST_DAYS = 89;

function getStudyOffsetDate(daysAgo: number): Date {
  const base = getStudyDayDate(new Date());
  base.setHours(12, 0, 0, 0);
  base.setDate(base.getDate() - Math.max(0, Math.floor(daysAgo)));
  return base;
}

function getStudyDateKeyForOffset(daysAgo: number): string {
  return toCalendarDateKey(getStudyOffsetDate(daysAgo));
}

function formatStudyDayShort(daysAgo: number): string {
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return getStudyOffsetDate(daysAgo).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatStudyDayFull(daysAgo: number): string {
  const dateObj = getStudyOffsetDate(daysAgo);
  const formatted = dateObj.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return `Yesterday · ${formatted}`;
  return formatted;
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
  const { toast } = useNotifications();
  const effectsDisabled = useEffectsDisabled();
  const [data, setData] = useState<GlobalDailyLeaderboardData | null>(null);
  const [selectedDayOffset, setSelectedDayOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [pastDaysMigrationPending, setPastDaysMigrationPending] =
    useState(false);
  const [loadError, setLoadError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "active">("all");
  const [sendingFriendId, setSendingFriendId] = useState<string | null>(null);
  const [isSavingQuote, setIsSavingQuote] = useState(false);
  const [fetchedChampionQuote, setFetchedChampionQuote] = useState<{
    userId: string;
    raw: string | null;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dayCacheRef = useRef<Map<number, GlobalDailyLeaderboardData>>(new Map());
  const selectedDayOffsetRef = useRef(0);

  const fetchLeaderboard = useCallback(
    async (dayOffset = 0, manual = false) => {
      if (manual) {
        setIsRefreshing(true);
      }
      const res = await loadGlobalDailyLeaderboard(100, dayOffset);
      if (selectedDayOffsetRef.current !== dayOffset) {
        if (res.data) {
          dayCacheRef.current.set(dayOffset, res.data);
        }
        return;
      }
      setNowMs(Date.now());
      if (res.data) {
        dayCacheRef.current.set(dayOffset, res.data);
        setData(res.data);
        setSchemaMissing(false);
        setPastDaysMigrationPending(false);
        setLoadError("");
      } else {
        setSchemaMissing(Boolean(res.schemaMissing));
        setPastDaysMigrationPending(Boolean(res.pastDaysMigrationPending));
        setLoadError(res.error || "");
      }
      setIsLoading(false);
      setIsRefreshing(false);
    },
    []
  );

  const handleSelectDay = useCallback(
    (nextOffset: number) => {
      const clamped = Math.max(
        0,
        Math.min(MAX_GLOBAL_PAST_DAYS, Math.floor(nextOffset) || 0)
      );
      selectedDayOffsetRef.current = clamped;
      setSelectedDayOffset(clamped);
      setPastDaysMigrationPending(false);
      const cached = dayCacheRef.current.get(clamped);
      if (cached) {
        setData(cached);
        if (clamped === 0) {
          void fetchLeaderboard(0, true);
        }
        return;
      }
      void fetchLeaderboard(clamped, true);
    },
    [fetchLeaderboard]
  );

  const handlePickStudyDate = useCallback(
    (dateValue: string) => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
      if (!match) return;
      const todayNoonMs = getStudyOffsetDate(0).getTime();
      const pickedNoonMs = new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        12,
        0,
        0,
        0
      ).getTime();
      if (Number.isNaN(pickedNoonMs)) return;
      const diffDays = Math.round((todayNoonMs - pickedNoonMs) / 86_400_000);
      handleSelectDay(diffDays);
    },
    [handleSelectDay]
  );

  useEffect(() => {
    if (!currentUserId) return;
    let active = true;

    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await fetchLeaderboard(0, false);
    };

    void init();

    const refreshInterval = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        selectedDayOffsetRef.current === 0
      ) {
        void fetchLeaderboard(0, false);
      }
    }, 300000);

    const tickInterval = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        selectedDayOffsetRef.current === 0
      ) {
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

  const globalChampion =
    selectedDayOffset === 0
      ? (data?.entries.find((e) => e.rank === 1 && e.today_seconds > 0) ?? null)
      : null;

  useEffect(() => {
    const championId = globalChampion?.user_id ?? null;
    if (!championId || globalChampion?.champion_quote !== undefined) return;
    let active = true;

    const loadQuoteFallback = async () => {
      const { data: quoteRow, error } = await supabase
        .from("profiles")
        .select("champion_quote")
        .eq("user_id", championId)
        .maybeSingle();

      if (!active || error) return;
      setFetchedChampionQuote({
        userId: championId,
        raw:
          typeof quoteRow?.champion_quote === "string"
            ? quoteRow.champion_quote
            : null,
      });
    };

    void loadQuoteFallback();
    return () => {
      active = false;
    };
  }, [globalChampion?.user_id, globalChampion?.champion_quote]);

  const handleSaveGlobalQuote = async (
    draftQuote: ChampionQuoteDraft
  ): Promise<boolean> => {
    if (!currentUserId || !globalChampion?.is_self || isSavingQuote) {
      return false;
    }
    setIsSavingQuote(true);

    const finalImageUrl = draftQuote.imageUrl
      ? await uploadImageDataUrlToStorage(
          currentUserId,
          "quote",
          draftQuote.imageUrl
        )
      : null;
    const payloadQuote = encodeDailyChampionQuote(
      draftQuote.text,
      finalImageUrl
    );

    const { error } = await supabase
      .from("profiles")
      .update({ champion_quote: payloadQuote })
      .eq("user_id", currentUserId);

    setIsSavingQuote(false);

    if (error) {
      if (error.message.includes("champion_quote") || error.code === "42703") {
        toast.error(
          "SQL setup required",
          "Run supabase-groups-setup.sql in Supabase SQL Editor first."
        );
      } else {
        toast.error("Could not save champion quote", error.message);
      }
      return false;
    }

    setFetchedChampionQuote({
      userId: currentUserId,
      raw: payloadQuote,
    });
    setData((prev) => {
      if (!prev) return prev;
      const updatedEntries = prev.entries.map((entry) =>
        entry.user_id === currentUserId
          ? { ...entry, champion_quote: payloadQuote }
          : entry
      );
      const updatedMyRank =
        prev.my_rank && prev.my_rank.user_id === currentUserId
          ? { ...prev.my_rank, champion_quote: payloadQuote }
          : prev.my_rank;
      const next = {
        ...prev,
        entries: updatedEntries,
        my_rank: updatedMyRank,
      };
      dayCacheRef.current.set(0, next);
      return next;
    });

    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(
          `studytracker_friends_cache_v1_${currentUserId}`
        );
      } catch {
        // Ignore storage quota errors
      }
    }

    toast.success(
      payloadQuote
        ? "Global #1 champion quote updated! 👑"
        : "Champion quote & photo cleared"
    );
    return true;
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
          onClick={() => void fetchLeaderboard(selectedDayOffset, true)}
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
          onClick={() => void fetchLeaderboard(selectedDayOffset, true)}
          className="mt-3 h-9 rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-semibold text-white/85 transition hover:border-white/30"
        >
          Try Again
        </button>
      </section>
    );
  }

  const isViewingPastDay = selectedDayOffset > 0;
  const selectedDateKey = getStudyDateKeyForOffset(selectedDayOffset);
  const todayStudyDateKey = getStudyDateKeyForOffset(0);
  const minStudyDateKey = getStudyDateKeyForOffset(MAX_GLOBAL_PAST_DAYS);
  const selectedDayShortLabel = formatStudyDayShort(selectedDayOffset);
  const selectedDayFullLabel = formatStudyDayFull(selectedDayOffset);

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
                Resets daily at 4:00 AM
              </span>
            </div>
            <p className="mt-1 text-xs text-white/55 sm:text-sm">
              {isViewingPastDay
                ? `Global rankings for ${selectedDayFullLabel}.`
                : "Every StudyTracker student ranked by total tracked study time today."}
            </p>
          </div>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchLeaderboard(selectedDayOffset, true)}
            className="h-9 shrink-0 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
          >
            {isRefreshing ? "Loading..." : "Refresh"}
          </button>
        </div>

        {/* UTC DAY SWITCHER FOR PAST DAYS */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedDayOffset >= MAX_GLOBAL_PAST_DAYS || isRefreshing}
              onClick={() => handleSelectDay(selectedDayOffset + 1)}
              aria-label="Previous day"
              title="Previous day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#111113] text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              &larr;
            </button>

            <input
              type="date"
              aria-label="Global leaderboard date"
              value={selectedDateKey}
              min={minStudyDateKey}
              max={todayStudyDateKey}
              disabled={isRefreshing}
              onChange={(e) => handlePickStudyDate(e.target.value)}
              className="h-7 rounded-lg border border-white/10 bg-[#111113] px-2 text-xs font-medium text-white outline-none transition [color-scheme:dark] focus:border-white/30"
            />

            <button
              type="button"
              disabled={selectedDayOffset === 0 || isRefreshing}
              onClick={() => handleSelectDay(selectedDayOffset - 1)}
              aria-label="Next day"
              title="Next day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#111113] text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              &rarr;
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => handleSelectDay(0)}
              className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition ${
                selectedDayOffset === 0
                  ? "bg-white text-black"
                  : "border border-white/10 bg-[#111113] text-white/65 hover:text-white"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => handleSelectDay(1)}
              className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition ${
                selectedDayOffset === 1
                  ? "bg-white text-black"
                  : "border border-white/10 bg-[#111113] text-white/65 hover:text-white"
              }`}
            >
              Yesterday
            </button>
            {selectedDayOffset > 1 && (
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-200">
                {selectedDayShortLabel} UTC
              </span>
            )}
          </div>
        </div>

        {pastDaysMigrationPending && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
            <span>
              Run{" "}
              <code className="font-mono text-[11px]">
                supabase/migrations/20261212_global_rank_past_days.sql
              </code>{" "}
              in Supabase SQL Editor to enable past-day Global rankings.
            </span>
            <button
              type="button"
              onClick={() => handleSelectDay(0)}
              className="rounded-lg bg-amber-300 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-200"
            >
              Back to Today
            </button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/45">
              {isViewingPastDay ? `Active (${selectedDayShortLabel})` : "Studying Today"}
            </p>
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
            <p className="text-[11px] text-white/45">
              {isViewingPastDay
                ? `Global (${selectedDayShortLabel})`
                : "Global Time Today"}
            </p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
              {formatDuration(data.total_global_seconds)}
            </p>
          </div>
        </div>
      </div>

      {/* GLOBAL #1 DAILY CHAMPION QUOTE BANNER */}
      {!isViewingPastDay && (
        <ChampionQuoteBanner
          scopeLabel="Global #1"
          champion={(() => {
            if (!globalChampion) return null;
            const rawQuote =
              fetchedChampionQuote?.userId === globalChampion.user_id
                ? fetchedChampionQuote.raw
                : (globalChampion.champion_quote ?? null);
            const parsedQuote = parseDailyChampionQuote(rawQuote, true, {
              acceptUtcToday: true,
            });
            const info: ChampionQuoteInfo = {
              username: globalChampion.username,
              avatarUrl: globalChampion.avatar_url,
              effectId: resolveExplicitEffectId(globalChampion.profile_effect),
              isSelf: globalChampion.is_self,
              scoreLabel: `${formatDuration(globalChampion.today_seconds)} today`,
              quote: parsedQuote.text,
              imageUrl: parsedQuote.imageUrl,
            };
            return info;
          })()}
          onSaveQuote={handleSaveGlobalQuote}
          isSaving={isSavingQuote}
        />
      )}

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
                    Your Global Rank
                    {isViewingPastDay ? ` (${selectedDayShortLabel})` : ""}: #
                    {myRank.rank} of {data.total_users}
                  </p>
                  {myRank.is_pro && <ProBadge size="xs" />}
                </div>
                <p className="mt-0.5 text-xs text-white/65">
                  {myRank.rank === 1 && myRank.today_seconds > 0
                    ? isViewingPastDay
                      ? `👑 You finished #1 in the world on ${selectedDayShortLabel}!`
                      : "👑 You are #1 in the world on StudyTracker today!"
                    : secondsBehindNext
                      ? isViewingPastDay
                        ? `${formatDuration(secondsBehindNext)} behind #${myRank.rank - 1} on ${selectedDayShortLabel}.`
                        : `Study ${formatDuration(secondsBehindNext)} more today to pass #${myRank.rank - 1}.`
                      : isViewingPastDay
                        ? `No sessions logged on ${selectedDayShortLabel}.`
                        : "Start a session today to climb the global leaderboard."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="rounded-xl border border-white/15 bg-[#09090b] px-3 py-1.5 text-right">
                <p className="text-[10px] uppercase tracking-wide text-white/45">
                  {isViewingPastDay ? `Your ${selectedDayShortLabel}` : "Your Today"}
                </p>
                <p className="font-mono text-sm font-bold text-white tabular-nums sm:text-base">
                  {formatDuration(myRank.today_seconds)}
                </p>
              </div>
              {!isViewingPastDay && myRank.today_seconds === 0 && (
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
            Studied {isViewingPastDay ? selectedDayShortLabel : "Today"} ({data.active_today_count})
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
            const nameplateId = !cardEffect
              ? resolveDisplayNameplateFromProfileEffect(entry.profile_effect)
              : null;
            const nameplateBorderClass = getNameplateBorderClass(nameplateId);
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
            const isLive =
              !isViewingPastDay &&
              Boolean(entry.studying_subject && entry.studying_started_at);

            return (
              <div
                key={entry.user_id}
                className={`relative overflow-hidden rounded-2xl border ${
                  !effectsDisabled && cardEffect
                    ? `${cardEffect.borderClass} ${
                        entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                      }`
                    : !effectsDisabled && nameplateBorderClass
                      ? `${nameplateBorderClass} ${
                          entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                        }`
                      : entry.is_self
                        ? "border-white/25 bg-[#151518]"
                        : "border-white/[0.08] bg-[#111113]"
                }`}
              >
                <ProfileEffectOverlay effectId={effectId} />
                {!cardEffect && (
                  <NameplateEffect effectId={nameplateId} variant="card" />
                )}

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
                            {(() => {
                              const badge = formatCountryBadge(entry.country_code);
                              if (!badge) return null;
                              return (
                                <span
                                  title={badge.name}
                                  className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/75"
                                >
                                  <span aria-hidden="true">{badge.flag}</span>
                                  <span>{badge.name}</span>
                                </span>
                              );
                            })()}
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
                              (isLiveBreakStatus(entry.studying_subject) ? (() => {
                                const brk = parseLiveBreakStatus(entry.studying_subject);
                                return (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2 py-0.5 text-[11px] text-blue-300 tabular-nums">
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
                                  {brk.emoji} <strong>{brk.label}</strong> &middot;{" "}
                                  {formatLiveElapsed(
                                    entry.studying_started_at,
                                    nowMs
                                  )}
                                </span>
                                );
                              })() : (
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
                          {isViewingPastDay ? selectedDayShortLabel : "Today"}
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

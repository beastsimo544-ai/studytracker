"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import UserAvatar from "@/components/user-avatar";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import {
  acceptStudyDuo,
  canUseMonthlyStreakRescue,
  computeDuoSharedStreak,
  fetchUserStudyDuos,
  recordMonthlyStreakRescue,
  removeStudyDuo,
  requestStudyDuo,
  type StudyDuoRow,
} from "@/lib/study-duos";

export type DuoFriendSummary = {
  user_id: string;
  username: string;
  avatar_url: string | null;
};

export type DuoSessionRow = {
  user_id: string;
  duration: number;
  created_at: string;
};

function formatCompactMinutes(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export default function StudyDuosCard({
  currentUserId,
  friends,
  sessions,
  onCheerNudge,
}: {
  currentUserId: string;
  friends: DuoFriendSummary[];
  sessions: DuoSessionRow[];
  onCheerNudge: (friendId: string, friendUsername: string) => Promise<void>;
}) {
  const { toast } = useNotifications();
  const [duos, setDuos] = useState<StudyDuoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [selectedFriendId, setSelectedFriendId] = useState("");
  const [minMinutes, setMinMinutes] = useState(30);
  const [isMutating, setIsMutating] = useState(false);
  const [nudgingFriendId, setNudgingFriendId] = useState<string | null>(null);
  const [rescueTick, setRescueTick] = useState(0);

  const loadDuos = useCallback(async () => {
    const res = await fetchUserStudyDuos(currentUserId);
    if (res.setupRequired) {
      setSetupRequired(true);
      setDuos([]);
    } else {
      setSetupRequired(false);
      setDuos(res.duos);
    }
    setIsLoading(false);
  }, [currentUserId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadDuos();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadDuos]);

  const friendById = useMemo(() => {
    const map: Record<string, DuoFriendSummary> = {};
    for (const f of friends) {
      map[f.user_id] = f;
    }
    return map;
  }, [friends]);

  const sessionsByUserId = useMemo(() => {
    const map: Record<string, DuoSessionRow[]> = {};
    for (const s of sessions) {
      if (!map[s.user_id]) map[s.user_id] = [];
      map[s.user_id].push(s);
    }
    return map;
  }, [sessions]);

  const activeOrPendingPartnerIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of duos) {
      set.add(d.user_a === currentUserId ? d.user_b : d.user_a);
    }
    return set;
  }, [duos, currentUserId]);

  const availableFriends = useMemo(
    () => friends.filter((f) => !activeOrPendingPartnerIds.has(f.user_id)),
    [friends, activeOrPendingPartnerIds]
  );

  const effectiveFriendId =
    selectedFriendId &&
    availableFriends.some((f) => f.user_id === selectedFriendId)
      ? selectedFriendId
      : availableFriends[0]?.user_id || "";

  const activeDuos = duos.filter((d) => d.status === "active");
  const pendingIncoming = duos.filter(
    (d) => d.status === "pending" && d.requested_by !== currentUserId
  );
  const pendingOutgoing = duos.filter(
    (d) => d.status === "pending" && d.requested_by === currentUserId
  );

  const handleRequestDuo = async () => {
    if (!effectiveFriendId || isMutating) return;
    setIsMutating(true);
    const res = await requestStudyDuo(
      currentUserId,
      effectiveFriendId,
      minMinutes
    );
    setIsMutating(false);

    if (!res.ok) {
      toast.info("Could not send Duo invite", res.error);
      return;
    }

    triggerHaptic("success");
    toast.success("Study Duo invite sent!");
    await loadDuos();
  };

  const handleAcceptDuo = async (duoId: number) => {
    if (isMutating) return;
    setIsMutating(true);
    const res = await acceptStudyDuo(duoId);
    setIsMutating(false);
    if (!res.ok) {
      toast.error("Could not accept Duo", res.error);
      return;
    }
    triggerHaptic("success");
    playSubtleCue("goal");
    toast.success("Study Duo locked in! 🔥");
    await loadDuos();
  };

  const handleRemoveDuo = async (duoId: number) => {
    if (isMutating) return;
    setIsMutating(true);
    const res = await removeStudyDuo(duoId);
    setIsMutating(false);
    if (!res.ok) {
      toast.error("Could not update Duo", res.error);
      return;
    }
    await loadDuos();
  };

  if (friends.length === 0 && duos.length === 0) {
    return null;
  }

  return (
    <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            🔥 Duo Accountability Streaks
          </h2>
          <p className="mt-0.5 text-xs text-white/50">
            Lock in a 2-person daily streak — both partners must study each day to keep the flame alive.
          </p>
        </div>
        {activeDuos.length > 0 && (
          <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
            {activeDuos.length} active {activeDuos.length === 1 ? "duo" : "duos"}
          </span>
        )}
      </div>

      {setupRequired ? (
        <p className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          Run <code>supabase/migrations/20261212_study_duos.sql</code> in Supabase SQL Editor to enable Study Duos.
        </p>
      ) : isLoading ? (
        <div className="st-skeleton mt-3 h-16 w-full rounded-xl" />
      ) : (
        <div className="mt-3.5 space-y-2.5">
          {pendingIncoming.map((duo) => {
            const partnerId =
              duo.user_a === currentUserId ? duo.user_b : duo.user_a;
            const partner = friendById[partnerId];
            return (
              <div
                key={duo.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    avatarUrl={partner?.avatar_url}
                    name={partner?.username || "friend"}
                    size="xs"
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      @{partner?.username || "friend"} invited you to a Study Duo
                    </p>
                    <p className="text-[11px] text-emerald-200/80">
                      Daily target: {duo.daily_min_minutes}m+ each
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleAcceptDuo(duo.id)}
                    className="h-8 rounded-lg bg-emerald-400 px-3 text-xs font-semibold text-black hover:bg-emerald-300"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleRemoveDuo(duo.id)}
                    className="h-8 rounded-lg border border-white/15 px-2.5 text-xs text-white/65 hover:text-white"
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}

          {activeDuos.map((duo) => {
            const partnerId =
              duo.user_a === currentUserId ? duo.user_b : duo.user_a;
            const partner = friendById[partnerId];
            const partnerUsername = partner?.username || "partner";
            const stats = computeDuoSharedStreak(
              sessionsByUserId[currentUserId] || [],
              sessionsByUserId[partnerId] || [],
              duo.daily_min_minutes
            );

            return (
              <div
                key={duo.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    avatarUrl={partner?.avatar_url}
                    name={partnerUsername}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white">
                        You × @{partnerUsername}
                      </p>
                      <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200 tabular-nums">
                        🔥 {stats.sharedStreak}d Duo
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                      <span
                        className={
                          stats.myHitToday
                            ? "text-emerald-300"
                            : "text-white/55"
                        }
                      >
                        You: {stats.myHitToday ? "✓" : "⏳"}{" "}
                        {formatCompactMinutes(stats.myTodaySeconds)} /{" "}
                        {duo.daily_min_minutes}m
                      </span>
                      <span className="text-white/25">·</span>
                      <span
                        className={
                          stats.partnerHitToday
                            ? "text-emerald-300"
                            : "text-amber-200/80"
                        }
                      >
                        @{partnerUsername}: {stats.partnerHitToday ? "✓" : "⏳"}{" "}
                        {formatCompactMinutes(stats.partnerTodaySeconds)} /{" "}
                        {duo.daily_min_minutes}m
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {stats.partnerTodaySeconds === 0 &&
                    stats.sharedStreak > 0 &&
                    (() => {
                      void rescueTick;
                      const available = canUseMonthlyStreakRescue(
                        currentUserId,
                        partnerId
                      );
                      return available ? (
                        <button
                          type="button"
                          disabled={nudgingFriendId === partnerId}
                          onClick={async () => {
                            triggerHaptic("success");
                            recordMonthlyStreakRescue(currentUserId, partnerId);
                            setRescueTick((t) => t + 1);
                            setNudgingFriendId(partnerId);
                            await onCheerNudge(partnerId, partnerUsername);
                            setNudgingFriendId(null);
                            toast.success(
                              `🛟 Streak rescue vouched for @${partnerUsername}!`,
                              "Monthly 1/mo accountability pact rescue recorded."
                            );
                          }}
                          className="h-8 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
                        >
                          🛟 Rescue
                        </button>
                      ) : (
                        <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-white/45">
                          🛟 Rescued
                        </span>
                      );
                    })()}
                  {!stats.partnerHitToday && (
                    <button
                      type="button"
                      disabled={nudgingFriendId === partnerId}
                      onClick={async () => {
                        setNudgingFriendId(partnerId);
                        await onCheerNudge(partnerId, partnerUsername);
                        setNudgingFriendId(null);
                      }}
                      className="h-8 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      🔥 Nudge
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleRemoveDuo(duo.id)}
                    className="h-8 rounded-lg border border-white/10 px-2.5 text-xs text-white/45 transition hover:border-rose-500/30 hover:text-rose-300"
                  >
                    End
                  </button>
                </div>
              </div>
            );
          })}

          {pendingOutgoing.map((duo) => {
            const partnerId =
              duo.user_a === currentUserId ? duo.user_b : duo.user_a;
            const partner = friendById[partnerId];
            return (
              <div
                key={duo.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#09090b]/70 px-3.5 py-2 text-xs text-white/60"
              >
                <span>
                  ⏳ Duo invite sent to @{partner?.username || "friend"} ({duo.daily_min_minutes}m/day)
                </span>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void handleRemoveDuo(duo.id)}
                  className="text-[11px] text-white/45 hover:text-rose-300"
                >
                  Cancel
                </button>
              </div>
            );
          })}

          {availableFriends.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={effectiveFriendId}
                onChange={(e) => setSelectedFriendId(e.target.value)}
                className="h-9 flex-1 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none sm:max-w-[220px]"
              >
                {availableFriends.map((f) => (
                  <option key={f.user_id} value={f.user_id}>
                    @{f.username}
                  </option>
                ))}
              </select>

              <select
                value={minMinutes}
                onChange={(e) => setMinMinutes(Number(e.target.value) || 30)}
                className="h-9 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none"
              >
                <option value={15}>15m / day min</option>
                <option value={30}>30m / day min</option>
                <option value={60}>60m / day min</option>
              </select>

              <button
                type="button"
                disabled={isMutating || !effectiveFriendId}
                onClick={() => void handleRequestDuo()}
                className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
              >
                + Start Duo
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

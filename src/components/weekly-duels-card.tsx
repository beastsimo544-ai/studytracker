"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import UserAvatar from "@/components/user-avatar";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  archiveExpiredDuels,
  createWeeklyDuel,
  evaluateWeeklyDuel,
  loadDuelRivalryRecords,
  loadWeeklyDuels,
  removeWeeklyDuel,
  type DuelRivalryMap,
  type WeeklyDuel,
  type WeeklyDuelMetric,
} from "@/lib/weekly-duels";

type DuelFriend = {
  user_id: string;
  username: string;
  avatar_url: string | null;
};

type DuelSession = {
  user_id: string;
  duration: number;
  created_at: string;
};

function formatHours(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export default function WeeklyDuelsCard({
  currentUserId,
  friends,
  sessions,
  onCheerNudge,
}: {
  currentUserId: string;
  friends: DuelFriend[];
  sessions: DuelSession[];
  onCheerNudge: (friendId: string, friendUsername: string) => Promise<void>;
}) {
  const { toast } = useNotifications();
  const [duels, setDuels] = useState<WeeklyDuel[]>(() =>
    loadWeeklyDuels(currentUserId)
  );
  const [rivalryRecords, setRivalryRecords] = useState<DuelRivalryMap>(() =>
    loadDuelRivalryRecords(currentUserId)
  );
  const archivedOnceRef = useRef(false);
  const [selectedOpponentId, setSelectedOpponentId] = useState("");
  const [selectedMetric, setSelectedMetric] =
    useState<WeeklyDuelMetric>("hours");
  const [nudgingId, setNudgingId] = useState<string | null>(null);

  const friendById = useMemo(() => {
    const map: Record<string, DuelFriend> = {};
    for (const f of friends) {
      map[f.user_id] = f;
    }
    return map;
  }, [friends]);

  const sessionsByUser = useMemo(() => {
    const map: Record<string, DuelSession[]> = {};
    for (const s of sessions) {
      if (!map[s.user_id]) map[s.user_id] = [];
      map[s.user_id].push(s);
    }
    return map;
  }, [sessions]);

  useEffect(() => {
    if (archivedOnceRef.current || !currentUserId || sessions.length === 0) return;
    archivedOnceRef.current = true;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const result = archiveExpiredDuels(currentUserId, sessionsByUser);
      if (result.archivedCount > 0) {
        setDuels(result.duels);
        setRivalryRecords(result.records);
        toast.info(
          `🏁 ${result.archivedCount} weekly ${result.archivedCount === 1 ? "duel" : "duels"} settled!`,
          "All-time rivalry records updated for the new week."
        );
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserId, sessions.length, sessionsByUser, toast]);

  const availableFriends = useMemo(() => {
    const activeSet = new Set(duels.map((d) => d.opponentId));
    return friends.filter((f) => !activeSet.has(f.user_id));
  }, [friends, duels]);

  if (friends.length === 0 && duels.length === 0) {
    return null;
  }

  const handleCreate = () => {
    const targetId = selectedOpponentId || availableFriends[0]?.user_id;
    if (!targetId) return;
    triggerHaptic("success");
    const next = createWeeklyDuel(currentUserId, targetId, selectedMetric);
    setDuels(next);
    setSelectedOpponentId("");
    const oppName = friendById[targetId]?.username || "friend";
    toast.success(
      `⚔️ Weekly Duel started vs @${oppName}`,
      selectedMetric === "hours"
        ? "Most study hours this week wins!"
        : "Highest average Focus Score this week wins!"
    );
    // Notify the opponent in the background without blocking UI
    void onCheerNudge(targetId, oppName).catch(() => {
      // Non-blocking notification
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white sm:text-base">
            ⚔️ 1v1 Weekly Study Duels
          </h2>
          <p className="mt-0.5 text-xs text-white/50">
            Track a live head-to-head race against any friend using this week&apos;s hours or Focus Score.
          </p>
        </div>
        <span className="rounded-full border border-violet-400/30 bg-violet-500/12 px-2.5 py-0.5 text-[10px] font-semibold text-violet-200">
          {duels.length}/5 Active
        </span>
      </div>

      {duels.length > 0 && (
        <div className="mt-4 space-y-3">
          {duels.map((duel) => {
            const opp = friendById[duel.opponentId];
            const oppName = opp?.username || "opponent";
            const ev = evaluateWeeklyDuel(
              duel,
              sessionsByUser[currentUserId] || [],
              sessionsByUser[duel.opponentId] || []
            );

            const myLabel =
              duel.metric === "hours"
                ? formatHours(ev.mySeconds)
                : `${ev.myAvgFocusScore}%`;
            const oppLabel =
              duel.metric === "hours"
                ? formatHours(ev.opponentSeconds)
                : `${ev.opponentAvgFocusScore}%`;

            return (
              <div
                key={duel.id}
                className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      avatarUrl={opp?.avatar_url}
                      name={oppName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
                        <span>You vs @{oppName}</span>
                        <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/70">
                          {duel.metric === "hours" ? "Hours" : "Focus Score"}
                        </span>
                        {(() => {
                          const rec = rivalryRecords[duel.opponentId];
                          if (!rec || rec.wins + rec.losses + rec.ties === 0) {
                            return null;
                          }
                          return (
                            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums">
                              🏆 {rec.wins}–{rec.losses}
                              {rec.ties > 0 ? `–${rec.ties}` : ""} all-time
                            </span>
                          );
                        })()}
                      </p>
                      <p className="mt-0.5 text-[11px] text-white/50">
                        <span
                          className={
                            ev.leader === "self"
                              ? "font-semibold text-emerald-300"
                              : ev.leader === "opponent"
                                ? "font-semibold text-amber-300"
                                : "text-white/65"
                          }
                        >
                          {ev.leader === "self" ? "👑 " : ""}
                          {ev.marginLabel}
                        </span>{" "}
                        · {ev.daysLeft}d left
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={nudgingId === duel.opponentId}
                      onClick={async () => {
                        setNudgingId(duel.opponentId);
                        await onCheerNudge(duel.opponentId, oppName);
                        setNudgingId(null);
                      }}
                      className="h-7 rounded-lg border border-amber-400/30 bg-amber-500/12 px-2.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                    >
                      🔥 Cheer
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDuels(removeWeeklyDuel(currentUserId, duel.id))
                      }
                      className="h-7 rounded-lg border border-white/10 px-2 text-[11px] text-white/45 transition hover:border-rose-500/30 hover:text-rose-300"
                    >
                      End
                    </button>
                  </div>
                </div>

                {/* Head-to-head tug-of-war bar */}
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="font-semibold text-emerald-300">
                      You: {myLabel}
                    </span>
                    <span className="font-semibold text-violet-300">
                      @{oppName}: {oppLabel}
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${ev.mySharePct}%` }}
                    />
                    <div
                      className="h-full bg-violet-400 transition-all duration-300"
                      style={{ width: `${100 - ev.mySharePct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {availableFriends.length > 0 && duels.length < 5 && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2 pt-1">
          <select
            value={selectedOpponentId || availableFriends[0]?.user_id || ""}
            onChange={(e) => setSelectedOpponentId(e.target.value)}
            className="h-9 min-w-[140px] flex-1 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-emerald-400/50"
          >
            {availableFriends.map((f) => (
              <option key={f.user_id} value={f.user_id}>
                @{f.username}
              </option>
            ))}
          </select>

          <select
            value={selectedMetric}
            onChange={(e) =>
              setSelectedMetric(e.target.value as WeeklyDuelMetric)
            }
            className="h-9 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-emerald-400/50"
          >
            <option value="hours">Most Hours</option>
            <option value="focus_score">Focus Score %</option>
          </select>

          <button
            type="button"
            onClick={handleCreate}
            className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            Start Duel
          </button>
        </div>
      )}
    </section>
  );
}

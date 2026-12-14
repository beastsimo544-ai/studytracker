"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import { toStudyDayKey } from "@/lib/study-day";
import {
  addStudyReward,
  deleteStudyReward,
  evaluateStudyRewards,
  loadStudyRewardsState,
  REWARD_EMOJI_OPTIONS,
  STUDY_REWARDS_UPDATED_EVENT,
  toggleClaimStudyReward,
  updateStudyReward,
  type StudyRewardItem,
  type StudyRewardsState,
} from "@/lib/study-rewards";

function formatShortTarget(totalSeconds: number): string {
  const mins = Math.max(1, Math.round(totalSeconds / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

const StudyRewardsCard = memo(function StudyRewardsCard({
  userId,
  studiedSecondsToday,
  variant = "full",
}: {
  userId: string | null;
  studiedSecondsToday: number;
  variant?: "full" | "compact";
}) {
  const [state, setState] = useState<StudyRewardsState>({
    rewards: [],
    claimedByDay: {},
  });
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formHours, setFormHours] = useState(2);
  const [formMinutes, setFormMinutes] = useState(0);
  const [formEmoji, setFormEmoji] = useState("🍫");
  const [formTitle, setFormTitle] = useState("");

  const reloadRewards = useCallback(() => {
    setState(loadStudyRewardsState(userId));
  }, [userId]);

  useEffect(() => {
    const t = window.setTimeout(reloadRewards, 0);
    const onSync = () => reloadRewards();
    window.addEventListener(STUDY_REWARDS_UPDATED_EVENT, onSync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, onSync);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(STUDY_REWARDS_UPDATED_EVENT, onSync);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, onSync);
    };
  }, [reloadRewards]);

  const todayKey = toStudyDayKey(new Date());
  const claimedToday = useMemo(
    () => state.claimedByDay[todayKey] ?? [],
    [state.claimedByDay, todayKey]
  );

  const summary = useMemo(
    () =>
      evaluateStudyRewards(state.rewards, studiedSecondsToday, claimedToday),
    [state.rewards, studiedSecondsToday, claimedToday]
  );

  const openAddForm = () => {
    setEditingId(null);
    setFormHours(2);
    setFormMinutes(0);
    setFormEmoji("🍫");
    setFormTitle("");
    setShowForm(true);
  };

  const openEditForm = (item: StudyRewardItem) => {
    setEditingId(item.id);
    setFormHours(Math.floor(item.targetMinutes / 60));
    setFormMinutes(item.targetMinutes % 60);
    setFormEmoji(item.emoji);
    setFormTitle(item.title);
    setShowForm(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const totalMinutes = Math.min(
      960,
      Math.max(15, formHours * 60 + formMinutes)
    );
    if (!formTitle.trim()) return;
    triggerHaptic("success");
    if (editingId) {
      setState(
        updateStudyReward(userId, editingId, {
          targetMinutes: totalMinutes,
          title: formTitle,
          emoji: formEmoji,
        })
      );
    } else {
      setState(
        addStudyReward(userId, {
          targetMinutes: totalMinutes,
          title: formTitle,
          emoji: formEmoji,
        })
      );
    }
    setShowForm(false);
    setEditingId(null);
    setFormTitle("");
  };

  const handleClaim = (id: string) => {
    const nextState = toggleClaimStudyReward(userId, id, todayKey);
    setState(nextState);
    const nowClaimed = (nextState.claimedByDay[todayKey] ?? []).includes(id);
    triggerHaptic(nowClaimed ? "success" : "light");
    if (nowClaimed) {
      playSubtleCue("goal");
    }
  };

  if (variant === "compact") {
    if (summary.items.length === 0) {
      return (
        <div className="mx-auto mt-2.5 hidden max-w-lg items-center justify-between rounded-xl border border-white/[0.06] bg-[#09090b]/70 px-3 py-2 text-[11px] text-white/50 sm:flex">
          <span>🎁 Set custom study rewards (e.g. 2h → Chocolate)</span>
          <Link
            href="/dashboard#study-rewards"
            className="shrink-0 font-semibold text-amber-300 hover:underline"
          >
            Add Reward &rarr;
          </Link>
        </div>
      );
    }

    const readyReward =
      summary.items.find((item) => item.unlocked && !item.claimed) ?? null;
    const focusReward = readyReward ?? summary.nextReward ?? summary.items[summary.items.length - 1];

    return (
      <div className="mx-auto mt-2.5 max-w-lg rounded-xl border border-amber-400/20 bg-[#09090b]/85 px-3.5 py-2">
        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">{focusReward.emoji}</span>
            <span className="truncate font-semibold text-white">
              {focusReward.title}
            </span>
            <span className="shrink-0 rounded-full border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-white/65">
              {formatShortTarget(focusReward.targetSeconds)}
            </span>
          </div>

          {focusReward.unlocked ? (
            <button
              type="button"
              onClick={() => handleClaim(focusReward.id)}
              className={`h-7 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition ${
                focusReward.claimed
                  ? "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "bg-amber-300 text-black hover:bg-amber-200"
              }`}
            >
              {focusReward.claimed ? "Claimed ✓" : "Claim Reward"}
            </button>
          ) : (
            <span className="shrink-0 text-[11px] font-medium text-amber-200/85">
              {formatShortTarget(focusReward.remainingSeconds)} left
            </span>
          )}
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${focusReward.progressPct}%`,
              backgroundColor: focusReward.unlocked ? "#10b981" : "#fbbf24",
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <section
      id="study-rewards"
      className="st-cv-section mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:mt-5 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="text-base">
            🎁
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white sm:text-base">
                Daily Study Rewards
              </h2>
              <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                Resets 4 AM
              </span>
            </div>
            <p className="text-[11px] text-white/50 tabular-nums">
              {summary.items.length === 0
                ? "Define your own rewards for hitting daily study hours"
                : `${summary.claimedCount + summary.unlockedUnclaimedCount}/${summary.items.length} unlocked today`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              setEditingId(null);
            } else {
              openAddForm();
            }
          }}
          className="h-8 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/22"
        >
          {showForm ? "Cancel" : "+ Add Reward"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSaveForm}
          className="mt-3.5 space-y-3 rounded-xl border border-white/10 bg-[#09090b] p-3.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-white/60">
              After studying:
            </span>
            <input
              type="number"
              min={0}
              max={16}
              value={formHours}
              onChange={(e) =>
                setFormHours(Math.min(16, Math.max(0, Number(e.target.value) || 0)))
              }
              aria-label="Reward target hours"
              className="h-8 w-14 rounded-lg border border-white/15 bg-[#111113] px-2 text-center text-xs tabular-nums text-white outline-none"
            />
            <span className="text-[11px] text-white/50">h</span>
            <input
              type="number"
              min={0}
              max={59}
              step={5}
              value={formMinutes}
              onChange={(e) =>
                setFormMinutes(
                  Math.min(59, Math.max(0, Number(e.target.value) || 0))
                )
              }
              aria-label="Reward target minutes"
              className="h-8 w-14 rounded-lg border border-white/15 bg-[#111113] px-2 text-center text-xs tabular-nums text-white outline-none"
            />
            <span className="text-[11px] text-white/50">m</span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {REWARD_EMOJI_OPTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setFormEmoji(emoji)}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-sm transition ${
                  formEmoji === emoji
                    ? "border-amber-400/60 bg-amber-500/20"
                    : "border-white/10 bg-[#111113] hover:border-white/25"
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              maxLength={80}
              required
              placeholder="Your reward (e.g. Eat chocolate, Play 1 game of Valorant)..."
              className="h-9 flex-1 rounded-xl border border-white/15 bg-[#111113] px-3 text-xs text-white placeholder-white/35 outline-none focus:border-amber-400/50"
            />
            <button
              type="submit"
              disabled={!formTitle.trim()}
              className="h-9 shrink-0 rounded-xl bg-amber-300 px-4 text-xs font-semibold text-black transition hover:bg-amber-200 disabled:opacity-40"
            >
              {editingId ? "Save Changes" : "Save Reward"}
            </button>
          </div>
        </form>
      )}

      {summary.items.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-white/12 bg-[#09090b]/70 p-3.5">
          <p className="text-xs text-white/60">
            Reward yourself when you hit milestones today — tap a quick example or
            write your own:
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {[
              { emoji: "🍫", targetMinutes: 120, title: "Eat chocolate" },
              { emoji: "🎮", targetMinutes: 240, title: "Play 1 game" },
            ].map((ex) => (
              <button
                key={ex.title}
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setState(addStudyReward(userId, ex));
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/12 bg-[#111113] px-3 text-xs font-medium text-white/80 transition hover:border-amber-400/45 hover:text-amber-200"
              >
                <span>{ex.emoji}</span>
                <span>
                  {ex.targetMinutes / 60}h &rarr; {ex.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {summary.items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3 transition ${
                item.claimed
                  ? "border-emerald-500/25 bg-emerald-500/[0.05]"
                  : item.unlocked
                    ? "border-amber-400/40 bg-amber-500/[0.08]"
                    : "border-white/[0.08] bg-[#09090b]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="text-base">
                    {item.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white/80 tabular-nums">
                        {formatShortTarget(item.targetSeconds)}
                      </span>
                      <span
                        className={`truncate text-xs font-semibold sm:text-sm ${
                          item.claimed
                            ? "text-white/55 line-through"
                            : "text-white"
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  {item.unlocked ? (
                    <button
                      type="button"
                      onClick={() => handleClaim(item.id)}
                      className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition ${
                        item.claimed
                          ? "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "bg-amber-300 text-black hover:bg-amber-200"
                      }`}
                    >
                      {item.claimed ? "Claimed ✓" : "Claim ✓"}
                    </button>
                  ) : (
                    <span className="text-[11px] font-medium text-white/50">
                      {formatShortTarget(item.remainingSeconds)} left
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditForm(item)}
                    className="h-7 rounded-lg border border-white/10 px-2 text-[11px] text-white/55 transition hover:border-white/25 hover:text-white"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete reward ${item.title}`}
                    onClick={() => {
                      setState(deleteStudyReward(userId, item.id));
                    }}
                    className="h-7 px-1 text-xs text-white/35 transition hover:text-rose-300"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${item.progressPct}%`,
                    backgroundColor: item.unlocked ? "#10b981" : "#fbbf24",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
});

export default StudyRewardsCard;

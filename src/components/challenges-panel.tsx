"use client";

import { useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import ProfileEffectOverlay from "@/components/profile-effect-overlay";
import UserAvatar from "@/components/user-avatar";
import {
  acceptChallenge,
  completeAndClaimChallengeReward,
  computeChallengeProgress,
  createFriendChallenge,
  createGroupChallenge,
  declineChallenge,
  deleteChallenge,
  type ChallengeMode,
  type ChallengeParticipantRow,
  type ChallengeProfileRef,
  type ChallengeScope,
  type ChallengeSessionSample,
  type StudyChallengeRow,
} from "@/lib/challenges";
import {
  CHALLENGE_EFFECTS,
  getProfileEffectById,
  type ProfileEffectId,
} from "@/lib/profile-effects";

export type FriendOption = {
  userId: string;
  username: string;
  avatarUrl: string | null;
};

function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return `${safe}s`;
}

function formatTimeRemaining(endsAtIso: string | null, nowMs: number): string {
  if (!endsAtIso) return "Open race";
  const endMs = new Date(endsAtIso).getTime();
  if (Number.isNaN(endMs)) return "Open race";
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) return "Ended";

  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (days > 0) return `${days}d ${remHours}h left`;
  if (totalHours > 0) return `${totalHours}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  return `${mins}m left`;
}

export default function ChallengesPanel({
  scope,
  groupId = null,
  groupName = null,
  currentUserId,
  acceptedFriends = [],
  profileLookup,
  sessions,
  challenges,
  participants,
  setupRequired,
  unlockedChallengeEffects,
  onRefresh,
  onUnlockedEffectsChange,
  onEquipEffect,
}: {
  scope: ChallengeScope;
  groupId?: number | null;
  groupName?: string | null;
  currentUserId: string;
  acceptedFriends?: FriendOption[];
  profileLookup: Record<string, ChallengeProfileRef>;
  sessions: ChallengeSessionSample[];
  challenges: StudyChallengeRow[];
  participants: ChallengeParticipantRow[];
  setupRequired: boolean;
  unlockedChallengeEffects: ProfileEffectId[];
  onRefresh: () => Promise<void> | void;
  onUnlockedEffectsChange: (nextEffects: ProfileEffectId[]) => void;
  onEquipEffect: (effectId: ProfileEffectId) => Promise<void> | void;
}) {
  const { toast } = useNotifications();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [busyChallengeId, setBusyChallengeId] = useState<number | null>(null);

  // Create form state
  const [targetFriendId, setTargetFriendId] = useState("");
  const [mode, setMode] = useState<ChallengeMode>("race");
  const [title, setTitle] = useState("");
  const [targetHoursInput, setTargetHoursInput] = useState("10");
  const [durationHours, setDurationHours] = useState<number | null>(168);
  const [rewardEffectId, setRewardEffectId] = useState<ProfileEffectId>(
    CHALLENGE_EFFECTS[0]?.id ?? "getsuga_eclipse"
  );
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!targetFriendId && acceptedFriends.length > 0) {
      const timer = window.setTimeout(() => {
        setTargetFriendId(acceptedFriends[0].userId);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [acceptedFriends, targetFriendId]);

  const unlockedSet = useMemo(
    () => new Set<ProfileEffectId>(unlockedChallengeEffects),
    [unlockedChallengeEffects]
  );

  const scopedChallenges = useMemo(() => {
    return challenges.filter((c) => {
      if (c.scope !== scope) return false;
      if (scope === "group") {
        return c.group_id === groupId;
      }
      return true;
    });
  }, [challenges, scope, groupId]);

  const computedList = useMemo(() => {
    return scopedChallenges.map((c) =>
      computeChallengeProgress(
        c,
        participants,
        sessions,
        profileLookup,
        currentUserId,
        nowMs
      )
    );
  }, [
    scopedChallenges,
    participants,
    sessions,
    profileLookup,
    currentUserId,
    nowMs,
  ]);

  const incomingInvites = computedList.filter(
    (item) =>
      item.challenge.status === "pending" &&
      item.viewerParticipant?.status === "pending"
  );

  const outgoingPending = computedList.filter(
    (item) =>
      item.challenge.status === "pending" &&
      item.challenge.creator_id === currentUserId &&
      item.viewerParticipant?.status !== "pending"
  );

  const activeChallenges = computedList.filter(
    (item) =>
      item.challenge.status === "active" ||
      (item.challenge.status === "completed" && item.canClaimReward)
  );

  const completedChallenges = computedList.filter(
    (item) =>
      item.challenge.status === "completed" && !item.canClaimReward
  );

  const handleOpenCreate = () => {
    if (scope === "friend" && acceptedFriends.length === 0) {
      toast.info(
        "Add a friend first",
        "Accept or add a friend below before sending a 1v1 challenge."
      );
      return;
    }

    const firstLocked = CHALLENGE_EFFECTS.find((e) => !unlockedSet.has(e.id));
    setRewardEffectId(
      firstLocked?.id ?? CHALLENGE_EFFECTS[0]?.id ?? "getsuga_eclipse"
    );
    setTargetFriendId(acceptedFriends[0]?.userId ?? "");
    setMode("race");
    setTitle(scope === "group" ? "Group Study Sprint" : "Study Duel");
    setTargetHoursInput("10");
    setDurationHours(168);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;

    const parsedHours = Number(targetHoursInput);
    if (!Number.isFinite(parsedHours) || parsedHours < 0.25) {
      toast.error("Invalid goal", "Enter at least 0.25 hours (15 minutes).");
      return;
    }

    const cleanedTitle =
      title.trim() ||
      (scope === "group"
        ? `${groupName || "Group"} ${parsedHours}h Challenge`
        : `${parsedHours}h Study Duel`);
    const targetMinutes = Math.round(parsedHours * 60);

    setIsCreating(true);
    const res =
      scope === "friend"
        ? await createFriendChallenge({
            creatorId: currentUserId,
            friendId: targetFriendId,
            title: cleanedTitle,
            targetMinutes,
            durationHours,
            rewardEffectId,
          })
        : await createGroupChallenge({
            creatorId: currentUserId,
            groupId: groupId as number,
            title: cleanedTitle,
            mode,
            targetMinutes,
            durationHours,
            rewardEffectId,
          });
    setIsCreating(false);

    if (res.error) {
      toast.error("Could not create challenge", res.error);
      return;
    }

    setIsCreateOpen(false);
    toast.success(
      scope === "friend" ? "Challenge sent!" : "Group challenge launched!",
      scope === "friend"
        ? "Waiting for your friend to accept."
        : "Members can accept & join now."
    );
    await onRefresh();
  };

  const handleAccept = async (challenge: StudyChallengeRow) => {
    setBusyChallengeId(challenge.id);
    const res = await acceptChallenge(challenge, currentUserId);
    setBusyChallengeId(null);

    if (res.error) {
      toast.error("Could not accept challenge", res.error);
      return;
    }

    toast.success("Challenge accepted!", "Every minute studied now counts toward the goal.");
    await onRefresh();
  };

  const handleDecline = async (challenge: StudyChallengeRow) => {
    setBusyChallengeId(challenge.id);
    const res = await declineChallenge(challenge, currentUserId);
    setBusyChallengeId(null);

    if (res.error) {
      toast.error("Could not decline challenge", res.error);
      return;
    }

    toast.info("Challenge declined");
    await onRefresh();
  };

  const handleDelete = async (challengeId: number) => {
    setBusyChallengeId(challengeId);
    const res = await deleteChallenge(challengeId);
    setBusyChallengeId(null);

    if (res.error) {
      toast.error("Could not cancel challenge", res.error);
      return;
    }

    toast.info("Challenge removed");
    await onRefresh();
  };

  const handleClaimReward = async (
    challenge: StudyChallengeRow,
    winnerId: string | null,
    andEquip: boolean
  ) => {
    setBusyChallengeId(challenge.id);
    const res = await completeAndClaimChallengeReward({
      challenge,
      userId: currentUserId,
      winnerId,
      existingUnlockedEffects: unlockedChallengeEffects,
    });
    setBusyChallengeId(null);

    if (res.error) {
      toast.error("Could not claim reward", res.error);
      return;
    }

    onUnlockedEffectsChange(res.nextUnlockedEffects);

    if (res.rewardEffectId && andEquip) {
      await onEquipEffect(res.rewardEffectId);
    }

    const effectDef = res.rewardEffectId
      ? getProfileEffectById(res.rewardEffectId)
      : null;

    toast.success(
      effectDef
        ? `Unlocked ${effectDef.name}!`
        : "Challenge reward unlocked!",
      andEquip
        ? "Equipped automatically to your profile."
        : "Find it inside Customize Profile → Challenges."
    );

    await onRefresh();
  };

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold tracking-tight text-white sm:text-lg">
              {scope === "group"
                ? `${groupName || "Group"} Challenges`
                : "Friend Challenges"}
            </h2>
            {(activeChallenges.length > 0 || incomingInvites.length > 0) && (
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
                {activeChallenges.length} active
                {incomingInvites.length > 0
                  ? ` · ${incomingInvites.length} invite${incomingInvites.length === 1 ? "" : "s"}`
                  : ""}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-white/55">
            Set a study hour goal, accept challenges, and race to unlock
            exclusive Bleach, Evangelion, FMA &amp; Cyberpunk effects.
          </p>
        </div>

        <button
          type="button"
          disabled={setupRequired}
          onClick={handleOpenCreate}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>+ New Challenge</span>
        </button>
      </div>

      {setupRequired ? (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          Run{" "}
          <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px]">
            supabase/migrations/20261129_challenges_and_effects.sql
          </code>{" "}
          in Supabase SQL Editor to activate Challenges &amp; 10 Reward Effects.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Incoming Pending Invites */}
          {incomingInvites.map((item) => {
            const reward = getProfileEffectById(item.challenge.reward_effect_id);
            const creatorName =
              profileLookup[item.challenge.creator_id]?.username || "friend";
            const busy = busyChallengeId === item.challenge.id;

            return (
              <div
                key={item.challenge.id}
                className="relative overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#0b0c10] p-4"
              >
                {reward && (
                  <ProfileEffectOverlay
                    effectId={reward.id}
                    ignoreGlobalDisable
                  />
                )}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                        Challenge Invite
                      </span>
                      <span className="text-xs text-white/65">
                        from <strong className="text-white">@{creatorName}</strong>
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm font-bold text-white sm:text-base">
                      {item.challenge.title}
                    </p>
                    <p className="mt-0.5 text-xs text-white/65">
                      Goal:{" "}
                      <strong className="font-mono text-white">
                        {formatDurationShort(item.targetSeconds)}
                      </strong>
                      {item.challenge.duration_hours
                        ? ` · ${item.challenge.duration_hours}h window`
                        : " · Open race"}{" "}
                      · Reward:{" "}
                      <strong className="text-white">
                        {reward?.name ?? "Challenge Effect"}
                      </strong>
                      {reward?.inspiration ? ` (${reward.inspiration})` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAccept(item.challenge)}
                      className="h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                    >
                      {busy ? "..." : "Accept Challenge"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecline(item.challenge)}
                      className="h-9 rounded-xl border border-white/15 bg-black/40 px-3 text-xs font-medium text-white/75 transition hover:border-white/30 hover:text-white disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Outgoing Pending Invites (waiting for friend acceptance) */}
          {outgoingPending.map((item) => {
            const reward = getProfileEffectById(item.challenge.reward_effect_id);
            const opponent = item.participants.find(
              (p) => p.userId !== currentUserId
            );
            const busy = busyChallengeId === item.challenge.id;

            return (
              <div
                key={item.challenge.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090b] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-white">
                      {item.challenge.title}
                    </span>
                    <span className="rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/60">
                      Waiting for @{opponent?.username || "friend"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-white/50">
                    Goal: {formatDurationShort(item.targetSeconds)} · Reward:{" "}
                    {reward?.name ?? "Challenge Effect"}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(item.challenge.id)}
                  className="h-8 rounded-lg border border-white/12 px-3 text-xs text-white/60 transition hover:border-rose-500/35 hover:text-rose-300 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            );
          })}

          {/* Active & Claimable Challenges */}
          {activeChallenges.length === 0 &&
          incomingInvites.length === 0 &&
          outgoingPending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/12 bg-[#09090b]/60 p-5 text-center">
              <p className="text-xs font-medium text-white/70 sm:text-sm">
                No active challenges yet.
              </p>
              <p className="mt-1 text-xs text-white/45">
                Start a challenge to race a friend or rally your study group to
                unlock custom animated effects.
              </p>
            </div>
          ) : (
            activeChallenges.map((item) => {
              const { challenge } = item;
              const reward = getProfileEffectById(challenge.reward_effect_id);
              const accepted = item.participants.filter(
                (p) => p.status === "accepted"
              );
              const notJoinedGroupMember =
                scope === "group" &&
                (!item.viewerParticipant ||
                  item.viewerParticipant.status !== "accepted");
              const busy = busyChallengeId === challenge.id;

              return (
                <article
                  key={challenge.id}
                  className={`relative overflow-hidden rounded-2xl border bg-[#0b0c0f] p-4 sm:p-5 ${
                    reward ? reward.borderClass : "border-white/12"
                  }`}
                >
                  {/* Subtle Reward Effect Aura Header */}
                  {reward && (
                    <ProfileEffectOverlay
                      effectId={reward.id}
                      ignoreGlobalDisable
                    />
                  )}

                  <div className="relative z-10">
                    {/* Top Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/80">
                            {challenge.mode === "coop"
                              ? "Co-op Goal"
                              : "1st to Target"}
                          </span>

                          <span className="rounded-full border border-white/15 bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white/75 tabular-nums">
                            {formatTimeRemaining(challenge.ends_at, nowMs)}
                          </span>

                          {reward && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reward.badgeClass}`}
                            >
                              <span>{reward.icon}</span>
                              <span>{reward.name}</span>
                              {reward.inspiration && (
                                <span className="opacity-75">
                                  · {reward.inspiration}
                                </span>
                              )}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-2 text-base font-bold tracking-tight text-white sm:text-lg">
                          {challenge.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        {notJoinedGroupMember && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAccept(challenge)}
                            className="h-8 rounded-lg bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                          >
                            {busy ? "..." : "Accept & Join"}
                          </button>
                        )}

                        {challenge.creator_id === currentUserId &&
                          challenge.status !== "completed" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDelete(challenge.id)}
                              className="h-8 rounded-lg border border-white/15 bg-black/50 px-2.5 text-[11px] text-white/60 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                      </div>
                    </div>

                    {/* Co-op Combined Bar */}
                    {challenge.mode === "coop" && (
                      <div className="mt-3.5 rounded-xl border border-white/10 bg-black/55 p-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white/85">
                            Combined Group Progress
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {formatDurationShort(item.teamStudiedSeconds)} /{" "}
                            {formatDurationShort(item.targetSeconds)} (
                            {item.teamProgressPercent}%)
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${item.teamProgressPercent}%`,
                              backgroundColor: reward?.accentHex ?? "#10b981",
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Participant Progress Bars */}
                    <div className="mt-3.5 space-y-2.5">
                      {accepted.map((p, idx) => {
                        const isLeader =
                          challenge.mode === "race" &&
                          idx === 0 &&
                          p.studiedSeconds > 0;
                        const isSelf = p.userId === currentUserId;

                        return (
                          <div
                            key={p.userId}
                            className="rounded-xl border border-white/10 bg-black/50 px-3 py-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <UserAvatar
                                  avatarUrl={p.avatarUrl}
                                  name={p.username}
                                  size="xs"
                                />
                                <span className="truncate font-mono text-xs font-semibold text-white">
                                  @{p.username}
                                </span>
                                {isSelf && (
                                  <span className="rounded bg-white/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white/80">
                                    You
                                  </span>
                                )}
                                {isLeader && (
                                  <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                    Leading
                                  </span>
                                )}
                              </div>

                              <span className="shrink-0 font-mono text-xs text-white/85 tabular-nums">
                                {formatDurationShort(p.studiedSeconds)}
                                {challenge.mode === "race"
                                  ? ` / ${formatDurationShort(item.targetSeconds)} (${p.progressPercent}%)`
                                  : ""}
                              </span>
                            </div>

                            {challenge.mode === "race" && (
                              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{
                                    width: `${p.progressPercent}%`,
                                    backgroundColor:
                                      isLeader && reward
                                        ? reward.accentHex
                                        : isSelf
                                          ? "#ffffff"
                                          : "rgba(255,255,255,0.45)",
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Claim Reward Banner */}
                    {item.canClaimReward && reward && (
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-3">
                        <div>
                          <p className="text-xs font-bold text-emerald-200 sm:text-sm">
                            Challenge Complete — You Unlocked {reward.name}!
                          </p>
                          <p className="mt-0.5 text-[11px] text-emerald-100/80">
                            {reward.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleClaimReward(
                                challenge,
                                item.leaderUserId ?? currentUserId,
                                true
                              )
                            }
                            className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                          >
                            {busy ? "Claiming..." : "Claim & Equip Effect"}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleClaimReward(
                                challenge,
                                item.leaderUserId ?? currentUserId,
                                false
                              )
                            }
                            className="h-9 rounded-xl border border-white/20 bg-black/40 px-3 text-xs font-medium text-white transition hover:bg-black/60 disabled:opacity-50"
                          >
                            Claim Only
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}

          {/* Completed Challenges History */}
          {completedChallenges.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowCompleted((prev) => !prev)}
                className="text-xs font-medium text-white/55 hover:text-white"
              >
                {showCompleted
                  ? `Hide completed (${completedChallenges.length})`
                  : `Show completed challenges (${completedChallenges.length})`}
              </button>

              {showCompleted && (
                <div className="mt-2.5 space-y-2">
                  {completedChallenges.slice(0, 5).map((item) => {
                    const reward = getProfileEffectById(
                      item.challenge.reward_effect_id
                    );
                    const winnerName =
                      item.challenge.winner_id &&
                      profileLookup[item.challenge.winner_id]?.username
                        ? `@${profileLookup[item.challenge.winner_id].username}`
                        : item.challenge.mode === "coop"
                          ? "Group Goal Met"
                          : "Completed";
                    const userOwnsReward =
                      reward && unlockedSet.has(reward.id);

                    return (
                      <div
                        key={item.challenge.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#09090b] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">
                            {item.challenge.title}
                          </span>
                          <span className="ml-2 text-white/50">
                            · Winner: {winnerName}
                            {reward ? ` · ${reward.icon} ${reward.name}` : ""}
                          </span>
                        </div>

                        {userOwnsReward && reward && (
                          <button
                            type="button"
                            onClick={() => onEquipEffect(reward.id)}
                            className="h-7 rounded-lg border border-white/15 px-2.5 text-[11px] font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
                          >
                            Equip
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE CHALLENGE MODAL */}
      {isCreateOpen && (
        <div
          onClick={() => setIsCreateOpen(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-challenge-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/12 bg-[#111113] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="create-challenge-title"
                  className="text-lg font-bold text-white"
                >
                  {scope === "group"
                    ? `New Challenge for ${groupName || "Group"}`
                    : "Challenge a Friend"}
                </h2>
                <p className="mt-0.5 text-xs text-white/55">
                  Pick a study goal and choose an exclusive animated reward
                  effect.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="h-8 rounded-lg border border-white/12 px-3 text-xs font-medium text-white/70 hover:text-white"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
              {scope === "friend" ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-white/70">
                    Challenge Friend
                  </label>
                  <select
                    value={targetFriendId}
                    onChange={(e) => setTargetFriendId(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-white/12 bg-[#09090b] px-3 text-sm text-white outline-none focus:border-white/30"
                  >
                    {acceptedFriends.map((f) => (
                      <option key={f.userId} value={f.userId}>
                        @{f.username}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-white/70">
                    Challenge Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode("race")}
                      className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                        mode === "race"
                          ? "border-white/40 bg-white text-black"
                          : "border-white/12 bg-[#09090b] text-white/75 hover:border-white/25"
                      }`}
                    >
                      <p className="font-bold">Race (1st to target)</p>
                      <p
                        className={`mt-0.5 text-[11px] ${
                          mode === "race" ? "text-black/70" : "text-white/45"
                        }`}
                      >
                        First member to finish wins the effect.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode("coop")}
                      className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                        mode === "coop"
                          ? "border-white/40 bg-white text-black"
                          : "border-white/12 bg-[#09090b] text-white/75 hover:border-white/25"
                      }`}
                    >
                      <p className="font-bold">Co-op (Team goal)</p>
                      <p
                        className={`mt-0.5 text-[11px] ${
                          mode === "coop" ? "text-black/70" : "text-white/45"
                        }`}
                      >
                        Everyone combines hours; all contributors unlock it.
                      </p>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-white/70">
                  Challenge Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Finals Lock-In Duel"
                  required
                  className="h-10 w-full rounded-xl border border-white/12 bg-[#09090b] px-3.5 text-sm text-white outline-none focus:border-white/30"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-white/70">
                    Target Hours
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[2, 5, 10, 20, 40].map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setTargetHoursInput(String(hrs))}
                        className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition ${
                          targetHoursInput === String(hrs)
                            ? "border-white/40 bg-white text-black"
                            : "border-white/12 bg-[#09090b] text-white/70 hover:text-white"
                        }`}
                      >
                        {hrs}h
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0.25}
                      max={500}
                      step={0.25}
                      value={targetHoursInput}
                      onChange={(e) => setTargetHoursInput(e.target.value)}
                      className="h-8 w-20 rounded-lg border border-white/12 bg-[#09090b] px-2.5 font-mono text-xs text-white outline-none focus:border-white/30"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-white/70">
                    Time Limit
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: "No limit", hours: null },
                      { label: "24h", hours: 24 },
                      { label: "3d", hours: 72 },
                      { label: "7d", hours: 168 },
                      { label: "14d", hours: 336 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDurationHours(opt.hours)}
                        className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition ${
                          durationHours === opt.hours
                            ? "border-white/40 bg-white text-black"
                            : "border-white/12 bg-[#09090b] text-white/70 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 10 Challenge Reward Effects Picker */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-white/70">
                    Reward Effect ({CHALLENGE_EFFECTS.length} Exclusive)
                  </label>
                  <span className="text-[11px] text-white/45">
                    Bleach · Evangelion · FMA · Cyberpunk
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
                  {CHALLENGE_EFFECTS.map((effect) => {
                    const selected = rewardEffectId === effect.id;
                    const alreadyOwned = unlockedSet.has(effect.id);

                    return (
                      <button
                        key={effect.id}
                        type="button"
                        onClick={() => setRewardEffectId(effect.id)}
                        className={`relative overflow-hidden rounded-xl border p-3 text-left transition ${
                          selected
                            ? `${effect.borderClass} bg-white/[0.08] ring-2 ring-white/60`
                            : "border-white/10 bg-[#09090b] hover:border-white/25"
                        }`}
                      >
                        <ProfileEffectOverlay
                          effectId={effect.id}
                          ignoreGlobalDisable
                          intensity={selected ? "strong" : "normal"}
                        />

                        <div className="relative z-10 flex items-center justify-between gap-1">
                          <span className="text-base">{effect.icon}</span>
                          {alreadyOwned ? (
                            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                              Owned
                            </span>
                          ) : selected ? (
                            <span className="rounded-full bg-white px-2 py-0.5 text-[9px] font-bold text-black">
                              Selected
                            </span>
                          ) : null}
                        </div>

                        <div className="relative z-10 mt-1.5">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-white/75">
                            {effect.inspiration}
                          </p>
                          <p className="text-xs font-bold text-white">
                            {effect.name}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[10px] text-white/65">
                            {effect.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="h-10 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/80 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                >
                  {isCreating
                    ? "Creating..."
                    : scope === "friend"
                      ? "Send Challenge"
                      : "Start Group Challenge"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

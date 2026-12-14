import {
  getProfileEffectById,
  notifyChallengeEffectsUpdated,
  sanitizeUnlockedChallengeEffects,
  type ProfileEffectId,
} from "@/lib/profile-effects";
import { supabase } from "@/lib/supabase";

export type ChallengeScope = "friend" | "group";
export type ChallengeMode = "race" | "coop";
export type ChallengeStatus =
  | "pending"
  | "active"
  | "completed"
  | "declined"
  | "cancelled";
export type ParticipantStatus = "pending" | "accepted" | "declined";

export type StudyChallengeRow = {
  id: number;
  scope: ChallengeScope;
  mode: ChallengeMode;
  group_id: number | null;
  creator_id: string;
  title: string;
  target_minutes: number;
  duration_hours: number | null;
  reward_effect_id: string;
  status: ChallengeStatus;
  started_at: string | null;
  ends_at: string | null;
  winner_id: string | null;
  completed_at: string | null;
  created_at: string;
};

export type ChallengeParticipantRow = {
  id: number;
  challenge_id: number;
  user_id: string;
  status: ParticipantStatus;
  reward_claimed: boolean;
  joined_at: string;
};

export type ChallengeProfileRef = {
  username: string;
  avatarUrl: string | null;
};

export type ChallengeSessionSample = {
  user_id: string;
  duration: number;
  created_at: string;
};

export type ChallengeParticipantProgress = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  status: ParticipantStatus;
  rewardClaimed: boolean;
  studiedSeconds: number;
  progressPercent: number;
};

export type ChallengeWithProgress = {
  challenge: StudyChallengeRow;
  participants: ChallengeParticipantProgress[];
  targetSeconds: number;
  teamStudiedSeconds: number;
  teamProgressPercent: number;
  leaderUserId: string | null;
  eligibleWinnerIds: string[];
  hasExpired: boolean;
  goalReached: boolean;
  canClaimReward: boolean;
  viewerParticipant: ChallengeParticipantProgress | null;
};

export function isChallengeTableMissingError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("study_challenge"))
  );
}

export async function fetchUnlockedChallengeEffectsForUsers(
  userIds: string[]
): Promise<Record<string, ProfileEffectId[]>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("user_id, unlocked_effects")
      .in("user_id", uniqueIds);

    if (error || !Array.isArray(data)) {
      return {};
    }

    const out: Record<string, ProfileEffectId[]> = {};
    for (const row of data as Array<{
      user_id?: string;
      unlocked_effects?: unknown;
    }>) {
      if (typeof row.user_id === "string") {
        out[row.user_id] = sanitizeUnlockedChallengeEffects(
          row.unlocked_effects
        );
      }
    }
    return out;
  } catch {
    return {};
  }
}

const CHALLENGE_COLUMNS =
  "id, scope, mode, group_id, creator_id, title, target_minutes, duration_hours, reward_effect_id, status, started_at, ends_at, winner_id, completed_at, created_at";
const CHALLENGE_PARTICIPANT_COLUMNS =
  "id, challenge_id, user_id, status, reward_claimed, joined_at";

export async function fetchUserChallenges(
  userId: string,
  groupIds: number[]
): Promise<{
  challenges: StudyChallengeRow[];
  participants: ChallengeParticipantRow[];
  setupRequired: boolean;
}> {
  const myParticipantRes = await supabase
    .from("study_challenge_participants")
    .select("challenge_id")
    .eq("user_id", userId);

  if (myParticipantRes.error) {
    if (isChallengeTableMissingError(myParticipantRes.error)) {
      return { challenges: [], participants: [], setupRequired: true };
    }
    return { challenges: [], participants: [], setupRequired: false };
  }

  const participantChallengeIds = (myParticipantRes.data || []).map(
    (r) => r.challenge_id as number
  );

  const [byGroupRes, byCreatorRes, byParticipantRes] = await Promise.all([
    groupIds.length > 0
      ? supabase
          .from("study_challenges")
          .select(CHALLENGE_COLUMNS)
          .eq("scope", "group")
          .in("group_id", groupIds)
      : Promise.resolve({ data: [] as StudyChallengeRow[], error: null }),
    supabase
      .from("study_challenges")
      .select(CHALLENGE_COLUMNS)
      .eq("creator_id", userId),
    participantChallengeIds.length > 0
      ? supabase
          .from("study_challenges")
          .select(CHALLENGE_COLUMNS)
          .in("id", participantChallengeIds)
      : Promise.resolve({ data: [] as StudyChallengeRow[], error: null }),
  ]);

  if (
    isChallengeTableMissingError(byGroupRes.error) ||
    isChallengeTableMissingError(byCreatorRes.error) ||
    isChallengeTableMissingError(byParticipantRes.error)
  ) {
    return { challenges: [], participants: [], setupRequired: true };
  }

  const challengeMap = new Map<number, StudyChallengeRow>();
  for (const list of [
    byGroupRes.data || [],
    byCreatorRes.data || [],
    byParticipantRes.data || [],
  ]) {
    for (const row of list as StudyChallengeRow[]) {
      challengeMap.set(row.id, row);
    }
  }

  const challenges = Array.from(challengeMap.values()).sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  if (challenges.length === 0) {
    return { challenges: [], participants: [], setupRequired: false };
  }

  const allChallengeIds = challenges.map((c) => c.id);
  const allParticipantsRes = await supabase
    .from("study_challenge_participants")
    .select(CHALLENGE_PARTICIPANT_COLUMNS)
    .in("challenge_id", allChallengeIds);

  if (isChallengeTableMissingError(allParticipantsRes.error)) {
    return { challenges: [], participants: [], setupRequired: true };
  }

  return {
    challenges,
    participants: (allParticipantsRes.data || []) as ChallengeParticipantRow[],
    setupRequired: false,
  };
}

export async function createFriendChallenge({
  creatorId,
  friendId,
  title,
  targetMinutes,
  durationHours,
  rewardEffectId,
}: {
  creatorId: string;
  friendId: string;
  title: string;
  targetMinutes: number;
  durationHours: number | null;
  rewardEffectId: ProfileEffectId;
}): Promise<{ error: string | null }> {
  const { data: created, error: insertError } = await supabase
    .from("study_challenges")
    .insert({
      scope: "friend",
      mode: "race",
      group_id: null,
      creator_id: creatorId,
      title: title.trim().slice(0, 80),
      target_minutes: Math.max(15, Math.min(60000, Math.round(targetMinutes))),
      duration_hours: durationHours,
      reward_effect_id: rewardEffectId,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !created) {
    return { error: insertError?.message || "Could not create challenge." };
  }

  const { error: partError } = await supabase
    .from("study_challenge_participants")
    .insert([
      {
        challenge_id: created.id,
        user_id: creatorId,
        status: "accepted",
      },
      {
        challenge_id: created.id,
        user_id: friendId,
        status: "pending",
      },
    ]);

  if (partError) {
    return { error: partError.message };
  }

  return { error: null };
}

export async function createGroupChallenge({
  creatorId,
  groupId,
  title,
  mode,
  targetMinutes,
  durationHours,
  rewardEffectId,
}: {
  creatorId: string;
  groupId: number;
  title: string;
  mode: ChallengeMode;
  targetMinutes: number;
  durationHours: number | null;
  rewardEffectId: ProfileEffectId;
}): Promise<{ error: string | null }> {
  const now = new Date();
  const endsAt =
    durationHours && durationHours > 0
      ? new Date(now.getTime() + durationHours * 3600 * 1000).toISOString()
      : null;

  const { data: created, error: insertError } = await supabase
    .from("study_challenges")
    .insert({
      scope: "group",
      mode,
      group_id: groupId,
      creator_id: creatorId,
      title: title.trim().slice(0, 80),
      target_minutes: Math.max(15, Math.min(60000, Math.round(targetMinutes))),
      duration_hours: durationHours,
      reward_effect_id: rewardEffectId,
      status: "active",
      started_at: now.toISOString(),
      ends_at: endsAt,
    })
    .select("id")
    .single();

  if (insertError || !created) {
    return { error: insertError?.message || "Could not create group challenge." };
  }

  const { error: partError } = await supabase
    .from("study_challenge_participants")
    .insert({
      challenge_id: created.id,
      user_id: creatorId,
      status: "accepted",
    });

  if (partError) {
    return { error: partError.message };
  }

  return { error: null };
}

export async function acceptChallenge(
  challenge: StudyChallengeRow,
  userId: string
): Promise<{ error: string | null }> {
  const { error: partError } = await supabase
    .from("study_challenge_participants")
    .upsert(
      {
        challenge_id: challenge.id,
        user_id: userId,
        status: "accepted",
      },
      { onConflict: "challenge_id,user_id" }
    );

  if (partError) {
    return { error: partError.message };
  }

  if (challenge.status === "pending") {
    const now = new Date();
    const endsAt =
      challenge.duration_hours && challenge.duration_hours > 0
        ? new Date(
            now.getTime() + challenge.duration_hours * 3600 * 1000
          ).toISOString()
        : null;

    const { error: challengeError } = await supabase
      .from("study_challenges")
      .update({
        status: "active",
        started_at: now.toISOString(),
        ends_at: endsAt,
      })
      .eq("id", challenge.id);

    if (challengeError) {
      return { error: challengeError.message };
    }
  }

  return { error: null };
}

export async function declineChallenge(
  challenge: StudyChallengeRow,
  userId: string
): Promise<{ error: string | null }> {
  const { error: partError } = await supabase
    .from("study_challenge_participants")
    .upsert(
      {
        challenge_id: challenge.id,
        user_id: userId,
        status: "declined",
      },
      { onConflict: "challenge_id,user_id" }
    );

  if (partError) {
    return { error: partError.message };
  }

  if (challenge.scope === "friend" && challenge.status === "pending") {
    await supabase
      .from("study_challenges")
      .update({ status: "declined" })
      .eq("id", challenge.id);
  }

  return { error: null };
}

export async function deleteChallenge(
  challengeId: number
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("study_challenges")
    .delete()
    .eq("id", challengeId);

  return { error: error?.message ?? null };
}

export function computeChallengeProgress(
  challenge: StudyChallengeRow,
  participants: ChallengeParticipantRow[],
  sessions: ChallengeSessionSample[],
  profileLookup: Record<string, ChallengeProfileRef>,
  viewerUserId: string,
  nowMs: number
): ChallengeWithProgress {
  const targetSeconds = Math.max(60, challenge.target_minutes * 60);
  const startMs = challenge.started_at
    ? new Date(challenge.started_at).getTime()
    : new Date(challenge.created_at).getTime();
  const endMs = challenge.ends_at ? new Date(challenge.ends_at).getTime() : null;
  const effectiveEndMs =
    challenge.completed_at && !Number.isNaN(new Date(challenge.completed_at).getTime())
      ? endMs
        ? Math.min(endMs, new Date(challenge.completed_at).getTime())
        : new Date(challenge.completed_at).getTime()
      : endMs;

  const challengeParticipants = participants.filter(
    (p) => p.challenge_id === challenge.id
  );

  const progressList: ChallengeParticipantProgress[] = challengeParticipants
    .map((p) => {
      let studiedSeconds = 0;
      if (p.status === "accepted" && challenge.status !== "pending") {
        for (const s of sessions) {
          if (s.user_id !== p.user_id) continue;
          const t = new Date(s.created_at).getTime();
          if (Number.isNaN(t) || t < startMs) continue;
          if (effectiveEndMs !== null && t > effectiveEndMs) continue;
          studiedSeconds += Math.max(0, Number(s.duration) || 0);
        }
      }

      const meta = profileLookup[p.user_id];
      const progressPercent = Math.min(
        100,
        Math.round((studiedSeconds / targetSeconds) * 100)
      );

      return {
        userId: p.user_id,
        username: meta?.username || "student",
        avatarUrl: meta?.avatarUrl ?? null,
        status: p.status,
        rewardClaimed: Boolean(p.reward_claimed),
        studiedSeconds,
        progressPercent,
      };
    })
    .sort((a, b) => {
      if (a.status === "accepted" && b.status !== "accepted") return -1;
      if (a.status !== "accepted" && b.status === "accepted") return 1;
      return b.studiedSeconds - a.studiedSeconds;
    });

  const acceptedParticipants = progressList.filter(
    (p) => p.status === "accepted"
  );
  const teamStudiedSeconds = acceptedParticipants.reduce(
    (sum, p) => sum + p.studiedSeconds,
    0
  );
  const teamProgressPercent = Math.min(
    100,
    Math.round((teamStudiedSeconds / targetSeconds) * 100)
  );

  const leader =
    acceptedParticipants.length > 0 && acceptedParticipants[0].studiedSeconds > 0
      ? acceptedParticipants[0]
      : null;

  const hasExpired =
    challenge.status === "active" &&
    endMs !== null &&
    !Number.isNaN(endMs) &&
    nowMs >= endMs;

  const goalReached =
    challenge.mode === "coop"
      ? teamStudiedSeconds >= targetSeconds
      : Boolean(leader && leader.studiedSeconds >= targetSeconds);

  const eligibleWinnerIds: string[] = [];
  if (challenge.status === "completed") {
    if (challenge.mode === "coop") {
      for (const p of acceptedParticipants) {
        if (p.studiedSeconds > 0) eligibleWinnerIds.push(p.userId);
      }
    } else if (challenge.winner_id) {
      eligibleWinnerIds.push(challenge.winner_id);
    } else if (leader) {
      eligibleWinnerIds.push(leader.userId);
    }
  } else if (
    challenge.status === "active" &&
    (goalReached || (hasExpired && leader !== null))
  ) {
    if (challenge.mode === "coop") {
      if (goalReached || hasExpired) {
        for (const p of acceptedParticipants) {
          if (p.studiedSeconds > 0) eligibleWinnerIds.push(p.userId);
        }
      }
    } else if (leader) {
      eligibleWinnerIds.push(leader.userId);
    }
  }

  const viewerParticipant =
    progressList.find((p) => p.userId === viewerUserId) ?? null;

  const canClaimReward = Boolean(
    viewerParticipant &&
      viewerParticipant.status === "accepted" &&
      !viewerParticipant.rewardClaimed &&
      eligibleWinnerIds.includes(viewerUserId)
  );

  return {
    challenge,
    participants: progressList,
    targetSeconds,
    teamStudiedSeconds,
    teamProgressPercent,
    leaderUserId: leader?.userId ?? null,
    eligibleWinnerIds,
    hasExpired,
    goalReached,
    canClaimReward,
    viewerParticipant,
  };
}

export async function completeAndClaimChallengeReward({
  challenge,
  userId,
  winnerId,
  existingUnlockedEffects,
}: {
  challenge: StudyChallengeRow;
  userId: string;
  winnerId: string | null;
  existingUnlockedEffects: ProfileEffectId[];
}): Promise<{
  error: string | null;
  rewardEffectId: ProfileEffectId | null;
  nextUnlockedEffects: ProfileEffectId[];
}> {
  const effectDef = getProfileEffectById(challenge.reward_effect_id);
  const rewardEffectId = effectDef?.id ?? null;
  const nextUnlockedEffects = rewardEffectId
    ? sanitizeUnlockedChallengeEffects([
        ...existingUnlockedEffects,
        rewardEffectId,
      ])
    : sanitizeUnlockedChallengeEffects(existingUnlockedEffects);

  if (challenge.status === "active") {
    await supabase
      .from("study_challenges")
      .update({
        status: "completed",
        winner_id: winnerId ?? userId,
        completed_at: new Date().toISOString(),
      })
      .eq("id", challenge.id);
  }

  await supabase
    .from("study_challenge_participants")
    .update({ reward_claimed: true })
    .eq("challenge_id", challenge.id)
    .eq("user_id", userId);

  if (rewardEffectId) {
    const { error: profileError } = await supabase
      .from("profiles")
      .update({ unlocked_effects: nextUnlockedEffects })
      .eq("user_id", userId);

    if (
      profileError &&
      !profileError.message.includes("unlocked_effects") &&
      profileError.code !== "42703"
    ) {
      return {
        error: profileError.message,
        rewardEffectId,
        nextUnlockedEffects,
      };
    }

    notifyChallengeEffectsUpdated(userId, nextUnlockedEffects);
  }

  return {
    error: null,
    rewardEffectId,
    nextUnlockedEffects,
  };
}

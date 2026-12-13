import { toStudyDayKey } from "./study-day.ts";

export const STUDY_REWARDS_UPDATED_EVENT =
  "studytracker-study-rewards-updated";

export const REWARD_EMOJI_OPTIONS = [
  "🍫",
  "🎮",
  "☕",
  "🎬",
  "🍕",
  "🎵",
  "📱",
  "🛌",
  "🏆",
] as const;

export type StudyRewardItem = {
  id: string;
  targetMinutes: number;
  title: string;
  emoji: string;
};

export type StudyRewardsState = {
  rewards: StudyRewardItem[];
  claimedByDay: Record<string, string[]>;
};

export type EvaluatedStudyReward = StudyRewardItem & {
  targetSeconds: number;
  progressPct: number;
  remainingSeconds: number;
  unlocked: boolean;
  claimed: boolean;
};

const REWARDS_STORAGE_PREFIX = "studytracker_study_rewards_v1_";
const MAX_REWARDS = 12;

export function evaluateStudyRewards(
  rewards: StudyRewardItem[],
  studiedSecondsToday: number,
  claimedIdsToday: string[]
): {
  items: EvaluatedStudyReward[];
  nextReward: EvaluatedStudyReward | null;
  unlockedUnclaimedCount: number;
  claimedCount: number;
} {
  const safeStudied = Math.max(0, Math.floor(Number(studiedSecondsToday) || 0));
  const claimedSet = new Set(claimedIdsToday);
  const sorted = [...rewards].sort(
    (a, b) => a.targetMinutes - b.targetMinutes || a.title.localeCompare(b.title)
  );

  let nextReward: EvaluatedStudyReward | null = null;
  let unlockedUnclaimedCount = 0;
  let claimedCount = 0;

  const items: EvaluatedStudyReward[] = sorted.map((item) => {
    const targetSeconds = Math.max(60, Math.round(item.targetMinutes * 60));
    const remainingSeconds = Math.max(0, targetSeconds - safeStudied);
    const unlocked = safeStudied >= targetSeconds;
    const claimed = unlocked && claimedSet.has(item.id);
    const progressPct = Math.min(
      100,
      Math.max(0, Math.round((safeStudied / targetSeconds) * 100))
    );

    if (unlocked) {
      if (claimed) claimedCount += 1;
      else unlockedUnclaimedCount += 1;
    } else if (!nextReward) {
      nextReward = {
        ...item,
        targetSeconds,
        progressPct,
        remainingSeconds,
        unlocked,
        claimed,
      };
    }

    return {
      ...item,
      targetSeconds,
      progressPct,
      remainingSeconds,
      unlocked,
      claimed,
    };
  });

  return {
    items,
    nextReward,
    unlockedUnclaimedCount,
    claimedCount,
  };
}

function getStorageKey(userId: string | null): string {
  return `${REWARDS_STORAGE_PREFIX}${userId || "guest"}`;
}

function sanitizeState(raw: unknown): StudyRewardsState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { rewards: [], claimedByDay: {} };
  }
  const obj = raw as Partial<StudyRewardsState>;
  const rewards: StudyRewardItem[] = [];
  if (Array.isArray(obj.rewards)) {
    for (const item of obj.rewards) {
      if (!item || typeof item !== "object") continue;
      const r = item as Partial<StudyRewardItem>;
      const id = typeof r.id === "string" && r.id.trim() ? r.id.trim().slice(0, 48) : "";
      const title =
        typeof r.title === "string"
          ? r.title.replace(/\s+/g, " ").trim().slice(0, 80)
          : "";
      const mins = Math.min(960, Math.max(15, Math.round(Number(r.targetMinutes) || 0)));
      const emoji =
        typeof r.emoji === "string" && r.emoji.trim()
          ? r.emoji.trim().slice(0, 8)
          : "🎁";
      if (!id || !title) continue;
      rewards.push({ id, targetMinutes: mins, title, emoji });
      if (rewards.length >= MAX_REWARDS) break;
    }
  }

  const claimedByDay: Record<string, string[]> = {};
  if (obj.claimedByDay && typeof obj.claimedByDay === "object" && !Array.isArray(obj.claimedByDay)) {
    const validDays = Object.keys(obj.claimedByDay)
      .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .sort()
      .slice(-7);
    for (const dayKey of validDays) {
      const list = (obj.claimedByDay as Record<string, unknown>)[dayKey];
      if (Array.isArray(list)) {
        const cleanIds = list.filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0
        );
        if (cleanIds.length > 0) {
          claimedByDay[dayKey] = Array.from(new Set(cleanIds));
        }
      }
    }
  }

  return { rewards, claimedByDay };
}

export function loadStudyRewardsState(userId: string | null): StudyRewardsState {
  if (typeof window === "undefined") {
    return { rewards: [], claimedByDay: {} };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return { rewards: [], claimedByDay: {} };
    return sanitizeState(JSON.parse(raw));
  } catch {
    return { rewards: [], claimedByDay: {} };
  }
}

export function saveStudyRewardsState(
  userId: string | null,
  state: StudyRewardsState
): StudyRewardsState {
  const clean = sanitizeState(state);
  if (typeof window === "undefined") return clean;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(STUDY_REWARDS_UPDATED_EVENT));
    if (userId) {
      window.dispatchEvent(
        new CustomEvent("studytracker-local-pref-changed", {
          detail: { userId },
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function addStudyReward(
  userId: string | null,
  input: { targetMinutes: number; title: string; emoji?: string }
): StudyRewardsState {
  const current = loadStudyRewardsState(userId);
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!title || current.rewards.length >= MAX_REWARDS) return current;
  const targetMinutes = Math.min(960, Math.max(15, Math.round(input.targetMinutes)));
  const item: StudyRewardItem = {
    id: `rw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    targetMinutes,
    title,
    emoji: (input.emoji || "🎁").trim().slice(0, 8) || "🎁",
  };
  return saveStudyRewardsState(userId, {
    ...current,
    rewards: [...current.rewards, item],
  });
}

export function updateStudyReward(
  userId: string | null,
  id: string,
  patch: Partial<Omit<StudyRewardItem, "id">>
): StudyRewardsState {
  const current = loadStudyRewardsState(userId);
  return saveStudyRewardsState(userId, {
    ...current,
    rewards: current.rewards.map((item) =>
      item.id === id
        ? {
            ...item,
            title:
              typeof patch.title === "string" && patch.title.trim()
                ? patch.title.replace(/\s+/g, " ").trim().slice(0, 80)
                : item.title,
            targetMinutes:
              typeof patch.targetMinutes === "number"
                ? Math.min(960, Math.max(15, Math.round(patch.targetMinutes)))
                : item.targetMinutes,
            emoji:
              typeof patch.emoji === "string" && patch.emoji.trim()
                ? patch.emoji.trim().slice(0, 8)
                : item.emoji,
          }
        : item
    ),
  });
}

export function deleteStudyReward(
  userId: string | null,
  id: string
): StudyRewardsState {
  const current = loadStudyRewardsState(userId);
  return saveStudyRewardsState(userId, {
    ...current,
    rewards: current.rewards.filter((item) => item.id !== id),
  });
}

export function toggleClaimStudyReward(
  userId: string | null,
  id: string,
  dayKey: string = toStudyDayKey(new Date())
): StudyRewardsState {
  const current = loadStudyRewardsState(userId);
  const existing = current.claimedByDay[dayKey] ?? [];
  const nextIds = existing.includes(id)
    ? existing.filter((x) => x !== id)
    : [...existing, id];
  const nextClaimedByDay = { ...current.claimedByDay };
  if (nextIds.length > 0) {
    nextClaimedByDay[dayKey] = nextIds;
  } else {
    delete nextClaimedByDay[dayKey];
  }
  return saveStudyRewardsState(userId, {
    ...current,
    claimedByDay: nextClaimedByDay,
  });
}

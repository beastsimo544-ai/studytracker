export type StudyMilestone = {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  badge: string;
};

const HOUR_THRESHOLDS: Array<{ hours: number; icon: string; badge: string }> = [
  { hours: 500, icon: "👑", badge: "500h Grandmaster" },
  { hours: 250, icon: "🏛️", badge: "250h Scholar" },
  { hours: 100, icon: "💯", badge: "100h Century Club" },
  { hours: 50, icon: "⚡", badge: "50h Deep Focus" },
  { hours: 25, icon: "📘", badge: "25h Momentum" },
  { hours: 10, icon: "🌱", badge: "First 10 Hours" },
];

const STREAK_THRESHOLDS: Array<{ days: number; icon: string; badge: string }> = [
  { days: 100, icon: "🏆", badge: "100-Day Legend" },
  { days: 30, icon: "🔥", badge: "30-Day Habit" },
  { days: 14, icon: "✨", badge: "14-Day Bi-Weekly" },
  { days: 7, icon: "🗓️", badge: "7-Day Full Week" },
];

function getCelebratedKey(userId: string): string {
  return `studytracker_milestones_seen_v1_${userId}`;
}

export function getCelebratedMilestones(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(getCelebratedKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

export function markMilestoneCelebrated(userId: string, milestoneId: string): void {
  if (typeof window === "undefined") return;
  try {
    const seen = getCelebratedMilestones(userId);
    seen.add(milestoneId);
    window.localStorage.setItem(
      getCelebratedKey(userId),
      JSON.stringify(Array.from(seen))
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", { detail: { userId } })
    );
  } catch {
    // Ignore quota errors
  }
}

export function findUnseenMilestone(
  totalHours: number,
  currentStreak: number,
  seen: Set<string>
): StudyMilestone | null {
  for (const t of HOUR_THRESHOLDS) {
    const id = `hours_${t.hours}`;
    if (totalHours >= t.hours && !seen.has(id)) {
      return {
        id,
        icon: t.icon,
        title: `${t.hours} Total Hours Reached!`,
        subtitle: `You've logged over ${t.hours} hours of focused study on StudyTracker.`,
        badge: t.badge,
      };
    }
  }

  for (const s of STREAK_THRESHOLDS) {
    const id = `streak_${s.days}`;
    if (currentStreak >= s.days && !seen.has(id)) {
      return {
        id,
        icon: s.icon,
        title: `${s.days}-Day Study Streak!`,
        subtitle: `Unstoppable consistency — ${s.days} days straight without breaking the chain.`,
        badge: s.badge,
      };
    }
  }

  return null;
}

export function checkUnseenMilestone(
  userId: string,
  totalHours: number,
  currentStreak: number
): StudyMilestone | null {
  if (typeof window === "undefined" || !userId) return null;
  const seen = getCelebratedMilestones(userId);
  return findUnseenMilestone(totalHours, currentStreak, seen);
}

export type SessionForAchievements = {
  duration: number;
  created_at: string;
};

export type AchievementDifficulty = "standard" | "hard" | "mythic";

export type Achievement = {
  id: string;
  icon: string;
  title: string;
  description: string;
  difficulty?: AchievementDifficulty;
  unlocked: boolean;
  progressText: string;
};

function sanitizeDurationSeconds(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num;
}

function toLocalDayTimestamp(iso: string): number | null {
  const d = new Date(iso);
  const ts = d.getTime();
  if (!Number.isFinite(ts)) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function computeLongestStreakDays(sessions: SessionForAchievements[]): number {
  if (sessions.length === 0) return 0;

  const daySet = new Set<number>();
  for (const s of sessions) {
    const dur = sanitizeDurationSeconds(s.duration);
    if (dur <= 0) continue;
    const ts = toLocalDayTimestamp(s.created_at);
    if (ts !== null) daySet.add(ts);
  }

  const uniqueDays = Array.from(daySet).sort((a, b) => a - b);

  let longest = 0;
  let running = 0;
  let prev: number | null = null;

  uniqueDays.forEach((ts) => {
    if (prev !== null && Math.round((ts - prev) / (24 * 60 * 60 * 1000)) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longest) longest = running;
    prev = ts;
  });

  return longest;
}

function computeBestWeekSeconds(sessions: SessionForAchievements[]): number {
  if (sessions.length === 0) return 0;

  const totalsByWeek: Record<string, number> = {};

  sessions.forEach((s) => {
    const dur = sanitizeDurationSeconds(s.duration);
    if (dur <= 0) return;
    const d = new Date(s.created_at);
    if (!Number.isFinite(d.getTime())) return;
    const day = d.getDay();
    const daysSinceMonday = day === 0 ? 6 : day - 1;
    const monday = new Date(d);
    monday.setDate(d.getDate() - daysSinceMonday);
    const key = `${monday.getFullYear()}-${monday.getMonth() + 1}-${monday.getDate()}`;
    totalsByWeek[key] = (totalsByWeek[key] || 0) + dur;
  });

  const values = Object.values(totalsByWeek);
  return values.length > 0 ? Math.max(...values) : 0;
}

function computeBestSingleDaySeconds(
  sessions: SessionForAchievements[]
): number {
  if (sessions.length === 0) return 0;

  const totalsByDay: Record<number, number> = {};
  sessions.forEach((s) => {
    const dur = sanitizeDurationSeconds(s.duration);
    if (dur <= 0) return;
    const ts = toLocalDayTimestamp(s.created_at);
    if (ts === null) return;
    totalsByDay[ts] = (totalsByDay[ts] || 0) + dur;
  });

  const values = Object.values(totalsByDay);
  return values.length > 0 ? Math.max(...values) : 0;
}

export function evaluateAchievements(
  sessions: SessionForAchievements[]
): Achievement[] {
  const validSessions = sessions.filter(
    (s) =>
      sanitizeDurationSeconds(s.duration) > 0 &&
      toLocalDayTimestamp(s.created_at) !== null
  );
  const count = validSessions.length;
  const totalSeconds = validSessions.reduce(
    (sum, s) => sum + sanitizeDurationSeconds(s.duration),
    0
  );
  const longestSessionSeconds = validSessions.reduce(
    (max, s) => Math.max(max, sanitizeDurationSeconds(s.duration)),
    0
  );
  const longestStreak = computeLongestStreakDays(validSessions);
  const bestWeekSeconds = computeBestWeekSeconds(validSessions);
  const bestDaySeconds = computeBestSingleDaySeconds(validSessions);

  const totalHours = totalSeconds / 3600;
  const bestWeekHours = bestWeekSeconds / 3600;
  const bestDayHours = bestDaySeconds / 3600;
  const longestSessionHours = longestSessionSeconds / 3600;

  return [
    {
      id: "first_session",
      icon: "🎯",
      title: "First Step",
      description: "Complete your first study session",
      difficulty: "standard",
      unlocked: count >= 1,
      progressText: `${Math.min(count, 1)} / 1 session`,
    },
    {
      id: "deep_focus",
      icon: "⚡",
      title: "Deep Focus",
      description: "Study 1+ hour in a single session",
      difficulty: "standard",
      unlocked: longestSessionSeconds >= 3600,
      progressText: `${Math.min(60, Math.floor(longestSessionSeconds / 60))} / 60m`,
    },
    {
      id: "streak_3",
      icon: "🔥",
      title: "3-Day Streak",
      description: "Study 3 days in a row",
      difficulty: "standard",
      unlocked: longestStreak >= 3,
      progressText: `${Math.min(longestStreak, 3)} / 3 days`,
    },
    {
      id: "streak_7",
      icon: "🌟",
      title: "Week Warrior",
      description: "Reach a 7-day study streak",
      difficulty: "standard",
      unlocked: longestStreak >= 7,
      progressText: `${Math.min(longestStreak, 7)} / 7 days`,
    },
    {
      id: "week_10h",
      icon: "📚",
      title: "10h Week",
      description: "Log 10+ hours in a single week",
      difficulty: "standard",
      unlocked: bestWeekSeconds >= 10 * 3600,
      progressText: `${Math.min(10, Number(bestWeekHours.toFixed(1)))} / 10h`,
    },
    {
      id: "total_25h",
      icon: "🏅",
      title: "25h Scholar",
      description: "Accumulate 25 total study hours",
      difficulty: "standard",
      unlocked: totalSeconds >= 25 * 3600,
      progressText: `${Math.min(25, Number(totalHours.toFixed(1)))} / 25h`,
    },
    {
      id: "total_50h",
      icon: "💎",
      title: "50h Club",
      description: "Accumulate 50 total study hours",
      difficulty: "standard",
      unlocked: totalSeconds >= 50 * 3600,
      progressText: `${Math.min(50, Number(totalHours.toFixed(1)))} / 50h`,
    },
    {
      id: "total_100h",
      icon: "👑",
      title: "100h Master",
      description: "Accumulate 100 total study hours",
      difficulty: "standard",
      unlocked: totalSeconds >= 100 * 3600,
      progressText: `${Math.min(100, Number(totalHours.toFixed(1)))} / 100h`,
    },

    // Hard Nameplate Achievements (10 unique nameplate unlocks)
    {
      id: "iron_day_6h",
      icon: "⛰️",
      title: "Iron Day",
      description: "Log 6+ hours in a single day",
      difficulty: "hard",
      unlocked: bestDaySeconds >= 6 * 3600,
      progressText: `${Math.min(6, Number(bestDayHours.toFixed(1)))} / 6h`,
    },
    {
      id: "marathon_3h",
      icon: "🌊",
      title: "Deep Dive",
      description: "Complete a 3+ hour single session",
      difficulty: "hard",
      unlocked: longestSessionSeconds >= 3 * 3600,
      progressText: `${Math.min(3, Number(longestSessionHours.toFixed(1)))} / 3h`,
    },
    {
      id: "streak_14",
      icon: "🌬️",
      title: "Fortnight Gale",
      description: "Reach a 14-day study streak",
      difficulty: "hard",
      unlocked: longestStreak >= 14,
      progressText: `${Math.min(longestStreak, 14)} / 14 days`,
    },
    {
      id: "week_30h",
      icon: "⚡",
      title: "Storm Week",
      description: "Log 30+ hours in a single week",
      difficulty: "hard",
      unlocked: bestWeekSeconds >= 30 * 3600,
      progressText: `${Math.min(30, Number(bestWeekHours.toFixed(1)))} / 30h`,
    },
    {
      id: "total_200h",
      icon: "🔮",
      title: "Twilight Scholar",
      description: "Accumulate 200 total study hours",
      difficulty: "hard",
      unlocked: totalSeconds >= 200 * 3600,
      progressText: `${Math.min(200, Number(totalHours.toFixed(1)))} / 200h`,
    },
    {
      id: "streak_30",
      icon: "🌒",
      title: "Lunar Discipline",
      description: "Reach a 30-day study streak",
      difficulty: "hard",
      unlocked: longestStreak >= 30,
      progressText: `${Math.min(longestStreak, 30)} / 30 days`,
    },
    {
      id: "iron_day_10h",
      icon: "🌩️",
      title: "Titan Day",
      description: "Log 10+ hours in a single day",
      difficulty: "hard",
      unlocked: bestDaySeconds >= 10 * 3600,
      progressText: `${Math.min(10, Number(bestDayHours.toFixed(1)))} / 10h`,
    },
    {
      id: "week_50h",
      icon: "🌀",
      title: "50h Overdrive",
      description: "Log 50+ hours in a single week",
      difficulty: "hard",
      unlocked: bestWeekSeconds >= 50 * 3600,
      progressText: `${Math.min(50, Number(bestWeekHours.toFixed(1)))} / 50h`,
    },
    {
      id: "streak_60",
      icon: "❄️",
      title: "Unbreakable",
      description: "Reach a 60-day study streak",
      difficulty: "hard",
      unlocked: longestStreak >= 60,
      progressText: `${Math.min(longestStreak, 60)} / 60 days`,
    },
    {
      id: "total_500h",
      icon: "👑",
      title: "500h Sovereign",
      description: "Accumulate 500 total study hours",
      difficulty: "mythic",
      unlocked: totalSeconds >= 500 * 3600,
      progressText: `${Math.min(500, Number(totalHours.toFixed(1)))} / 500h`,
    },
  ];
}

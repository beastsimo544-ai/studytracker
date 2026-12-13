export type InsightSession = {
  subject: string;
  duration: number;
  created_at: string;
};

export type ExamReadinessForecast = {
  status: "ready" | "early" | "on_track" | "behind" | "overdue";
  badgeLabel: string;
  detailLabel: string;
  toneClass: string;
};

export type PersonalRecordsSummary = {
  longestSession: {
    seconds: number;
    subject: string;
    dateLabel: string;
  } | null;
  bestWeekSeconds: number;
  topSubject: {
    subject: string;
    seconds: number;
    milestoneHours: number;
  } | null;
  totalHours: number;
};

export type SessionPersonalRecord = {
  icon: string;
  title: string;
  detail: string;
};

const SUBJECT_MILESTONE_HOURS = [5, 10, 25, 50, 100, 200, 500];

function getWeekMondayKey(date: Date): string {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  const day = copy.getDay();
  const diff = day === 0 ? 6 : day - 1;
  copy.setDate(copy.getDate() - diff);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, "0");
  const d = String(copy.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeExamReadinessForecast({
  targetHours,
  loggedHours,
  daysLeft,
  recent7DayPaceHoursPerDay,
}: {
  targetHours: number;
  loggedHours: number;
  daysLeft: number;
  recent7DayPaceHoursPerDay: number;
}): ExamReadinessForecast {
  const remainingHours = Math.max(0, targetHours - loggedHours);

  if (remainingHours <= 0.05) {
    return {
      status: "ready",
      badgeLabel: "Ready ✓",
      detailLabel: "Target complete",
      toneClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
    };
  }

  if (daysLeft < 0) {
    return {
      status: "overdue",
      badgeLabel: "Passed",
      detailLabel: `${remainingHours.toFixed(1)}h short of target`,
      toneClass: "border-white/10 bg-white/[0.04] text-white/50",
    };
  }

  const effectiveDays = Math.max(1, daysLeft);
  const neededHoursPerDay = remainingHours / effectiveDays;

  if (recent7DayPaceHoursPerDay <= 0.02) {
    const minsNeeded = Math.round(neededHoursPerDay * 60);
    return {
      status: "behind",
      badgeLabel: "Needs Start",
      detailLabel: `Needs ${minsNeeded >= 60 ? `${(minsNeeded / 60).toFixed(1)}h/d` : `${minsNeeded}m/d`} to finish`,
      toneClass: "border-amber-500/35 bg-amber-500/12 text-amber-200",
    };
  }

  const projectedDays = Math.ceil(remainingHours / recent7DayPaceHoursPerDay);

  if (daysLeft > 1 && projectedDays <= daysLeft - 1) {
    const daysEarly = daysLeft - projectedDays;
    return {
      status: "early",
      badgeLabel: "Ahead of Pace",
      detailLabel: `At current pace, finishes ${daysEarly}d early`,
      toneClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
    };
  }

  if (projectedDays <= daysLeft) {
    return {
      status: "on_track",
      badgeLabel: "On Track",
      detailLabel: "Current pace hits target on time",
      toneClass: "border-sky-500/35 bg-sky-500/12 text-sky-200",
    };
  }

  const extraMinsPerDay = Math.max(
    5,
    Math.ceil((neededHoursPerDay - recent7DayPaceHoursPerDay) * 60)
  );
  return {
    status: "behind",
    badgeLabel: "Behind Pace",
    detailLabel: `Needs +${extraMinsPerDay >= 60 ? `${(extraMinsPerDay / 60).toFixed(1)}h` : `${extraMinsPerDay}m`}/day to finish on time`,
    toneClass: "border-rose-500/35 bg-rose-500/12 text-rose-200",
  };
}

export function computePersonalRecords(
  sessions: InsightSession[]
): PersonalRecordsSummary {
  if (sessions.length === 0) {
    return {
      longestSession: null,
      bestWeekSeconds: 0,
      topSubject: null,
      totalHours: 0,
    };
  }

  let longest: InsightSession | null = null;
  let totalSeconds = 0;
  const weekTotals: Record<string, number> = {};
  const subjectTotals: Record<string, number> = {};

  for (const s of sessions) {
    if (s.duration <= 0) continue;
    totalSeconds += s.duration;
    if (!longest || s.duration > longest.duration) {
      longest = s;
    }
    const wk = getWeekMondayKey(new Date(s.created_at));
    weekTotals[wk] = (weekTotals[wk] || 0) + s.duration;
    if (s.subject) {
      subjectTotals[s.subject] = (subjectTotals[s.subject] || 0) + s.duration;
    }
  }

  let bestWeekSeconds = 0;
  for (const secs of Object.values(weekTotals)) {
    if (secs > bestWeekSeconds) bestWeekSeconds = secs;
  }

  let topSubjectEntry: { subject: string; seconds: number } | null = null;
  for (const [subject, secs] of Object.entries(subjectTotals)) {
    if (!topSubjectEntry || secs > topSubjectEntry.seconds) {
      topSubjectEntry = { subject, seconds: secs };
    }
  }

  const longestSession = longest
    ? {
        seconds: longest.duration,
        subject: longest.subject,
        dateLabel: new Date(longest.created_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
      }
    : null;

  let topSubject: PersonalRecordsSummary["topSubject"] = null;
  if (topSubjectEntry) {
    const hrs = topSubjectEntry.seconds / 3600;
    let milestoneHours = 0;
    for (const m of SUBJECT_MILESTONE_HOURS) {
      if (hrs >= m) milestoneHours = m;
    }
    topSubject = {
      subject: topSubjectEntry.subject,
      seconds: topSubjectEntry.seconds,
      milestoneHours,
    };
  }

  return {
    longestSession,
    bestWeekSeconds,
    topSubject,
    totalHours: Math.floor(totalSeconds / 3600),
  };
}

export function detectSessionPersonalRecords({
  durationSeconds,
  subject,
  priorLongestSeconds,
  priorSubjectSeconds,
  goalPercentBefore,
  goalPercentAfter,
}: {
  durationSeconds: number;
  subject: string;
  priorLongestSeconds: number;
  priorSubjectSeconds: number;
  goalPercentBefore: number;
  goalPercentAfter: number;
}): SessionPersonalRecord[] {
  const records: SessionPersonalRecord[] = [];

  if (
    priorLongestSeconds > 0 &&
    durationSeconds > priorLongestSeconds &&
    durationSeconds >= 600
  ) {
    const mins = Math.round(durationSeconds / 60);
    records.push({
      icon: "🏆",
      title: "New Longest Session PR!",
      detail: `${mins}m beats your previous best of ${Math.round(priorLongestSeconds / 60)}m`,
    });
  }

  const beforeHours = priorSubjectSeconds / 3600;
  const afterHours = (priorSubjectSeconds + durationSeconds) / 3600;
  let crossedMilestone = 0;
  for (const milestone of SUBJECT_MILESTONE_HOURS) {
    if (beforeHours < milestone && afterHours >= milestone) {
      crossedMilestone = milestone;
    }
  }
  if (crossedMilestone > 0) {
    records.push({
      icon: "🎖️",
      title: `${crossedMilestone}h ${subject} Milestone!`,
      detail: `You've crossed ${crossedMilestone} total hours on ${subject}`,
    });
  }

  if (goalPercentBefore < 100 && goalPercentAfter >= 100) {
    records.push({
      icon: "🔥",
      title: "Daily Study Goal Completed!",
      detail: "100% of today's study target locked in",
    });
  }

  return records;
}

export type ExamReadinessScore = {
  score: number;
  label: "Exam Ready" | "On Track" | "Building" | "Needs Push";
  strokeColor: string;
  badgeClass: string;
  signalsUsed: number;
};

export function computeExamReadinessScore({
  loggedHours,
  targetHours,
  syllabusCompleted,
  syllabusTotal,
  mockAvgPercent,
}: {
  loggedHours: number;
  targetHours: number | null;
  syllabusCompleted: number;
  syllabusTotal: number;
  mockAvgPercent: number | null;
}): ExamReadinessScore | null {
  const weighted: Array<{ value: number; weight: number }> = [];

  if (
    typeof targetHours === "number" &&
    Number.isFinite(targetHours) &&
    targetHours > 0
  ) {
    const hoursPct = Math.min(100, Math.max(0, (loggedHours / targetHours) * 100));
    weighted.push({ value: hoursPct, weight: 0.5 });
  }

  if (syllabusTotal > 0) {
    const syllabusPct = Math.min(
      100,
      Math.max(0, (syllabusCompleted / syllabusTotal) * 100)
    );
    weighted.push({ value: syllabusPct, weight: 0.3 });
  }

  if (
    mockAvgPercent !== null &&
    typeof mockAvgPercent === "number" &&
    Number.isFinite(mockAvgPercent)
  ) {
    const mockPct = Math.min(100, Math.max(0, mockAvgPercent));
    weighted.push({ value: mockPct, weight: 0.2 });
  }

  if (weighted.length === 0) {
    return null;
  }

  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  const rawScore =
    weighted.reduce((sum, item) => sum + item.value * item.weight, 0) /
    totalWeight;
  const score = Math.min(100, Math.max(0, Math.round(rawScore)));

  if (score >= 80) {
    return {
      score,
      label: "Exam Ready",
      strokeColor: "#10b981",
      badgeClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
      signalsUsed: weighted.length,
    };
  }
  if (score >= 55) {
    return {
      score,
      label: "On Track",
      strokeColor: "#38bdf8",
      badgeClass: "border-sky-500/35 bg-sky-500/12 text-sky-200",
      signalsUsed: weighted.length,
    };
  }
  if (score >= 30) {
    return {
      score,
      label: "Building",
      strokeColor: "#f59e0b",
      badgeClass: "border-amber-500/35 bg-amber-500/12 text-amber-200",
      signalsUsed: weighted.length,
    };
  }
  return {
    score,
    label: "Needs Push",
    strokeColor: "#f43f5e",
    badgeClass: "border-rose-500/35 bg-rose-500/12 text-rose-200",
    signalsUsed: weighted.length,
  };
}

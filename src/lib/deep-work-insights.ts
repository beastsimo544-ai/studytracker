import { computeSessionFocusScore } from "./focus-score.ts";
import {
  computePauseAverageStats,
  type PauseAverageStats,
} from "./session-tags.ts";

export type TimeOfDayBucket = "morning" | "afternoon" | "evening" | "night";
export type DurationBucketId = "short" | "medium" | "deep" | "marathon";

export type DeepWorkWindowMetric = {
  id: TimeOfDayBucket;
  label: string;
  rangeLabel: string;
  avgFocusScore: number;
  totalSeconds: number;
  sessionCount: number;
};

export type DeepWorkInsights = {
  sessionCount: number;
  peakWindow: DeepWorkWindowMetric | null;
  weakestWindow: {
    id: TimeOfDayBucket;
    label: string;
    avgFocusScore: number;
  } | null;
  windows: DeepWorkWindowMetric[];
  idealLength: {
    id: DurationBucketId;
    label: string;
    avgFocusScore: number;
    sessionCount: number;
  } | null;
  studyBreakRatio: {
    studyMinutesPerBlock: number;
    breakMinutesPerBlock: number;
    label: string;
    status: "balanced" | "low_breaks" | "heavy_breaks" | "no_breaks";
    totalStudySeconds: number;
    totalBreakSeconds: number;
  } | null;
  pauseStats: PauseAverageStats | null;
  overallAvgFocusScore: number;
};

const WINDOW_DEFS: Array<{
  id: TimeOfDayBucket;
  label: string;
  rangeLabel: string;
}> = [
  { id: "morning", label: "Morning", rangeLabel: "5 AM – 12 PM" },
  { id: "afternoon", label: "Afternoon", rangeLabel: "12 PM – 5 PM" },
  { id: "evening", label: "Evening", rangeLabel: "5 PM – 9 PM" },
  { id: "night", label: "Late Night", rangeLabel: "9 PM – 5 AM" },
];

const DURATION_DEFS: Array<{
  id: DurationBucketId;
  label: string;
}> = [
  { id: "short", label: "< 25 min" },
  { id: "medium", label: "25–45 min" },
  { id: "deep", label: "45–75 min" },
  { id: "marathon", label: "75+ min" },
];

function classifyTimeOfDay(hour: number): TimeOfDayBucket {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

function classifyDurationBucket(durationSeconds: number): DurationBucketId {
  const mins = durationSeconds / 60;
  if (mins < 25) return "short";
  if (mins < 45) return "medium";
  if (mins < 75) return "deep";
  return "marathon";
}

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeDeepWorkInsights(
  sessions: Array<{ duration: number; created_at: string; note?: string | null }>,
  breakMap?: Record<string, number>,
  nowMs: number = Date.now()
): DeepWorkInsights {
  const windowAcc: Record<
    TimeOfDayBucket,
    { scoreSum: number; totalSeconds: number; count: number }
  > = {
    morning: { scoreSum: 0, totalSeconds: 0, count: 0 },
    afternoon: { scoreSum: 0, totalSeconds: 0, count: 0 },
    evening: { scoreSum: 0, totalSeconds: 0, count: 0 },
    night: { scoreSum: 0, totalSeconds: 0, count: 0 },
  };

  const durationAcc: Record<
    DurationBucketId,
    { scoreSum: number; count: number }
  > = {
    short: { scoreSum: 0, count: 0 },
    medium: { scoreSum: 0, count: 0 },
    deep: { scoreSum: 0, count: 0 },
    marathon: { scoreSum: 0, count: 0 },
  };

  const cutoff14Ms = nowMs - 14 * 24 * 60 * 60 * 1000;
  const recent14Keys = new Set<string>();
  for (let i = 0; i < 14; i += 1) {
    const dt = new Date(nowMs - i * 86400_000);
    recent14Keys.add(toLocalDayKey(dt));
  }

  let validCount = 0;
  let totalScoreSum = 0;
  let recentStudySeconds = 0;

  for (const s of sessions) {
    const dur = Math.max(0, Math.floor(Number(s.duration) || 0));
    if (dur < 60) continue;

    const dt = new Date(s.created_at);
    if (Number.isNaN(dt.getTime())) continue;

    const { score } = computeSessionFocusScore({ durationSeconds: dur });
    validCount += 1;
    totalScoreSum += score;

    const winId = classifyTimeOfDay(dt.getHours());
    windowAcc[winId].scoreSum += score;
    windowAcc[winId].totalSeconds += dur;
    windowAcc[winId].count += 1;

    const durId = classifyDurationBucket(dur);
    durationAcc[durId].scoreSum += score;
    durationAcc[durId].count += 1;

    if (dt.getTime() >= cutoff14Ms && dt.getTime() <= nowMs + 86400_000) {
      recentStudySeconds += dur;
    }
  }

  const windows: DeepWorkWindowMetric[] = WINDOW_DEFS.map((def) => {
    const acc = windowAcc[def.id];
    return {
      id: def.id,
      label: def.label,
      rangeLabel: def.rangeLabel,
      avgFocusScore: acc.count > 0 ? Math.round(acc.scoreSum / acc.count) : 0,
      totalSeconds: acc.totalSeconds,
      sessionCount: acc.count,
    };
  });

  const activeWindows = windows.filter((w) => w.sessionCount > 0);
  const peakWindow =
    activeWindows.length > 0
      ? [...activeWindows].sort(
          (a, b) =>
            b.avgFocusScore - a.avgFocusScore ||
            b.totalSeconds - a.totalSeconds
        )[0]
      : null;

  let weakestWindow: DeepWorkInsights["weakestWindow"] = null;
  if (peakWindow && activeWindows.length >= 2) {
    const sortedAsc = [...activeWindows].sort(
      (a, b) =>
        a.avgFocusScore - b.avgFocusScore ||
        a.totalSeconds - b.totalSeconds
    );
    const lowest = sortedAsc[0];
    if (lowest.id !== peakWindow.id && lowest.avgFocusScore < peakWindow.avgFocusScore) {
      weakestWindow = {
        id: lowest.id,
        label: lowest.label,
        avgFocusScore: lowest.avgFocusScore,
      };
    }
  }

  const activeDurations = DURATION_DEFS.map((def) => {
    const acc = durationAcc[def.id];
    return {
      id: def.id,
      label: def.label,
      avgFocusScore: acc.count > 0 ? Math.round(acc.scoreSum / acc.count) : 0,
      sessionCount: acc.count,
    };
  }).filter((d) => d.sessionCount > 0);

  const idealLength =
    activeDurations.length > 0
      ? [...activeDurations].sort(
          (a, b) =>
            b.avgFocusScore - a.avgFocusScore ||
            b.sessionCount - a.sessionCount
        )[0]
      : null;

  let recentBreakSeconds = 0;
  if (breakMap) {
    for (const [dateKey, secs] of Object.entries(breakMap)) {
      if (recent14Keys.has(dateKey)) {
        recentBreakSeconds += Math.max(0, Math.floor(Number(secs) || 0));
      }
    }
  }

  let studyBreakRatio: DeepWorkInsights["studyBreakRatio"] = null;
  if (recentStudySeconds >= 600) {
    if (recentBreakSeconds < 60) {
      studyBreakRatio = {
        studyMinutesPerBlock: 60,
        breakMinutesPerBlock: 0,
        label: "No breaks logged",
        status: "no_breaks",
        totalStudySeconds: recentStudySeconds,
        totalBreakSeconds: recentBreakSeconds,
      };
    } else {
      const total = recentStudySeconds + recentBreakSeconds;
      const studyMinutesPerBlock = Math.max(
        1,
        Math.round((recentStudySeconds / total) * 60)
      );
      const breakMinutesPerBlock = Math.max(1, 60 - studyMinutesPerBlock);
      const breakShare = recentBreakSeconds / total;
      const status: "balanced" | "low_breaks" | "heavy_breaks" =
        breakShare < 0.08
          ? "low_breaks"
          : breakShare <= 0.25
            ? "balanced"
            : "heavy_breaks";
      const suffix =
        status === "low_breaks"
          ? "Take more breaks"
          : status === "balanced"
            ? "Balanced"
            : "High break ratio";

      studyBreakRatio = {
        studyMinutesPerBlock,
        breakMinutesPerBlock,
        label: `${studyMinutesPerBlock}m study : ${breakMinutesPerBlock}m break · ${suffix}`,
        status,
        totalStudySeconds: recentStudySeconds,
        totalBreakSeconds: recentBreakSeconds,
      };
    }
  }

  const pauseStats = computePauseAverageStats(
    sessions.filter((s) => Math.max(0, Math.floor(Number(s.duration) || 0)) >= 60)
  );

  return {
    sessionCount: validCount,
    peakWindow,
    weakestWindow,
    windows,
    idealLength,
    studyBreakRatio,
    pauseStats,
    overallAvgFocusScore:
      validCount > 0 ? Math.round(totalScoreSum / validCount) : 0,
  };
}

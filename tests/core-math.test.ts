import test from "node:test";
import assert from "node:assert/strict";

import {
  computeStreaksWithFreezes,
  toLocalIsoDateKey,
} from "../src/lib/streak-math.ts";
import { computeSessionFocusScore } from "../src/lib/focus-score.ts";
import {
  computeWeeklyChartScale,
  getGoalProgressColor,
} from "../src/lib/goal-color.ts";
import { resolveDailyGoalForDate } from "../src/lib/weekday-goals.ts";
import {
  computeExamDailyPlan,
  FREE_MAX_PLANNED_EXAMS,
} from "../src/lib/exam-planner.ts";
import { computeStudyPriorityAdvice } from "../src/lib/priority-advisor.ts";
import { findUnseenMilestone } from "../src/lib/milestones.ts";
import {
  getBreakSummary,
  isLiveBreakStatus,
  LIVE_BREAK_STATUS_TOKEN,
  pruneBreakMap,
  toBreakDateKey,
} from "../src/lib/break-tracker.ts";
import {
  computeTodayActiveSeconds,
  splitSessionByLocalDay,
  trimStudySegmentsTail,
} from "../src/lib/session-day-split.ts";
import { computeDeepWorkInsights } from "../src/lib/deep-work-insights.ts";
import { computeExamReadinessScore } from "../src/lib/study-insights.ts";

function isoDaysAgo(reference: Date, daysAgo: number, hour = 14): string {
  const d = new Date(reference);
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

test("computeStreaksWithFreezes handles consecutive days, freezes, yesterday grace & broken streaks", () => {
  const ref = new Date(2026, 11, 12, 12, 0, 0); // Dec 12, 2026 local noon

  // Studied today, yesterday, skipped 2 days ago (bridged with freeze), studied 3 days ago
  const twoDaysAgoDate = new Date(ref);
  twoDaysAgoDate.setDate(twoDaysAgoDate.getDate() - 2);
  const freezeKey = toLocalIsoDateKey(twoDaysAgoDate);

  const bridged = computeStreaksWithFreezes(
    [isoDaysAgo(ref, 0), isoDaysAgo(ref, 1), isoDaysAgo(ref, 3)],
    [freezeKey],
    ref
  );
  assert.equal(bridged.currentStreak, 4);
  assert.equal(bridged.longestStreak, 4);
  assert.equal(bridged.studiedToday, true);
  assert.equal(bridged.canFreezeToday, false);

  // Studied yesterday (streak alive via yesterday grace) and skipped today
  const grace = computeStreaksWithFreezes(
    [isoDaysAgo(ref, 1), isoDaysAgo(ref, 2)],
    [],
    ref
  );
  assert.equal(grace.currentStreak, 2);
  assert.equal(grace.studiedToday, false);
  assert.equal(grace.canFreezeToday, true);

  // Broken streak: last session 3 days ago, had an earlier 4-day run
  const broken = computeStreaksWithFreezes(
    [
      isoDaysAgo(ref, 3),
      isoDaysAgo(ref, 4),
      isoDaysAgo(ref, 5),
      isoDaysAgo(ref, 6),
    ],
    [],
    ref
  );
  assert.equal(broken.currentStreak, 0);
  assert.equal(broken.longestStreak, 4);
});

test("computeSessionFocusScore scores endurance, distraction penalties, and bounds", () => {
  const deep = computeSessionFocusScore({
    durationSeconds: 3600,
    distractingSeconds: 0,
    distractionTracked: true,
  });
  assert.equal(deep.score, 100);
  assert.equal(deep.label, "Deep Flow");

  const penalized = computeSessionFocusScore({
    durationSeconds: 3000, // 50m -> 70 endurance points
    distractingSeconds: 1500, // 50% purity -> 15 purity points
    distractionTracked: true,
  });
  assert.equal(penalized.score, 85);
  assert.equal(penalized.label, "Locked In");

  const warmUp = computeSessionFocusScore({
    durationSeconds: 120,
    distractingSeconds: 120,
    distractionTracked: true,
  });
  assert.equal(warmUp.score, 10);
  assert.equal(warmUp.label, "Warm-Up");
});

test("getGoalProgressColor & computeWeeklyChartScale map red-to-green bands and distinct bar heights", () => {
  const goalSec = 8 * 3600;
  assert.equal(getGoalProgressColor(1 * 3600, goalSec).barColor, "#f43f5e");
  assert.equal(getGoalProgressColor(2.5 * 3600, goalSec).barColor, "#f97316");
  assert.equal(getGoalProgressColor(5 * 3600, goalSec).barColor, "#f59e0b");
  assert.equal(getGoalProgressColor(7 * 3600, goalSec).barColor, "#84cc16");
  const met = getGoalProgressColor(8 * 3600, goalSec);
  assert.equal(met.barColor, "#10b981");
  assert.equal(met.metGoal, true);

  // 4h23m vs 5h48m must produce clearly different scaled heights
  const scale = computeWeeklyChartScale(5 * 3600 + 48 * 60, goalSec);
  assert.equal(scale.scaleMaxSeconds, 6 * 3600);
  const monHeightPct = ((4 * 3600 + 23 * 60) / scale.scaleMaxSeconds) * 100;
  const tueHeightPct = ((5 * 3600 + 48 * 60) / scale.scaleMaxSeconds) * 100;
  assert.ok(tueHeightPct - monHeightPct > 20);
});

test("resolveDailyGoalForDate picks weekday vs weekend schedule and respects disabled toggle", () => {
  const schedule = { enabled: true, weekdayMinutes: 240, weekendMinutes: 420 };
  const wed = new Date(2026, 11, 9, 10, 0, 0); // Wednesday
  const sat = new Date(2026, 11, 12, 10, 0, 0); // Saturday
  const sun = new Date(2026, 11, 13, 10, 0, 0); // Sunday

  assert.equal(resolveDailyGoalForDate(wed, 120, schedule), 240);
  assert.equal(resolveDailyGoalForDate(sat, 120, schedule), 420);
  assert.equal(resolveDailyGoalForDate(sun, 120, schedule), 420);
  assert.equal(
    resolveDailyGoalForDate(sat, 120, { ...schedule, enabled: false }),
    120
  );
});

test("computeExamDailyPlan computes pacing and locks extra exams on Free tier", () => {
  const exams = [
    {
      id: 1,
      title: "Algorithms Final",
      subject: "Algorithms",
      exam_date: "2026-12-22",
      target_hours: 20,
    },
    {
      id: 2,
      title: "Networks Final",
      subject: "Networks",
      exam_date: "2026-12-27",
      target_hours: 30,
    },
  ];
  const daysMap: Record<string, number> = {
    "2026-12-22": 10,
    "2026-12-27": 15,
  };

  const freePlan = computeExamDailyPlan({
    exams,
    subjectTotals: { Algorithms: 10 * 3600, Networks: 0 },
    todaySubjectTotals: { Algorithms: 60 * 60, Networks: 0 },
    isPro: false,
    prefs: { bufferDays: 2, studyDaysPerWeek: 6 },
    getDaysRemaining: (d) => daysMap[d] ?? -1,
  });

  assert.equal(FREE_MAX_PLANNED_EXAMS, 1);
  assert.equal(freePlan.includedItems.length, 1);
  assert.equal(freePlan.lockedItems.length, 1);
  // Remaining at start of today: 20 - (10 - 1) = 11h over 10 days -> 66m -> rounds to 65m
  assert.equal(freePlan.byExamId[1].todayTargetMinutes, 65);
  assert.equal(freePlan.byExamId[1].isDoneToday, false);

  const proPlan = computeExamDailyPlan({
    exams,
    subjectTotals: { Algorithms: 10 * 3600, Networks: 0 },
    todaySubjectTotals: { Algorithms: 60 * 60, Networks: 0 },
    isPro: true,
    prefs: { bufferDays: 2, studyDaysPerWeek: 6 },
    getDaysRemaining: (d) => daysMap[d] ?? -1,
  });
  assert.equal(proPlan.includedItems.length, 2);
  assert.equal(proPlan.lockedItems.length, 0);
  assert.ok(
    proPlan.totalTodayTargetMinutes > freePlan.totalTodayTargetMinutes
  );
});

test("computeStudyPriorityAdvice prioritizes imminent exams and low mock scores", () => {
  const advice = computeStudyPriorityAdvice({
    exams: [
      {
        id: 1,
        title: "History Midterm",
        subject: "History",
        exam_date: "2026-12-25",
        target_hours: 15,
      },
      {
        id: 2,
        title: "Math Final",
        subject: "Calculus",
        exam_date: "2026-12-16",
        target_hours: 40,
      },
    ],
    subjectTotals: { History: 5 * 3600, Calculus: 10 * 3600 },
    mockScores: [
      {
        id: "m1",
        examId: 2,
        subject: "Calculus",
        title: "Mock #1",
        score: 58,
        maxScore: 100,
        percent: 58,
        date: "2026-12-11",
      },
    ],
    getDaysRemaining: (date) => (date === "2026-12-16" ? 4 : 13),
  });

  assert.ok(advice);
  assert.equal(advice.subject, "Calculus");
  assert.equal(advice.latestMockPercent, 58);
  assert.match(advice.reason, /4d left/);
  assert.match(advice.reason, /latest mock 58%/);
});

test("findUnseenMilestone detects crossed thresholds and ignores celebrated ones", () => {
  const first = findUnseenMilestone(102, 10, new Set());
  assert.ok(first);
  assert.equal(first.id, "hours_100");

  const next = findUnseenMilestone(102, 10, new Set(["hours_100"]));
  assert.ok(next);
  assert.equal(next.id, "hours_50");

  const streakOnly = findUnseenMilestone(
    102,
    10,
    new Set(["hours_100", "hours_50", "hours_25", "hours_10"])
  );
  assert.ok(streakOnly);
  assert.equal(streakOnly.id, "streak_7");

  const none = findUnseenMilestone(5, 3, new Set());
  assert.equal(none, null);
});

test("getBreakSummary and pruneBreakMap compute today, week, and month break totals accurately", () => {
  const ref = new Date(2026, 11, 12, 15, 0, 0); // Saturday Dec 12, 2026
  const summary = getBreakSummary(
    {
      [toBreakDateKey(ref)]: 600, // Dec 12 (today, this week, this month)
      "2026-12-08": 900, // Tuesday same week & month
      "2026-12-02": 1200, // Earlier in Dec (prior week)
      "2026-11-28": 1800, // Prior month
      bad_key: 999,
      "2026-12-10": -50,
    },
    ref
  );

  assert.equal(summary.todaySeconds, 600);
  assert.equal(summary.weekSeconds, 1500);
  assert.equal(summary.monthSeconds, 2700);
  assert.equal(summary.totalSeconds, 4500);

  const pruned = pruneBreakMap(
    {
      "2026-10-01": 100,
      "2026-10-02": 200,
      "2026-10-03": 300,
      "2026-10-04": 0,
    },
    2
  );
  assert.deepEqual(pruned, {
    "2026-10-02": 200,
    "2026-10-03": 300,
  });

  assert.equal(isLiveBreakStatus(LIVE_BREAK_STATUS_TOKEN), true);
  assert.equal(isLiveBreakStatus("Math"), false);
  assert.equal(isLiveBreakStatus(null), false);
});

test("splitSessionByLocalDay splits sessions accurately across local midnight and paused days", () => {
  // 1. Continuous 90-minute session crossing midnight: Dec 12 23:15 -> Dec 13 00:45
  const start1 = new Date(2026, 11, 12, 23, 15, 0, 0).getTime();
  const end1 = new Date(2026, 11, 13, 0, 45, 0, 0).getTime();
  const split1 = splitSessionByLocalDay({
    segments: [{ startMs: start1, endMs: end1 }],
    totalSeconds: 5400,
    fallbackStartMs: start1,
    finishMs: end1,
  });

  assert.equal(split1.length, 2);
  assert.equal(split1[0].dayKey, "2026-12-12");
  assert.equal(split1[0].durationSeconds, 2700);
  assert.equal(split1[0].isFinishDay, false);
  assert.equal(split1[1].dayKey, "2026-12-13");
  assert.equal(split1[1].durationSeconds, 2700);
  assert.equal(split1[1].isFinishDay, true);
  assert.equal(split1[1].createdAtIso, new Date(end1).toISOString());

  // 2. Paused before midnight (60m on Dec 12) + resumed after midnight (30m on Dec 13)
  const segAStart = new Date(2026, 11, 12, 22, 0, 0, 0).getTime();
  const segAEnd = new Date(2026, 11, 12, 23, 0, 0, 0).getTime();
  const segBStart = new Date(2026, 11, 13, 0, 30, 0, 0).getTime();
  const segBEnd = new Date(2026, 11, 13, 1, 0, 0, 0).getTime();
  const split2 = splitSessionByLocalDay({
    segments: [
      { startMs: segAStart, endMs: segAEnd },
      { startMs: segBStart, endMs: segBEnd },
    ],
    totalSeconds: 5400,
    fallbackStartMs: segAStart,
    finishMs: segBEnd,
  });

  assert.equal(split2.length, 2);
  assert.equal(split2[0].dayKey, "2026-12-12");
  assert.equal(split2[0].durationSeconds, 3600);
  assert.equal(split2[1].dayKey, "2026-12-13");
  assert.equal(split2[1].durationSeconds, 1800);

  // 3. Paused before midnight and finished next morning without resuming -> 100% on Dec 12
  const morningFinish = new Date(2026, 11, 13, 9, 0, 0, 0).getTime();
  const splitPausedOnly = splitSessionByLocalDay({
    segments: [{ startMs: segAStart, endMs: segAEnd }],
    totalSeconds: 3600,
    fallbackStartMs: segAStart,
    finishMs: morningFinish,
  });

  assert.equal(splitPausedOnly.length, 1);
  assert.equal(splitPausedOnly[0].dayKey, "2026-12-12");
  assert.equal(splitPausedOnly[0].durationSeconds, 3600);
  assert.equal(splitPausedOnly[0].isFinishDay, false);

  // 4. Tail trim removes idle time from the end across segments
  const trimmed = trimStudySegmentsTail(
    [
      { startMs: segAStart, endMs: segAEnd }, // 60m
      { startMs: segBStart, endMs: segBEnd }, // 30m
    ],
    45 * 60 * 1000
  );
  assert.equal(trimmed.length, 1);
  assert.equal(trimmed[0].endMs - trimmed[0].startMs, 45 * 60 * 1000);

  // 5. computeTodayActiveSeconds counts only post-midnight active seconds
  assert.equal(
    computeTodayActiveSeconds({
      segments: [{ startMs: segAStart, endMs: segAEnd }],
      activeStartMs: segBStart,
      nowMs: segBEnd,
      totalSeconds: 5400,
      fallbackStartMs: segAStart,
      todayDayKey: "2026-12-13",
    }),
    1800
  );
  assert.equal(
    computeTodayActiveSeconds({
      segments: [{ startMs: segAStart, endMs: segAEnd }],
      activeStartMs: null,
      nowMs: morningFinish,
      totalSeconds: 3600,
      fallbackStartMs: segAStart,
      todayDayKey: "2026-12-13",
    }),
    0
  );
});

test("computeDeepWorkInsights identifies peak focus window, ideal session length, and study-break ratios", () => {
  const refMs = new Date(2026, 11, 13, 12, 0, 0).getTime();
  const morningLong = new Date(2026, 11, 12, 9, 30, 0).toISOString();
  const morningDeep = new Date(2026, 11, 13, 10, 0, 0).toISOString();
  const nightShort = new Date(2026, 11, 12, 22, 30, 0).toISOString();

  const insights = computeDeepWorkInsights(
    [
      { duration: 3600, created_at: morningLong }, // 60m -> deep bucket (100 score)
      { duration: 3000, created_at: morningDeep }, // 50m -> deep bucket (100 score)
      { duration: 900, created_at: nightShort }, // 15m -> short bucket (51 score)
    ],
    {
      "2026-12-12": 1200, // 20m break
      "2026-12-13": 600, // 10m break -> total 30m break vs 125m study (~19% balanced)
    },
    refMs
  );

  assert.equal(insights.sessionCount, 3);
  assert.ok(insights.peakWindow);
  assert.equal(insights.peakWindow.id, "morning");
  assert.equal(insights.peakWindow.avgFocusScore, 100);
  assert.ok(insights.weakestWindow);
  assert.equal(insights.weakestWindow.id, "night");
  assert.ok(insights.idealLength);
  assert.equal(insights.idealLength.id, "deep");
  assert.ok(insights.studyBreakRatio);
  assert.equal(insights.studyBreakRatio.status, "balanced");

  const lowBreaks = computeDeepWorkInsights(
    [{ duration: 3600, created_at: morningLong }],
    { "2026-12-12": 120 }, // 2m break for 60m study -> <8%
    refMs
  );
  assert.equal(lowBreaks.studyBreakRatio?.status, "low_breaks");

  const noBreaks = computeDeepWorkInsights(
    [{ duration: 3600, created_at: morningLong }],
    {},
    refMs
  );
  assert.equal(noBreaks.studyBreakRatio?.status, "no_breaks");
});

test("computeExamReadinessScore combines hours, syllabus, and mock signals dynamically", () => {
  const empty = computeExamReadinessScore({
    loggedHours: 4,
    targetHours: null,
    syllabusCompleted: 0,
    syllabusTotal: 0,
    mockAvgPercent: null,
  });
  assert.equal(empty, null);

  // Full 3 signals: 80% hours (0.5), 100% syllabus (0.3), 75% mock (0.2) -> 40 + 30 + 15 = 85
  const full = computeExamReadinessScore({
    loggedHours: 16,
    targetHours: 20,
    syllabusCompleted: 10,
    syllabusTotal: 10,
    mockAvgPercent: 75,
  });
  assert.ok(full);
  assert.equal(full.score, 85);
  assert.equal(full.label, "Exam Ready");
  assert.equal(full.signalsUsed, 3);

  // Partial signals (syllabus only: 6/10 -> 60% On Track)
  const partial = computeExamReadinessScore({
    loggedHours: 0,
    targetHours: null,
    syllabusCompleted: 6,
    syllabusTotal: 10,
    mockAvgPercent: null,
  });
  assert.ok(partial);
  assert.equal(partial.score, 60);
  assert.equal(partial.label, "On Track");
  assert.equal(partial.signalsUsed, 1);
});

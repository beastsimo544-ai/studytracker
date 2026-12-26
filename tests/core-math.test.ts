import test from "node:test";
import assert from "node:assert/strict";

import {
  computeStreaksWithFreezes,
  toLocalIsoDateKey,
} from "../src/lib/streak-math.ts";
import {
  computeDailyWeightedFocusSummary,
  computeSessionFocusScore,
  computeUltradianWeightedMinutes,
  evaluateBreakSwitch,
  getUltradianZone,
  MAX_EARLY_SWITCH_PENALTY_POINTS,
} from "../src/lib/focus-score.ts";
import {
  archiveExpiredDuelsPure,
  evaluateWeeklyDuel,
  getCurrentWeekBounds,
} from "../src/lib/weekly-duels.ts";
import { SOUNDSCAPE_PRESETS } from "../src/lib/soundscapes.ts";
import { findNextNameplateUnlock } from "../src/lib/nameplate-effects.ts";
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
  encodeLiveBreakStatus,
  getBreakSummary,
  isLiveBreakStatus,
  LIVE_BREAK_STATUS_TOKEN,
  parseLiveBreakStatus,
  pruneBreakMap,
  toBreakDateKey,
} from "../src/lib/break-tracker.ts";
import {
  getNextStudyDayResetMs,
  getStudyDayStartDate,
  toStudyDayKey,
} from "../src/lib/study-day.ts";
import { evaluateStudyRewards } from "../src/lib/study-rewards.ts";
import {
  computeTodayActiveSeconds,
  splitSessionByLocalDay,
  trimStudySegmentsTail,
} from "../src/lib/session-day-split.ts";
import { computeDeepWorkInsights } from "../src/lib/deep-work-insights.ts";
import {
  buildExamStudyDayGlowMap,
  computePauseAverageStats,
  encodeSessionNoteWithTags,
  parseSessionNoteAndTags,
  STUDY_LOCATIONS,
} from "../src/lib/session-tags.ts";
import {
  formatCourseLabel,
  getResourcePlatformMeta,
  getStudyFieldMeta,
  normalizeStudyField,
  validateAndNormalizeResourceUrl,
} from "../src/lib/course-hub-math.ts";
import { evaluateAchievements } from "../src/lib/achievements.ts";
import {
  NAMEPLATE_EFFECTS,
  getNameplateEffectForAchievement,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
} from "../src/lib/nameplate-effects.ts";
import {
  computeManualSubjectGoalProgress,
  sanitizeManualSubjectGoals,
} from "../src/lib/manual-subject-goals.ts";
import {
  AMBIENT_LIGHTNING_FLASH_EVENT,
  SOUNDSCAPE_OPTIONS,
  computeLightningThunderDelayMs,
  mapAmbientBackgroundToSoundscape,
} from "../src/lib/focus-soundscapes.ts";
import {
  canViewerSeeProfileStats,
  DEFAULT_PRIVACY_PREFS,
  normalizePrivacyPrefs,
  shouldBroadcastLiveStudyStatus,
} from "../src/lib/privacy-prefs-math.ts";
import {
  escapePostgresIlikeExact,
  findOrphanedSessionSubjects,
  lookupSubjectSeconds,
  normalizeSubjectKey,
  renameSubjectInRecord,
  subjectsMatch,
  suggestRenamedSubjectMatch,
} from "../src/lib/subject-matching.ts";
import {
  canShowEffectUnlockModal,
  getEffectsTabHref,
  isFocusTimerRunningFromRaw,
  mergePendingEffectUnlocks,
  parsePendingEffectUnlocks,
} from "../src/lib/effect-unlock-queue.ts";
import {
  encodeDailyChampionQuote,
  evaluateChampionQuoteEligibility,
} from "../src/lib/champion-quote.ts";
import {
  computeNotificationUnreadCount,
  removePendingFriendRequest,
  stripLegacyFriendRequestNotifications,
  upsertPendingFriendRequest,
} from "../src/lib/friend-requests.ts";
import {
  ANDROID_BETA_CLICKED_STEPS_KEY,
  ANDROID_BETA_MODAL_STORAGE_KEY,
  ANDROID_BETA_STEPS,
  APP_NAV_GLOW_CLICKED_KEY,
  isBetaStepUnlocked,
  isTerminalBetaModalStatus,
  parseClickedBetaSteps,
  shouldAutoOpenBetaModal,
  shouldGlowAppNav,
} from "../src/lib/android-beta-modal.ts";
import {
  buildLocalStudyTimerPayloadFromSynced,
  MAX_SYNCED_RUNNING_AGE_MS,
  parseSyncedTimerState,
  shouldApplyRemoteTimerState,
  synthesizeSyncedTimerFromLegacyLiveStatus,
} from "../src/lib/timer-sync-math.ts";
import {
  COLOR_MODE_STORAGE_KEY,
  DARK_THEME_BG,
  getThemeMetaColor,
  LIGHT_THEME_BG,
  normalizeColorModePreference,
  OLED_THEME_BG,
  resolveColorMode,
} from "../src/lib/color-mode-math.ts";
import { computeExamReadinessScore } from "../src/lib/study-insights.ts";
import {
  AUTO_PAUSE_UNATTENDED_MS,
  CHECK_IN_PROMPT_AFTER_MS,
  clampTrackedBreakSeconds,
  computeTrimmedSessionState,
  evaluateUnattendedTimer,
  MAX_TRACKED_BREAK_SECONDS,
} from "../src/lib/forgotten-timer.ts";
import {
  countryCodeToFlag,
  formatCountryBadge,
  normalizeCountryCode,
} from "../src/lib/country-format.ts";
import {
  resolvePostLoginPath,
  sanitizeNextPath,
} from "../src/lib/auth-redirect.ts";
import {
  countCompletedReferrals,
  hasUnlockedGoldenCoupon,
} from "../src/lib/golden-coupon.ts";
import {
  isMoroccoRegionalPricingCountry,
  resolveRegionalProPricing,
} from "../src/lib/regional-pricing.ts";
import {
  detectIosInAppBrowser,
  evaluateIosInstallPrompt,
  getIosWebPushState,
  isIosDevice,
} from "../src/lib/ios-pwa.ts";
import {
  applyLocalSessionDelete,
  applyLocalSessionUpsert,
  DEFAULT_DELTA_OVERLAP_MS,
  DEFAULT_FULL_RESYNC_INTERVAL_MS,
  getDeltaCursorIso,
  mergeDeltaSessions,
  shouldRunFullResync,
} from "../src/lib/session-cache-math.ts";
import {
  DEFAULT_AMBIENT_BACKGROUND,
  isValidAmbientBackgroundId,
  resolveAmbientBackgroundId,
} from "../src/lib/ambient-background-math.ts";
import {
  computeSessionTimeRange,
  computeSubjectTimeRanges,
  formatTimeRange,
  resolveSessionStartMs,
} from "../src/lib/session-time-range.ts";
import {
  formatNowPlayingDisplay,
  getNowPlayingSourceMeta,
  isNowPlayingFresh,
  NOW_PLAYING_STALE_MS,
  parseNowPlaying,
  resolveVisibleNowPlaying,
} from "../src/lib/now-playing-math.ts";

test("country helpers normalize ISO codes, build flags, and reject placeholders", () => {
  assert.equal(normalizeCountryCode(" ma "), "MA");
  assert.equal(countryCodeToFlag("ma"), "🇲🇦");
  assert.equal(countryCodeToFlag("US"), "🇺🇸");
  const badge = formatCountryBadge("MA");
  assert.ok(badge);
  assert.equal(badge.code, "MA");
  assert.equal(badge.flag, "🇲🇦");
  assert.equal(badge.name, "Morocco");
  for (const bad of ["XX", "T1", "ZZ", "123", "", null, undefined]) {
    assert.equal(normalizeCountryCode(bad), null);
    assert.equal(formatCountryBadge(bad), null);
  }
});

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

test("computeSessionFocusScore applies 90-minute ultradian curve, early switch penalties, and planned break grace", () => {
  // Exact ultradian curve math
  assert.equal(computeUltradianWeightedMinutes(20), 12); // 20 * 0.6
  assert.equal(computeUltradianWeightedMinutes(60), 52); // 12 + 40 * 1.0
  assert.equal(computeUltradianWeightedMinutes(90), 89.5); // 52 + 30 * 1.25

  // Zone multipliers
  assert.equal(getUltradianZone(10).multiplier, 0.6);
  assert.equal(getUltradianZone(45).multiplier, 1);
  assert.equal(getUltradianZone(75).multiplier, 1.25);

  // Switch evaluation: <60m penalized (-5), >=60m planned recovery (0)
  assert.deepEqual(evaluateBreakSwitch(25 * 60), {
    isEarlySwitch: true,
    isPlannedBreak: false,
    penaltyPoints: 5,
  });
  assert.deepEqual(evaluateBreakSwitch(60 * 60), {
    isEarlySwitch: false,
    isPlannedBreak: true,
    penaltyPoints: 0,
  });

  // Uninterrupted 90m block = 100% Deep Flow
  const deep = computeSessionFocusScore({
    durationSeconds: 90 * 60,
    distractingSeconds: 0,
    distractionTracked: true,
  });
  assert.equal(deep.score, 100);
  assert.equal(deep.label, "Deep Flow");
  assert.equal(deep.longestBlockMinutes, 90);

  // Single 90m block with 1 planned break (0 penalty) stays 100%
  const planned = computeSessionFocusScore({
    durationSeconds: 90 * 60,
    blockDurationsSeconds: [90 * 60],
    earlySwitches: 0,
    plannedBreaks: 1,
  });
  assert.equal(planned.score, 100);
  assert.equal(planned.penaltyPoints, 0);

  // Fragmented 90m (3x 30m blocks + 2 early switches) scores significantly lower
  const fragmented = computeSessionFocusScore({
    durationSeconds: 90 * 60,
    blockDurationsSeconds: [30 * 60, 30 * 60, 30 * 60],
    earlySwitches: 2,
  });
  assert.ok(fragmented.score < deep.score);
  assert.equal(fragmented.penaltyPoints, 10);
  assert.equal(fragmented.longestBlockMinutes, 30);

  // Pure warm-up block with distraction drag stays bounded 0–100
  const warmUp = computeSessionFocusScore({
    durationSeconds: 120,
    distractingSeconds: 120,
    distractionTracked: true,
  });
  assert.ok(warmUp.score >= 0 && warmUp.score <= 100);
  assert.equal(warmUp.label, "Warm-Up");

  // Daily summary combines prior blocks + live uninterrupted block
  const daily = computeDailyWeightedFocusSummary({
    priorSessionBlocksSeconds: [60 * 60],
    currentBlockSeconds: 65 * 60,
    earlySwitches: 0,
    plannedBreaks: 1,
  });
  assert.equal(daily.currentZone, "deep_flow");
  assert.equal(daily.currentMultiplier, 1.25);
  assert.equal(daily.longestBlockMinutes, 65);
  assert.ok(daily.score >= 85 && daily.score <= 100);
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

test("computeExamDailyPlan supports 1/2/3 subjects per day rotation, scaling, urgent pins & manual overrides", () => {
  const exams = [
    { id: 1, title: "Math Final", subject: "Math", exam_date: "2026-12-25", target_hours: 20 },
    { id: 2, title: "Physics Final", subject: "Physics", exam_date: "2026-12-25", target_hours: 20 },
    { id: 3, title: "Chemistry Final", subject: "Chemistry", exam_date: "2026-12-25", target_hours: 20 },
    { id: 4, title: "Biology Final", subject: "Biology", exam_date: "2026-12-25", target_hours: 20 },
  ];
  const getDays = () => 10;

  const allMode = computeExamDailyPlan({
    exams,
    subjectTotals: {},
    todaySubjectTotals: {},
    isPro: true,
    prefs: { bufferDays: 0, studyDaysPerWeek: 7, maxSubjectsPerDay: "all" },
    getDaysRemaining: getDays,
    todayKey: "2026-12-15",
  });
  assert.equal(allMode.todayItems.length, 4);
  assert.equal(allMode.offDayItems.length, 0);
  assert.equal(allMode.byExamId[1].todayTargetMinutes, 120);

  // Limit to 2/day -> 2 active scaled up to ~240m each, 2 resting with 0m
  const twoPerDayA = computeExamDailyPlan({
    exams,
    subjectTotals: {},
    todaySubjectTotals: {},
    isPro: true,
    prefs: { bufferDays: 0, studyDaysPerWeek: 7, maxSubjectsPerDay: 2 },
    getDaysRemaining: getDays,
    todayKey: "2026-12-15",
  });
  assert.equal(twoPerDayA.todayItems.length, 2);
  assert.equal(twoPerDayA.offDayItems.length, 2);
  assert.ok(twoPerDayA.todayItems[0].todayTargetMinutes >= 200);
  for (const offItem of twoPerDayA.offDayItems) {
    assert.equal(offItem.todayTargetMinutes, 0);
    assert.equal(offItem.isOffDay, true);
  }

  // Next day rotates to the other 2 exams
  const twoPerDayB = computeExamDailyPlan({
    exams,
    subjectTotals: {},
    todaySubjectTotals: {},
    isPro: true,
    prefs: { bufferDays: 0, studyDaysPerWeek: 7, maxSubjectsPerDay: 2 },
    getDaysRemaining: getDays,
    todayKey: "2026-12-16",
  });
  const idsA = new Set(twoPerDayA.todayItems.map((i) => i.exam.id));
  const idsB = new Set(twoPerDayB.todayItems.map((i) => i.exam.id));
  assert.notDeepEqual(Array.from(idsA).sort(), Array.from(idsB).sort());

  // Already studied today or forced/skipped overrides take precedence
  const firstOffId = twoPerDayA.offDayItems[0].exam.id;
  const firstOnId = twoPerDayA.todayItems[0].exam.id;
  const overridden = computeExamDailyPlan({
    exams,
    subjectTotals: { [twoPerDayA.offDayItems[1].exam.subject!]: 1800 },
    todaySubjectTotals: { [twoPerDayA.offDayItems[1].exam.subject!]: 1800 },
    isPro: true,
    prefs: { bufferDays: 0, studyDaysPerWeek: 7, maxSubjectsPerDay: 2 },
    getDaysRemaining: getDays,
    todayKey: "2026-12-15",
    forcedExamIds: [firstOffId],
    skippedExamIds: [firstOnId],
  });
  const overriddenIds = new Set(overridden.todayItems.map((i) => i.exam.id));
  assert.ok(overriddenIds.has(firstOffId));
  assert.ok(overriddenIds.has(twoPerDayA.offDayItems[1].exam.id));
  assert.ok(!overriddenIds.has(firstOnId));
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
  assert.equal(isLiveBreakStatus(encodeLiveBreakStatus("toilet")), true);
  assert.equal(isLiveBreakStatus(encodeLiveBreakStatus("custom", "Stretch")), true);
  assert.equal(isLiveBreakStatus("Math"), false);
  assert.equal(isLiveBreakStatus(null), false);

  const toiletParsed = parseLiveBreakStatus(encodeLiveBreakStatus("toilet"));
  assert.equal(toiletParsed.isBreak, true);
  assert.equal(toiletParsed.type, "toilet");
  assert.equal(toiletParsed.label, "Toilet Break");

  const customParsed = parseLiveBreakStatus(
    encodeLiveBreakStatus("custom", "Coffee Run")
  );
  assert.equal(customParsed.isBreak, true);
  assert.equal(customParsed.type, "custom");
  assert.equal(customParsed.label, "Coffee Run");

  const genericParsed = parseLiveBreakStatus(LIVE_BREAK_STATUS_TOKEN);
  assert.equal(genericParsed.isBreak, true);
  assert.equal(genericParsed.label, "On Break");
});

test("study-day helpers reset at 4:00 AM local time and compute streaks before 4 AM", () => {
  // 02:30 AM on Dec 13 belongs to study day 2026-12-12
  const lateNight = new Date(2026, 11, 13, 2, 30, 0, 0);
  assert.equal(toStudyDayKey(lateNight), "2026-12-12");
  assert.equal(
    getStudyDayStartDate(lateNight).getTime(),
    new Date(2026, 11, 12, 4, 0, 0, 0).getTime()
  );
  assert.equal(
    getNextStudyDayResetMs(lateNight),
    new Date(2026, 11, 13, 4, 0, 0, 0).getTime()
  );

  // 04:05 AM on Dec 13 belongs to study day 2026-12-13
  const earlyMorning = new Date(2026, 11, 13, 4, 5, 0, 0);
  assert.equal(toStudyDayKey(earlyMorning), "2026-12-13");
  assert.equal(
    getStudyDayStartDate(earlyMorning).getTime(),
    new Date(2026, 11, 13, 4, 0, 0, 0).getTime()
  );
});

test("splitSessionByLocalDay splits sessions accurately across the 4 AM reset boundary", () => {
  // 1. Session from Dec 12 23:15 -> Dec 13 00:45 stays 100% on study day 2026-12-12 (before 4 AM)
  const nightStart = new Date(2026, 11, 12, 23, 15, 0, 0).getTime();
  const nightEnd = new Date(2026, 11, 13, 0, 45, 0, 0).getTime();
  const sameStudyDaySplit = splitSessionByLocalDay({
    segments: [{ startMs: nightStart, endMs: nightEnd }],
    totalSeconds: 5400,
    fallbackStartMs: nightStart,
    finishMs: nightEnd,
  });
  assert.equal(sameStudyDaySplit.length, 1);
  assert.equal(sameStudyDaySplit[0].dayKey, "2026-12-12");
  assert.equal(sameStudyDaySplit[0].durationSeconds, 5400);
  assert.equal(sameStudyDaySplit[0].isFinishDay, true);

  // 2. Continuous 90-minute session crossing 4:00 AM: Dec 13 03:15 -> Dec 13 04:45
  const start1 = new Date(2026, 11, 13, 3, 15, 0, 0).getTime();
  const end1 = new Date(2026, 11, 13, 4, 45, 0, 0).getTime();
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

  // 3. Paused before 4 AM (60m) + resumed after 4 AM (30m)
  const segAStart = new Date(2026, 11, 13, 2, 0, 0, 0).getTime();
  const segAEnd = new Date(2026, 11, 13, 3, 0, 0, 0).getTime();
  const segBStart = new Date(2026, 11, 13, 4, 30, 0, 0).getTime();
  const segBEnd = new Date(2026, 11, 13, 5, 0, 0, 0).getTime();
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

  // 4. Paused before 4 AM and finished later that day without resuming -> 100% on Dec 12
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

  // 5. Tail trim removes idle time from the end across segments
  const trimmed = trimStudySegmentsTail(
    [
      { startMs: segAStart, endMs: segAEnd }, // 60m
      { startMs: segBStart, endMs: segBEnd }, // 30m
    ],
    45 * 60 * 1000
  );
  assert.equal(trimmed.length, 1);
  assert.equal(trimmed[0].endMs - trimmed[0].startMs, 45 * 60 * 1000);

  // 6. computeTodayActiveSeconds counts only post-4AM active seconds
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

test("evaluateStudyRewards sorts milestones, computes progress, and tracks claimed status", () => {
  const rewards = [
    { id: "r2", targetMinutes: 240, title: "Play 1 game", emoji: "🎮" },
    { id: "r1", targetMinutes: 120, title: "Eat chocolate", emoji: "🍫" },
  ];

  // Studied 2.5h (9000s), claimed r1
  const res = evaluateStudyRewards(rewards, 9000, ["r1"]);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].id, "r1"); // sorted ascending
  assert.equal(res.items[0].unlocked, true);
  assert.equal(res.items[0].claimed, true);
  assert.equal(res.items[0].progressPct, 100);

  assert.equal(res.items[1].id, "r2");
  assert.equal(res.items[1].unlocked, false);
  assert.equal(res.items[1].remainingSeconds, 5400); // 1.5h left
  assert.equal(res.claimedCount, 1);
  assert.equal(res.unlockedUnclaimedCount, 0);
  assert.ok(res.nextReward);
  assert.equal(res.nextReward.id, "r2");
});

test("computeDeepWorkInsights identifies peak focus window, ideal session length, and study-break ratios", () => {
  const refMs = new Date(2026, 11, 13, 12, 0, 0).getTime();
  const morningLong = new Date(2026, 11, 12, 9, 30, 0).toISOString();
  const morningDeep = new Date(2026, 11, 13, 10, 0, 0).toISOString();
  const nightShort = new Date(2026, 11, 12, 22, 30, 0).toISOString();

  const insights = computeDeepWorkInsights(
    [
      { duration: 3600, created_at: morningLong }, // 60m -> deep bucket (87 ultradian score)
      { duration: 3000, created_at: morningDeep }, // 50m -> deep bucket (84 ultradian score)
      { duration: 900, created_at: nightShort }, // 15m -> short bucket (60 ultradian score)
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
  assert.equal(insights.peakWindow.avgFocusScore, 86);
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

test("session-tags encodes/parses [pauses:N] alongside tags and computeDeepWorkInsights aggregates pauseStats", () => {
  const encoded = encodeSessionNoteWithTags("Finished Ch. 4", ["deep_flow"], 2);
  assert.equal(encoded, "[pauses:2] [tag:deep_flow] Finished Ch. 4");

  const parsed = parseSessionNoteAndTags(encoded);
  assert.equal(parsed.pauseCount, 2);
  assert.deepEqual(parsed.tags, ["deep_flow"]);
  assert.equal(parsed.cleanNote, "Finished Ch. 4");

  const legacyParsed = parseSessionNoteAndTags("[tag:exam_drill] Past paper");
  assert.equal(legacyParsed.pauseCount, null);
  assert.deepEqual(legacyParsed.tags, ["exam_drill"]);
  assert.equal(legacyParsed.cleanNote, "Past paper");

  const nowIso = new Date(2026, 11, 16, 14, 0, 0).toISOString();
  const avgOnly = computePauseAverageStats([
    { note: "[pauses:0]" },
    { note: "[pauses:3] Interrupted once" },
    { note: "Legacy note without pauses" },
    { note: "[pauses:1] [tag:breakthrough]" },
  ]);
  assert.ok(avgOnly);
  assert.equal(avgOnly.trackedSessions, 3);
  assert.equal(avgOnly.totalPauses, 4);
  assert.equal(avgOnly.avgPausesPerSession, 1.3);
  assert.equal(avgOnly.zeroPauseSessions, 1);
  assert.equal(avgOnly.zeroPausePercent, 33);

  const insightsWithPauses = computeDeepWorkInsights([
    { duration: 1800, created_at: nowIso, note: "[pauses:0]" },
    { duration: 2400, created_at: nowIso, note: "[pauses:2] Ch. 5" },
    { duration: 30, created_at: nowIso, note: "[pauses:5]" }, // <60s ignored
  ]);
  assert.ok(insightsWithPauses.pauseStats);
  assert.equal(insightsWithPauses.pauseStats.trackedSessions, 2);
  assert.equal(insightsWithPauses.pauseStats.avgPausesPerSession, 1);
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

test("evaluateUnattendedTimer flags 2.5h check-in and 3h auto-pause while ignoring Pomodoro", () => {
  const startMs = 1_700_000_000_000;

  assert.equal(
    evaluateUnattendedTimer({
      timerMode: "stopwatch",
      pomodoroPhase: "focus",
      startedAt: startMs,
      lastCheckInAt: startMs,
      nowMs: startMs + 60 * 60 * 1000,
    }).status,
    "ok"
  );

  const checkIn = evaluateUnattendedTimer({
    timerMode: "stopwatch",
    pomodoroPhase: "focus",
    startedAt: startMs,
    lastCheckInAt: startMs,
    nowMs: startMs + CHECK_IN_PROMPT_AFTER_MS + 10_000,
  });
  assert.equal(checkIn.status, "check_in");
  if (checkIn.status === "check_in") {
    assert.ok(checkIn.secondsUntilAutoPause > 0);
  }

  const autoPaused = evaluateUnattendedTimer({
    timerMode: "target",
    pomodoroPhase: "focus",
    startedAt: startMs,
    lastCheckInAt: startMs,
    nowMs: startMs + AUTO_PAUSE_UNATTENDED_MS + 5 * 60 * 60 * 1000,
  });
  assert.equal(autoPaused.status, "auto_pause");

  assert.equal(
    evaluateUnattendedTimer({
      timerMode: "pomodoro",
      pomodoroPhase: "focus",
      startedAt: startMs,
      lastCheckInAt: startMs,
      nowMs: startMs + 10 * 60 * 60 * 1000,
    }).status,
    "ok"
  );
});

test("computeTrimmedSessionState trims overnight inflation and clampTrackedBreakSeconds caps breaks at 2h", () => {
  const startMs = 1_700_000_000_000;
  const nowMs = startMs + 10 * 3600 * 1000;
  const trimmed = computeTrimmedSessionState({
    accumulatedMs: 0,
    startedAt: startMs,
    segments: [],
    keepSeconds: 90 * 60,
    nowMs,
  });

  assert.equal(trimmed.nextSeconds, 5400);
  assert.equal(trimmed.nextSegments.length, 1);
  assert.equal(trimmed.nextSegments[0].startMs, startMs);
  assert.equal(trimmed.nextSegments[0].endMs, startMs + 5400 * 1000);

  const normalBreak = clampTrackedBreakSeconds(900);
  assert.deepEqual(normalBreak, { clampedSeconds: 900, wasCapped: false });

  const overnightBreak = clampTrackedBreakSeconds(9 * 3600);
  assert.deepEqual(overnightBreak, {
    clampedSeconds: MAX_TRACKED_BREAK_SECONDS,
    wasCapped: true,
  });
});

test("sanitizeNextPath and resolvePostLoginPath honor safe next paths and active timers only", () => {
  assert.equal(sanitizeNextPath("/invite"), "/invite");
  assert.equal(sanitizeNextPath("/pricing?code=TEST"), "/pricing?code=TEST");
  assert.equal(sanitizeNextPath("//evil.com"), null);
  assert.equal(sanitizeNextPath("https://evil.com"), null);
  assert.equal(sanitizeNextPath("/\\evil"), null);
  assert.equal(sanitizeNextPath("/login"), null);
  assert.equal(sanitizeNextPath("/register?ref=ABC"), null);

  assert.equal(
    resolvePostLoginPath("/invite", JSON.stringify({ isRunning: true })),
    "/invite"
  );
  assert.equal(
    resolvePostLoginPath("https://evil.com", JSON.stringify({ isRunning: false })),
    "/dashboard"
  );
  assert.equal(
    resolvePostLoginPath(null, JSON.stringify({ isRunning: true })),
    "/timer"
  );
  assert.equal(
    resolvePostLoginPath(null, JSON.stringify({ isRunning: false })),
    "/dashboard"
  );
  assert.equal(resolvePostLoginPath(null, "not-json"), "/dashboard");
});

test("countCompletedReferrals and hasUnlockedGoldenCoupon require 5 completed invites", () => {
  assert.equal(countCompletedReferrals(null), 0);
  assert.equal(hasUnlockedGoldenCoupon(null), false);

  const partial = {
    referrer_referrals: [
      { status: "completed" },
      { status: "completed" },
      { status: "completed" },
      { status: "completed" },
      { status: "pending" },
      { status: "pending" },
    ],
  };
  assert.equal(countCompletedReferrals(partial), 4);
  assert.equal(hasUnlockedGoldenCoupon(partial), false);

  const unlocked = {
    referrer_referrals: [
      { status: "completed" },
      { status: "completed" },
      { status: "completed" },
      { status: "completed" },
      { status: "pending" },
      { status: "completed" },
    ],
  };
  assert.equal(countCompletedReferrals(unlocked), 5);
  assert.equal(hasUnlockedGoldenCoupon(unlocked), true);
});

test("isMoroccoRegionalPricingCountry and resolveRegionalProPricing apply $1/$12 only for MA", () => {
  assert.equal(isMoroccoRegionalPricingCountry("MA"), true);
  assert.equal(isMoroccoRegionalPricingCountry(" ma "), true);
  for (const other of ["US", "FR", "GB", "XX", "T1", "", null, undefined]) {
    assert.equal(isMoroccoRegionalPricingCountry(other), false);
  }

  assert.deepEqual(resolveRegionalProPricing("MA"), {
    isMorocco: true,
    monthlyPriceLabel: "$1",
    yearlyPriceLabel: "$12",
    yearlyMonthlyEquivalent: "1.00",
  });
  assert.deepEqual(resolveRegionalProPricing("US"), {
    isMorocco: false,
    monthlyPriceLabel: "$3",
    yearlyPriceLabel: "$30",
    yearlyMonthlyEquivalent: "2.50",
  });
});

test("iOS PWA helpers detect devices, in-app browsers, install prompts, and Web Push standalone gating", () => {
  const iphoneSafariUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
  const instagramIosUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 324.0.0.22.104";
  const tiktokIosUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 BytedanceWebview/d8a21c6";
  const ipadDesktopUa =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
  const androidChromeUa =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

  assert.equal(isIosDevice(iphoneSafariUa, "iPhone", 5), true);
  assert.equal(isIosDevice(ipadDesktopUa, "MacIntel", 5), true);
  assert.equal(isIosDevice(ipadDesktopUa, "MacIntel", 0), false);
  assert.equal(isIosDevice(androidChromeUa, "Linux armv8l", 5), false);

  assert.deepEqual(detectIosInAppBrowser(instagramIosUa), {
    isInApp: true,
    appName: "Instagram",
  });
  assert.deepEqual(detectIosInAppBrowser(tiktokIosUa), {
    isInApp: true,
    appName: "TikTok",
  });
  assert.deepEqual(detectIosInAppBrowser(iphoneSafariUa), {
    isInApp: false,
    appName: null,
  });

  assert.deepEqual(
    evaluateIosInstallPrompt({
      userAgent: instagramIosUa,
      platform: "iPhone",
      maxTouchPoints: 5,
      isNativeCapacitor: false,
      isStandalone: false,
    }),
    { mode: "in_app_browser", appName: "Instagram" }
  );
  assert.deepEqual(
    evaluateIosInstallPrompt({
      userAgent: iphoneSafariUa,
      platform: "iPhone",
      maxTouchPoints: 5,
      isNativeCapacitor: false,
      isStandalone: false,
    }),
    { mode: "safari_install", appName: null }
  );
  assert.deepEqual(
    evaluateIosInstallPrompt({
      userAgent: iphoneSafariUa,
      platform: "iPhone",
      maxTouchPoints: 5,
      isNativeCapacitor: false,
      isStandalone: true,
    }),
    { mode: "hidden", appName: null }
  );
  assert.deepEqual(
    evaluateIosInstallPrompt({
      userAgent: androidChromeUa,
      platform: "Linux armv8l",
      maxTouchPoints: 5,
      isNativeCapacitor: false,
      isStandalone: false,
    }),
    { mode: "hidden", appName: null }
  );

  assert.equal(
    getIosWebPushState({
      isIos: true,
      isStandalone: false,
      hasNotificationApi: false,
    }),
    "requires_standalone"
  );
  assert.equal(
    getIosWebPushState({
      isIos: true,
      isStandalone: true,
      hasNotificationApi: true,
    }),
    "supported"
  );
  assert.equal(
    getIosWebPushState({
      isIos: false,
      isStandalone: false,
      hasNotificationApi: true,
    }),
    "supported"
  );
  assert.equal(
    getIosWebPushState({
      isIos: false,
      isStandalone: false,
      hasNotificationApi: false,
    }),
    "unsupported"
  );
});

test("session-cache-math merges deltas, updates/deletes locally, and computes delta cursors", () => {
  const s1 = {
    id: 1,
    subject: "Math",
    duration: 1800,
    created_at: "2026-12-15T06:00:00.000Z",
    note: "old",
  };
  const s2 = {
    id: 2,
    subject: "Physics",
    duration: 3600,
    created_at: "2026-12-15T07:00:00.000Z",
    note: null,
  };
  const s1Updated = {
    id: 1,
    subject: "Math",
    duration: 2400,
    created_at: "2026-12-15T06:00:00.000Z",
    note: "edited",
  };
  const s3 = {
    id: 3,
    subject: "Biology",
    duration: 900,
    created_at: "2026-12-15T08:00:00.000Z",
    note: null,
  };

  const merged = mergeDeltaSessions([s1, s2], [s1Updated, s3]);
  assert.deepEqual(
    merged.map((s) => s.id),
    [3, 2, 1]
  );
  assert.equal(merged[2].duration, 2400);
  assert.equal(merged[2].note, "edited");

  const cursor = getDeltaCursorIso(merged);
  assert.equal(
    cursor,
    new Date(
      Date.parse("2026-12-15T08:00:00.000Z") - DEFAULT_DELTA_OVERLAP_MS
    ).toISOString()
  );
  assert.equal(getDeltaCursorIso([]), null);

  assert.equal(shouldRunFullResync(null, 10_000), true);
  assert.equal(shouldRunFullResync(0, 10_000), true);
  assert.equal(shouldRunFullResync(10_000, 20_000), false);
  assert.equal(
    shouldRunFullResync(10_000, 10_000 + DEFAULT_FULL_RESYNC_INTERVAL_MS),
    true
  );

  const upserted = applyLocalSessionUpsert([s2], s3);
  assert.deepEqual(
    upserted.map((s) => s.id),
    [3, 2]
  );
  const deleted = applyLocalSessionDelete(upserted, 2);
  assert.deepEqual(
    deleted.map((s) => s.id),
    [3]
  );
});

test("ambient background helpers validate nature presets, default to snow, migrate legacy ids, and respect OLED mode", () => {
  assert.equal(isValidAmbientBackgroundId("snow"), true);
  assert.equal(isValidAmbientBackgroundId("rain"), true);
  assert.equal(isValidAmbientBackgroundId("storm"), true);
  assert.equal(isValidAmbientBackgroundId("wind"), true);
  assert.equal(isValidAmbientBackgroundId("fireflies"), true);
  assert.equal(isValidAmbientBackgroundId("off"), true);
  assert.equal(isValidAmbientBackgroundId("invalid"), false);

  assert.equal(
    resolveAmbientBackgroundId(null, false),
    DEFAULT_AMBIENT_BACKGROUND
  );
  assert.equal(resolveAmbientBackgroundId("unknown", false), "snow");
  assert.equal(resolveAmbientBackgroundId("off", false), "off");
  assert.equal(resolveAmbientBackgroundId("storm", false), "storm");
  assert.equal(resolveAmbientBackgroundId("aurora", false), "snow");
  assert.equal(resolveAmbientBackgroundId("ocean", false), "wind");
  assert.equal(resolveAmbientBackgroundId("nebula", false), "storm");
  assert.equal(resolveAmbientBackgroundId("ember", false), "fireflies");
  assert.equal(resolveAmbientBackgroundId("rain", true), "off");
});

test("session time range helpers compute subject and whole-day start-to-finish spans", () => {
  const mathStart = "2026-12-17T08:15:00.000Z";
  const mathEnd = "2026-12-17T09:00:00.000Z";
  const physEnd = "2026-12-17T11:30:00.000Z";

  assert.equal(
    resolveSessionStartMs({
      created_at: mathEnd,
      duration: 2700,
    }),
    Date.parse(mathStart)
  );
  assert.equal(
    resolveSessionStartMs({
      created_at: mathEnd,
      duration: 2700,
      started_at: "2026-12-17T08:10:00.000Z",
    }),
    Date.parse("2026-12-17T08:10:00.000Z")
  );

  const sampleSessions = [
    { subject: "Math", created_at: mathEnd, duration: 2700 },
    { subject: "Physics", created_at: physEnd, duration: 3600 },
    { subject: "Math", created_at: "2026-12-17T13:00:00.000Z", duration: 1800 },
  ];

  const dayRange = computeSessionTimeRange(sampleSessions);
  assert.ok(dayRange);
  assert.equal(dayRange.startIso, mathStart);
  assert.equal(dayRange.endIso, "2026-12-17T13:00:00.000Z");
  assert.equal(dayRange.count, 3);

  const bySubject = computeSubjectTimeRanges(sampleSessions);
  assert.equal(bySubject.Math.startIso, mathStart);
  assert.equal(bySubject.Math.endIso, "2026-12-17T13:00:00.000Z");
  assert.equal(bySubject.Physics.startIso, "2026-12-17T10:30:00.000Z");
  assert.equal(bySubject.Physics.endIso, physEnd);

  assert.equal(computeSessionTimeRange([]), null);
  const formatted = formatTimeRange(dayRange.startMs, dayRange.endMs);
  assert.ok(formatted && formatted.includes("→"));
  assert.equal(formatTimeRange(null, dayRange.endMs), null);
});

test("now-playing helpers parse tracks, enforce 5-minute staleness, and respect share_listening", () => {
  const nowMs = Date.parse("2026-12-17T08:00:00.000Z");
  const freshTrack = {
    title: "Lofi Study Beats",
    artist: "ChilledCow",
    source: "spotify",
    updated_at: "2026-12-17T07:57:00.000Z",
  };
  const parsed = parseNowPlaying(freshTrack);
  assert.ok(parsed);
  assert.equal(parsed.source, "spotify");
  assert.equal(formatNowPlayingDisplay(parsed), "Lofi Study Beats - ChilledCow");
  assert.equal(isNowPlayingFresh(parsed, nowMs), true);
  assert.ok(resolveVisibleNowPlaying(freshTrack, true, nowMs));
  assert.equal(resolveVisibleNowPlaying(freshTrack, false, nowMs), null);

  const staleTrack = {
    ...freshTrack,
    updated_at: new Date(nowMs - NOW_PLAYING_STALE_MS - 1000).toISOString(),
  };
  assert.equal(resolveVisibleNowPlaying(staleTrack, true, nowMs), null);
  assert.equal(
    parseNowPlaying({ title: "No Source", artist: "A", source: "apple", updated_at: freshTrack.updated_at }),
    null
  );
  assert.equal(getNowPlayingSourceMeta("youtube_music").label, "YouTube Music");
  assert.equal(getNowPlayingSourceMeta("soundcloud").label, "SoundCloud");
});

test("course-hub-math normalizes study fields, formats labels, and validates Notion/resource URLs", () => {
  assert.equal(normalizeStudyField("Medicine"), "medicine");
  assert.equal(normalizeStudyField("computer-science"), "computer_science");
  assert.equal(normalizeStudyField("unknown_field"), null);
  assert.equal(getStudyFieldMeta("medicine")?.emoji, "🩺");
  assert.equal(
    formatCourseLabel("medicine", "2nd Year"),
    "Medicine · 2nd Year"
  );

  const notionOk = validateAndNormalizeResourceUrl(
    "https://www.notion.so/study-notes-123"
  );
  assert.equal(notionOk.ok, true);
  if (notionOk.ok) {
    assert.equal(notionOk.platform, "notion");
    assert.equal(notionOk.isTrustedHost, true);
    assert.equal(getResourcePlatformMeta(notionOk.platform).label, "Notion");
  }

  const autoHttps = validateAndNormalizeResourceUrl(
    "drive.google.com/file/d/abc/view"
  );
  assert.equal(autoHttps.ok, true);
  if (autoHttps.ok) {
    assert.equal(autoHttps.platform, "google_drive");
    assert.equal(autoHttps.url.startsWith("https://"), true);
  }

  const pdfOk = validateAndNormalizeResourceUrl(
    "https://example.edu/notes/anatomie.pdf"
  );
  assert.equal(pdfOk.ok, true);
  if (pdfOk.ok) {
    assert.equal(pdfOk.platform, "pdf");
  }

  assert.equal(validateAndNormalizeResourceUrl("javascript:alert(1)").ok, false);
  assert.equal(validateAndNormalizeResourceUrl("http://notion.so/abc").ok, false);
  assert.equal(validateAndNormalizeResourceUrl("https://localhost:3000/a").ok, false);
});

test("evaluateAchievements unlocks all 10 hard achievements accurately and skips invalid sessions", () => {
  const byId = (sessions: Array<{ duration: number; created_at: string }>) =>
    new Map(evaluateAchievements(sessions).map((a) => [a.id, a]));

  // Empty & invalid data should unlock nothing
  const emptyMap = byId([
    { duration: -300, created_at: "2026-10-01T10:00:00.000Z" },
    { duration: 3600, created_at: "not-a-date" },
    { duration: Number.NaN, created_at: "2026-10-02T10:00:00.000Z" },
  ]);
  assert.equal(emptyMap.size, 18);
  assert.equal(emptyMap.get("first_session")?.unlocked, false);
  assert.equal(emptyMap.get("iron_day_6h")?.unlocked, false);
  assert.equal(emptyMap.get("total_500h")?.unlocked, false);
  assert.equal(emptyMap.get("total_500h")?.difficulty, "mythic");

  // Just below thresholds
  const below = byId([
    { duration: 6 * 3600 - 1, created_at: "2026-10-05T10:00:00.000Z" },
  ]);
  assert.equal(below.get("iron_day_6h")?.unlocked, false);
  assert.equal(below.get("marathon_3h")?.unlocked, true);

  // Single 10h day triggers both iron_day_6h and iron_day_10h
  const titanDay = byId([
    { duration: 4 * 3600, created_at: "2026-10-06T09:00:00.000Z" },
    { duration: 6 * 3600, created_at: "2026-10-06T15:00:00.000Z" },
  ]);
  assert.equal(titanDay.get("iron_day_6h")?.unlocked, true);
  assert.equal(titanDay.get("iron_day_10h")?.unlocked, true);
  assert.equal(titanDay.get("week_30h")?.unlocked, false);

  // Build 60 consecutive days x 8.5h = 510h total and 59.5h/week (within Mon-Sun),
  // plus one extra 1.5h session on day 0 to make a 10h Titan Day.
  const marathonSessions: Array<{ duration: number; created_at: string }> = [];
  const start = new Date(2026, 0, 5, 12, 0, 0); // Monday local time
  for (let i = 0; i < 60; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    marathonSessions.push({
      duration: 8.5 * 3600,
      created_at: d.toISOString(),
    });
  }
  marathonSessions.push({
    duration: 1.5 * 3600,
    created_at: new Date(2026, 0, 5, 15, 0, 0).toISOString(),
  });
  const all = byId(marathonSessions);
  for (const id of [
    "iron_day_6h",
    "marathon_3h",
    "streak_14",
    "week_30h",
    "total_200h",
    "streak_30",
    "iron_day_10h",
    "week_50h",
    "streak_60",
    "total_500h",
  ]) {
    assert.equal(all.get(id)?.unlocked, true, `Expected ${id} to be unlocked`);
  }
  // 8.5h day should NOT unlock iron_day_10h — verify explicitly
  const eightHalfOnly = byId([
    { duration: 8.5 * 3600, created_at: new Date(2026, 0, 5, 12, 0, 0).toISOString() },
  ]);
  assert.equal(eightHalfOnly.get("iron_day_10h")?.unlocked, false);
});

test("nameplate-effects defines 10 unique tiers ending in Sovereign Gold and decodes STPE1 bundles", () => {
  assert.equal(NAMEPLATE_EFFECTS.length, 10);
  const ids = new Set(NAMEPLATE_EFFECTS.map((n) => n.id));
  const achIds = new Set(NAMEPLATE_EFFECTS.map((n) => n.achievementId));
  const tiers = NAMEPLATE_EFFECTS.map((n) => n.tier).sort((a, b) => a - b);
  assert.equal(ids.size, 10);
  assert.equal(achIds.size, 10);
  assert.deepEqual(tiers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const gold = getNameplateEffectForAchievement("total_500h");
  assert.ok(gold);
  assert.equal(gold.id, "sovereign_gold");
  assert.equal(gold.tier, 10);
  assert.equal(gold.isMythic, true);

  // Resolution rules
  assert.equal(
    resolveActiveNameplateEffect("auto", ["iron_day_6h", "week_30h"])?.id,
    "storm_lightning"
  );
  assert.equal(
    resolveActiveNameplateEffect("none", ["total_500h"]),
    null
  );
  assert.equal(
    resolveActiveNameplateEffect("slate_mist", ["iron_day_6h", "total_500h"])?.id,
    "slate_mist"
  );
  // Locked explicit selection falls back to highest unlocked
  assert.equal(
    resolveActiveNameplateEffect("sovereign_gold", ["iron_day_6h", "streak_14"])?.id,
    "zephyr_gale"
  );

  // Bundle decoder rules
  assert.equal(resolveDisplayNameplateFromProfileEffect("auto"), null);
  assert.equal(
    resolveDisplayNameplateFromProfileEffect(
      'STPE1:{"e":"spark_emerald","nr":"storm_lightning"}'
    ),
    "storm_lightning"
  );
  assert.equal(
    resolveDisplayNameplateFromProfileEffect(
      'STPE1:{"e":"auto","n":"sovereign_gold","nr":"slate_mist"}'
    ),
    "sovereign_gold"
  );
  assert.equal(
    resolveDisplayNameplateFromProfileEffect(
      'STPE1:{"e":"auto","n":"none","nr":"sovereign_gold"}'
    ),
    null
  );
  assert.equal(
    resolveDisplayNameplateFromProfileEffect("STPE1:{broken"),
    null
  );
});

test("manual-subject-goals sanitizes targets, computes progress, and sorts cleanly", () => {
  const sanitized = sanitizeManualSubjectGoals({
    "  Math  ": 90.4,
    Physics: 2000, // clamped to 1440
    Zero: 0,
    Neg: -30,
    Bad: Number.NaN,
    "   ": 60,
  });
  assert.deepEqual(sanitized, {
    Math: 90,
    Physics: 1440,
  });

  const progress = computeManualSubjectGoalProgress(
    {
      AI: 120,
      Networks: 60,
      Biology: 60,
    },
    {
      AI: 60 * 60,
      Networks: 75 * 60,
      Biology: 0,
    }
  );
  assert.equal(progress.totalTargetMinutes, 240);
  assert.equal(progress.totalCount, 3);
  assert.equal(progress.doneCount, 1);
  assert.deepEqual(
    progress.items.map((i) => i.subject),
    ["AI", "Biology", "Networks"]
  );
  assert.equal(progress.items[0].progressPercent, 50);
  assert.equal(progress.items[0].isDoneToday, false);
  assert.equal(progress.items[1].progressPercent, 0);
  assert.equal(progress.items[2].progressPercent, 100);
  assert.equal(progress.items[2].isDoneToday, true);
});

test("focus-soundscapes includes all nature themes and maps ambient backgrounds accurately", () => {
  const ids = new Set(SOUNDSCAPE_OPTIONS.map((o) => o.id));
  for (const required of [
    "off",
    "rain",
    "storm",
    "wind",
    "snow",
    "brown",
    "library",
    "fireplace",
  ]) {
    assert.equal(ids.has(required as never), true, `Missing soundscape ${required}`);
  }

  assert.equal(mapAmbientBackgroundToSoundscape("rain"), "rain");
  assert.equal(mapAmbientBackgroundToSoundscape("storm"), "storm");
  assert.equal(mapAmbientBackgroundToSoundscape("wind"), "wind");
  assert.equal(mapAmbientBackgroundToSoundscape("snow"), "snow");
  assert.equal(mapAmbientBackgroundToSoundscape("fireflies"), "fireplace");
  assert.equal(mapAmbientBackgroundToSoundscape("off"), "off");
  assert.equal(mapAmbientBackgroundToSoundscape(null), "off");
  assert.equal(mapAmbientBackgroundToSoundscape("unknown"), "off");
});

test("privacy-prefs-math normalizes ghostMode and enforces visibility rules", () => {
  assert.equal(DEFAULT_PRIVACY_PREFS.ghostMode, false);

  const normalizedDefault = normalizePrivacyPrefs({});
  assert.deepEqual(normalizedDefault, DEFAULT_PRIVACY_PREFS);

  const normalizedGhost = normalizePrivacyPrefs({
    showOnGlobalLive: false,
    ghostMode: true,
  });
  assert.equal(normalizedGhost.showOnGlobalLive, false);
  assert.equal(normalizedGhost.showOnGlobalLeaderboard, true);
  assert.equal(normalizedGhost.ghostMode, true);

  assert.equal(shouldBroadcastLiveStudyStatus({ ghostMode: false }), true);
  assert.equal(shouldBroadcastLiveStudyStatus({ ghostMode: true }), false);
  assert.equal(shouldBroadcastLiveStudyStatus(null), true);

  // Self can always see own stats even in ghost mode
  assert.equal(
    canViewerSeeProfileStats({
      isSelf: true,
      isFriend: false,
      isGroupMate: false,
      viewerIsAdmin: false,
      targetGhostMode: true,
    }),
    true
  );

  // Friends and groupmates are blocked when target is in ghost mode
  assert.equal(
    canViewerSeeProfileStats({
      isSelf: false,
      isFriend: true,
      isGroupMate: true,
      viewerIsAdmin: false,
      targetGhostMode: true,
    }),
    false
  );

  // Admin keeps access even when target is in ghost mode
  assert.equal(
    canViewerSeeProfileStats({
      isSelf: false,
      isFriend: false,
      isGroupMate: false,
      viewerIsAdmin: true,
      targetGhostMode: true,
    }),
    true
  );

  // Normal non-ghost friend/groupmate visibility still works
  assert.equal(
    canViewerSeeProfileStats({
      isSelf: false,
      isFriend: true,
      isGroupMate: false,
      viewerIsAdmin: false,
      targetGhostMode: false,
    }),
    true
  );
  assert.equal(
    canViewerSeeProfileStats({
      isSelf: false,
      isFriend: false,
      isGroupMate: false,
      viewerIsAdmin: false,
      targetGhostMode: false,
    }),
    false
  );
});

test("subject-matching handles accents, casing, whitespace, orphans, and exam planning", () => {
  assert.equal(
    normalizeSubjectKey("  Électronique   de  puissance "),
    "electronique de puissance"
  );
  assert.equal(
    subjectsMatch("Électronique de puissance", "electronique de puissance"),
    true
  );
  assert.equal(
    subjectsMatch("Embedded Systems", "Embedded Systems/RTOS"),
    false
  );
  assert.equal(subjectsMatch("", "   "), false);

  assert.equal(escapePostgresIlikeExact("100%_a\\b"), "100\\%\\_a\\\\b");

  // lookupSubjectSeconds sums multiple casing/accent variants
  const totals = {
    "electronique de puissance": 3600,
    "Électronique de puissance": 7200,
    "Embedded Systems": 1800,
  };
  assert.equal(
    lookupSubjectSeconds(totals, "Électronique de puissance"),
    10800
  );
  assert.equal(lookupSubjectSeconds(totals, "Embedded Systems/RTOS"), 0);

  // findOrphanedSessionSubjects excludes active subjects (case/accent insensitive) and sorts desc
  const orphans = findOrphanedSessionSubjects(
    [
      { subject: "electronique de puissance", duration: 3600 },
      { subject: "Old Name A", duration: 1200 },
      { subject: "Old Name B", duration: 5400 },
      { subject: "Old Name A", duration: 600 },
      { subject: "Embedded Systems", duration: 900 },
    ],
    [
      { name: "Électronique de puissance" },
      { name: "Embedded Systems" },
    ]
  );
  assert.deepEqual(orphans, [
    { subject: "Old Name B", totalSeconds: 5400, sessionCount: 1 },
    { subject: "Old Name A", totalSeconds: 1800, sessionCount: 2 },
  ]);

  // renameSubjectInRecord merges matching keys cleanly
  const renamed = renameSubjectInRecord(
    {
      electronique: 60,
      "Électronique": 30,
      Math: 90,
    },
    "electronique",
    "Électronique de puissance",
    (a, b) => a + b
  );
  assert.deepEqual(renamed, {
    "Électronique de puissance": 90,
    Math: 90,
  });

  // computeExamDailyPlan matches accent/case variants automatically
  const plan = computeExamDailyPlan({
    exams: [
      {
        id: 1,
        title: "Électronique de puissance",
        subject: "Électronique de puissance",
        exam_date: "2026-12-29",
        target_hours: 30,
      },
    ],
    subjectTotals: { "electronique de puissance": 10 * 3600 },
    todaySubjectTotals: { "ELECTRONIQUE DE PUISSANCE": 1 * 3600 },
    isPro: true,
    prefs: { bufferDays: 0, studyDaysPerWeek: 7 },
    getDaysRemaining: () => 10,
  });
  assert.equal(plan.items.length, 1);
  assert.equal(plan.items[0].loggedTotalHours, 10);
  assert.equal(plan.items[0].loggedTodaySeconds, 3600);
});

test("android-beta-modal enforces storage statuses, native suppression, and sequential unlocking", () => {
  assert.equal(ANDROID_BETA_MODAL_STORAGE_KEY, "studytracker_beta_modal_status");
  assert.equal(ANDROID_BETA_STEPS.length, 3);
  assert.deepEqual(
    ANDROID_BETA_STEPS.map((s) => s.url),
    [
      "https://groups.google.com/g/studyingtracker",
      "https://play.google.com/apps/testing/com.studytracker.mohamed.app",
      "https://play.google.com/store/apps/details?id=com.studytracker.mohamed.app",
    ]
  );

  // Terminal statuses
  assert.equal(isTerminalBetaModalStatus("not_android"), true);
  assert.equal(isTerminalBetaModalStatus("dismissed"), true);
  assert.equal(isTerminalBetaModalStatus("completed"), true);
  assert.equal(isTerminalBetaModalStatus(null), false);
  assert.equal(isTerminalBetaModalStatus(""), false);
  assert.equal(isTerminalBetaModalStatus("other"), false);

  // Auto-open logic
  assert.equal(shouldAutoOpenBetaModal(null, false), true);
  assert.equal(shouldAutoOpenBetaModal(null, true), false);
  assert.equal(shouldAutoOpenBetaModal("not_android", false), false);
  assert.equal(shouldAutoOpenBetaModal("dismissed", false), false);
  assert.equal(shouldAutoOpenBetaModal("completed", false), false);

  // Sequential step unlocking
  assert.equal(isBetaStepUnlocked(1, new Set()), true);
  assert.equal(isBetaStepUnlocked(2, new Set()), false);
  assert.equal(isBetaStepUnlocked(3, new Set()), false);
  assert.equal(isBetaStepUnlocked(2, new Set([1])), true);
  assert.equal(isBetaStepUnlocked(3, new Set([1])), false);
  assert.equal(isBetaStepUnlocked(3, new Set([2])), false);
  assert.equal(isBetaStepUnlocked(3, new Set([1, 2])), true);
});

test("timer-sync-math parses, rejects echoes/stale/expired states, and builds local payloads", () => {
  const nowMs = 1_766_200_000_000;

  const parsed = parseSyncedTimerState({
    v: 1,
    deviceId: "dev_phone",
    updatedAtMs: nowMs - 1000,
    status: "running",
    timerMode: "pomodoro",
    pomodoroPhase: "focus",
    focusMinutes: 50,
    breakMinutes: 10,
    targetMinutes: 90,
    preset: "50-10",
    completedPomodoros: 2,
    selectedSubject: "  Math  ",
    sessionIntention: "Finish Ch. 3",
    accumulatedMs: 60_000,
    startedAt: nowMs - 30_000,
    sessionStartedAt: nowMs - 90_000,
    studySegments: [
      { startMs: nowMs - 90_000, endMs: nowMs - 30_000 },
      { startMs: nowMs, endMs: nowMs - 1000 }, // invalid: end < start
    ],
    pauseCount: 1,
    activeBreakStartedAtMs: null,
    activeBreakAutoResume: false,
    idleReason: null,
    lastFinishedAtMs: null,
  });

  assert.ok(parsed);
  assert.equal(parsed.selectedSubject, "Math");
  assert.equal(parsed.studySegments.length, 1);
  assert.equal(parsed.focusMinutes, 50);

  // Echo rejection (same device)
  assert.equal(
    shouldApplyRemoteTimerState({
      remote: parsed,
      localDeviceId: "dev_phone",
      lastAppliedUpdatedAtMs: 0,
      nowMs,
    }),
    false
  );

  // Stale timestamp rejection
  assert.equal(
    shouldApplyRemoteTimerState({
      remote: parsed,
      localDeviceId: "dev_pc",
      lastAppliedUpdatedAtMs: nowMs,
      nowMs,
    }),
    false
  );

  // Valid remote running state acceptance
  assert.equal(
    shouldApplyRemoteTimerState({
      remote: parsed,
      localDeviceId: "dev_pc",
      lastAppliedUpdatedAtMs: nowMs - 5000,
      nowMs,
    }),
    true
  );

  // Expired running state (>12h) rejected
  const expired = parseSyncedTimerState({
    ...parsed,
    updatedAtMs: nowMs,
    startedAt: nowMs - MAX_SYNCED_RUNNING_AGE_MS - 1000,
  });
  assert.equal(
    shouldApplyRemoteTimerState({
      remote: expired,
      localDeviceId: "dev_pc",
      lastAppliedUpdatedAtMs: 0,
      nowMs,
    }),
    false
  );

  // Local payload builder computes exact elapsed seconds with zero drift
  const localPayload = buildLocalStudyTimerPayloadFromSynced(parsed, nowMs);
  assert.ok(localPayload);
  assert.equal(localPayload.isRunning, true);
  assert.equal(localPayload.seconds, 90);
  assert.equal(localPayload.selectedSubject, "Math");

  // Idle state returns null local payload
  const idleState = parseSyncedTimerState({
    ...parsed,
    status: "idle",
    idleReason: "finished",
    startedAt: null,
    accumulatedMs: 0,
  });
  assert.ok(idleState);
  assert.equal(buildLocalStudyTimerPayloadFromSynced(idleState, nowMs), null);

  // Legacy live status synthesis ignores break tokens & stale timestamps
  assert.equal(
    synthesizeSyncedTimerFromLegacyLiveStatus({
      studyingSubject: "__BREAK__:coffee",
      studyingStartedAtIso: new Date(nowMs - 60_000).toISOString(),
      nowMs,
    }),
    null
  );
  const legacy = synthesizeSyncedTimerFromLegacyLiveStatus({
    studyingSubject: "Physics",
    studyingStartedAtIso: new Date(nowMs - 120_000).toISOString(),
    nowMs,
  });
  assert.ok(legacy);
  assert.equal(legacy.selectedSubject, "Physics");
  assert.equal(legacy.status, "running");
  assert.equal(legacy.deviceId, "legacy_live");
});

test("color-mode-math normalizes preferences, follows system theme, and resolves meta colors", () => {
  assert.equal(COLOR_MODE_STORAGE_KEY, "studytracker_color_mode_v1");

  assert.equal(normalizeColorModePreference("light"), "light");
  assert.equal(normalizeColorModePreference("dark"), "dark");
  assert.equal(normalizeColorModePreference("system"), "system");
  assert.equal(normalizeColorModePreference(null), "system");
  assert.equal(normalizeColorModePreference("sepia"), "system");

  assert.equal(resolveColorMode("system", true), "dark");
  assert.equal(resolveColorMode("system", false), "light");
  assert.equal(resolveColorMode("light", true), "light");
  assert.equal(resolveColorMode("dark", false), "dark");

  assert.equal(getThemeMetaColor("light", false), LIGHT_THEME_BG);
  assert.equal(getThemeMetaColor("light", true), LIGHT_THEME_BG);
  assert.equal(getThemeMetaColor("dark", false), DARK_THEME_BG);
  assert.equal(getThemeMetaColor("dark", true), OLED_THEME_BG);
});

test("lightning soundscape flash event and thunder delay mapping behave consistently", () => {
  assert.equal(
    AMBIENT_LIGHTNING_FLASH_EVENT,
    "studytracker:ambient-lightning-flash"
  );

  const closeDelay = computeLightningThunderDelayMs(1.0);
  const distantDelay = computeLightningThunderDelayMs(0.4);
  const overMaxDelay = computeLightningThunderDelayMs(2.5);
  const underMinDelay = computeLightningThunderDelayMs(0.05);
  const nanDelay = computeLightningThunderDelayMs(Number.NaN);

  assert.equal(closeDelay, 180);
  assert.equal(distantDelay, 440);
  assert.ok(closeDelay < distantDelay);
  assert.equal(overMaxDelay, 180);
  assert.equal(underMinDelay, 440);
  assert.ok(nanDelay >= 160 && nanDelay <= 480);
  assert.equal(nanDelay, 245);
});

test("session-tags round-trips study locations alongside pauses, tags, and notes", () => {
  assert.deepEqual(
    STUDY_LOCATIONS.map((l) => l.id),
    ["home", "coffee", "library"]
  );

  for (const loc of ["home", "coffee", "library"] as const) {
    const encoded = encodeSessionNoteWithTags(
      "Finished chapter 3",
      ["deep_flow", "exam_drill"],
      2,
      loc
    );
    assert.ok(encoded?.includes(`[loc:${loc}]`));
    const parsed = parseSessionNoteAndTags(encoded);
    assert.equal(parsed.location, loc);
    assert.equal(parsed.pauseCount, 2);
    assert.deepEqual(parsed.tags, ["deep_flow", "exam_drill"]);
    assert.equal(parsed.cleanNote, "Finished chapter 3");
  }

  // Legacy note without location keeps location null
  const legacy = parseSessionNoteAndTags("[pauses:1] [tag:light_review] Quick recap");
  assert.equal(legacy.location, null);
  assert.equal(legacy.pauseCount, 1);
  assert.equal(legacy.cleanNote, "Quick recap");
});

test("buildExamStudyDayGlowMap aggregates by local day, computes dominant location, and handles untagged sessions", () => {
  const day1Morning = new Date(2026, 11, 10, 9, 0, 0).toISOString();
  const day1Evening = new Date(2026, 11, 10, 18, 0, 0).toISOString();
  const day2 = new Date(2026, 11, 12, 14, 0, 0).toISOString();
  const day3 = new Date(2026, 11, 15, 11, 0, 0).toISOString();

  const glowMap = buildExamStudyDayGlowMap(
    [
      {
        subject: "Électronique de puissance",
        duration: 1800,
        created_at: day1Morning,
        note: "[loc:home] warmup",
      },
      {
        subject: "electronique de puissance",
        duration: 3600,
        created_at: day1Evening,
        note: "[loc:library] deep session",
      },
      {
        subject: "Électronique de puissance",
        duration: 2400,
        created_at: day2,
        note: "[loc:coffee] notes",
      },
      {
        subject: "Électronique de puissance",
        duration: 1200,
        created_at: day3,
        note: "legacy untagged session",
      },
      {
        subject: "Other Subject",
        duration: 9999,
        created_at: day2,
        note: "[loc:home]",
      },
    ],
    "Electronique de puissance"
  );

  assert.equal(Object.keys(glowMap).length, 3);
  assert.equal(glowMap["2026-12-10"].totalSeconds, 5400);
  assert.equal(glowMap["2026-12-10"].dominantLocation, "library");
  assert.deepEqual(glowMap["2026-12-10"].locations, ["library", "home"]);
  assert.equal(glowMap["2026-12-12"].dominantLocation, "coffee");
  assert.equal(glowMap["2026-12-15"].dominantLocation, null);
});

test("suggestRenamedSubjectMatch prioritizes exam title, substring, and token overlap", () => {
  const active = [
    { name: "Mathématiques" },
    { name: "Embedded Systems" },
    { name: "Réseaux Informatiques" },
  ];
  const exams = [
    { title: "Embedded Systems/RTOS", subject: "Embedded Systems" },
    { title: "Midterm", subject: "Mathématiques" },
  ];

  // Exact exam-title match
  assert.equal(
    suggestRenamedSubjectMatch("Embedded Systems/RTOS", active, exams),
    "Embedded Systems"
  );

  // Substring match without exams
  assert.equal(
    suggestRenamedSubjectMatch("Embedded Systems/RTOS", active),
    "Embedded Systems"
  );

  // Word overlap match
  assert.equal(
    suggestRenamedSubjectMatch("Cours Reseaux Avances", active),
    "Réseaux Informatiques"
  );
});

test("app nav glow and persisted beta step helpers handle web/native and invalid JSON", () => {
  assert.equal(APP_NAV_GLOW_CLICKED_KEY, "studytracker_app_nav_clicked_v1");
  assert.equal(
    ANDROID_BETA_CLICKED_STEPS_KEY,
    "studytracker_beta_clicked_steps_v1"
  );

  assert.equal(shouldGlowAppNav(null, false), true);
  assert.equal(shouldGlowAppNav("0", false), true);
  assert.equal(shouldGlowAppNav("1", false), false);
  assert.equal(shouldGlowAppNav(null, true), false);

  assert.deepEqual(parseClickedBetaSteps(null), []);
  assert.deepEqual(parseClickedBetaSteps("not-json"), []);
  assert.deepEqual(parseClickedBetaSteps("[3,1,1,99,2]"), [1, 2, 3]);
  assert.deepEqual(parseClickedBetaSteps("[1]"), [1]);
});

test("friend request notification helpers dedupe, sort, strip legacy freq_ items, and count unread", () => {
  const r1 = {
    id: 1,
    requesterId: "u1",
    username: "alice",
    avatarUrl: null,
    createdAt: "2026-12-22T08:00:00.000Z",
  };
  const r2 = {
    id: 2,
    requesterId: "u2",
    username: "bob",
    avatarUrl: "https://example.com/bob.png",
    createdAt: "2026-12-22T09:00:00.000Z",
  };
  const r3 = {
    id: 3,
    requesterId: "u3",
    username: "carol",
    avatarUrl: null,
    createdAt: "2026-12-22T09:00:00.000Z",
  };

  let list = upsertPendingFriendRequest([], r1);
  list = upsertPendingFriendRequest(list, r2);
  list = upsertPendingFriendRequest(list, r3);
  assert.deepEqual(
    list.map((r) => r.id),
    [3, 2, 1]
  );

  // Dedupe & update existing id
  list = upsertPendingFriendRequest(list, { ...r1, username: "alice_new" });
  assert.equal(list.length, 3);
  assert.equal(list.find((r) => r.id === 1)?.username, "alice_new");

  // Remove by id
  list = removePendingFriendRequest(list, 2);
  assert.deepEqual(
    list.map((r) => r.id),
    [3, 1]
  );

  // Strip legacy freq_ notifications
  const notifs = [
    { id: "freq_1", read: false },
    { id: "cheer_9", read: false },
    { id: "facc_2", read: true },
    { id: "freq_99", read: true },
  ];
  const stripped = stripLegacyFriendRequestNotifications(notifs);
  assert.deepEqual(
    stripped.map((n) => n.id),
    ["cheer_9", "facc_2"]
  );

  // Unread count combines unread notifications + pending friend requests
  assert.equal(computeNotificationUnreadCount(stripped, list.length), 3);
  assert.equal(computeNotificationUnreadCount(stripped, -5), 1);
});

test("evaluateChampionQuoteEligibility detects #1 without quote and handles expired/existing quotes", () => {
  const now = new Date("2026-12-22T12:00:00");
  const yesterday = new Date("2026-12-21T12:00:00");

  // Eligible: #1 with no quote yet
  const r1 = evaluateChampionQuoteEligibility({
    userId: "me",
    rawChampionQuote: null,
    totalsByUserId: { me: 7200, f1: 3600, f2: 1800 },
    now,
  });
  assert.equal(r1.eligible, true);
  assert.equal(r1.reason, "champion_without_quote");
  assert.equal(r1.myTodaySeconds, 7200);
  assert.equal(r1.leadSeconds, 3600);

  // Eligible: yesterday's quote expired
  const expiredQuote = encodeDailyChampionQuote("Old win", null, yesterday);
  const r2 = evaluateChampionQuoteEligibility({
    userId: "me",
    rawChampionQuote: expiredQuote,
    totalsByUserId: { me: 1200, f1: 1200 },
    now,
  });
  assert.equal(r2.eligible, true);
  assert.equal(r2.reason, "champion_without_quote");
  assert.equal(r2.leadSeconds, 0);

  // Not eligible: already posted today's quote
  const todayQuote = encodeDailyChampionQuote("Grind mode", null, now);
  const r3 = evaluateChampionQuoteEligibility({
    userId: "me",
    rawChampionQuote: todayQuote,
    totalsByUserId: { me: 7200, f1: 3600 },
    now,
  });
  assert.equal(r3.eligible, false);
  assert.equal(r3.reason, "already_quoted");

  // Not eligible: behind a friend
  const r4 = evaluateChampionQuoteEligibility({
    userId: "me",
    rawChampionQuote: null,
    totalsByUserId: { me: 3000, f1: 4200 },
    now,
  });
  assert.equal(r4.eligible, false);
  assert.equal(r4.reason, "not_first");
  assert.equal(r4.leadSeconds, -1200);

  // Not eligible: zero study time today
  const r5 = evaluateChampionQuoteEligibility({
    userId: "me",
    rawChampionQuote: null,
    totalsByUserId: { me: 0, f1: 0 },
    now,
  });
  assert.equal(r5.eligible, false);
  assert.equal(r5.reason, "no_study_time");
});

test("effect-unlock-queue gates running timers, allows breaks, dedupes unlocks, and builds Effects tab URLs", () => {
  // Idle, paused, invalid, and Pomodoro break allow modal
  assert.equal(isFocusTimerRunningFromRaw(null), false);
  assert.equal(isFocusTimerRunningFromRaw("invalid-json"), false);
  assert.equal(
    isFocusTimerRunningFromRaw(
      JSON.stringify({ timerMode: "stopwatch", startedAt: null, isRunning: false })
    ),
    false
  );
  assert.equal(
    isFocusTimerRunningFromRaw(
      JSON.stringify({
        timerMode: "pomodoro",
        pomodoroPhase: "break",
        startedAt: Date.now(),
        isRunning: true,
      })
    ),
    false
  );

  // Active focus sessions suppress modal
  assert.equal(
    isFocusTimerRunningFromRaw(
      JSON.stringify({
        timerMode: "stopwatch",
        startedAt: Date.now(),
        isRunning: true,
      })
    ),
    true
  );
  assert.equal(
    isFocusTimerRunningFromRaw(
      JSON.stringify({
        timerMode: "pomodoro",
        pomodoroPhase: "focus",
        startedAt: Date.now(),
        isRunning: true,
      })
    ),
    true
  );

  // Parse & merge deduplicates by kind:effectId with newest first
  assert.deepEqual(parsePendingEffectUnlocks("bad-json"), []);
  const a = {
    kind: "profile" as const,
    effectId: "spark_emerald",
    achievementId: "first_session",
    unlockedByLabel: "First Session",
    unlockedAtIso: "2026-12-23T10:00:00.000Z",
  };
  const b = {
    kind: "nameplate" as const,
    effectId: "slate_mist",
    achievementId: "iron_day_6h",
    unlockedByLabel: "6-Hour Iron Day",
    unlockedAtIso: "2026-12-23T11:00:00.000Z",
  };
  const merged = mergePendingEffectUnlocks([a], [b, { ...a, unlockedByLabel: "Updated" }]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].effectId, "slate_mist");
  assert.equal(merged[1].unlockedByLabel, "Updated");
  assert.equal(parsePendingEffectUnlocks(JSON.stringify(merged)).length, 2);

  // Visibility gating
  assert.equal(
    canShowEffectUnlockModal({
      pendingCount: 1,
      isFocusTimerRunning: false,
      isDeferredByOtherModal: false,
      isBreakAlarmRinging: false,
    }),
    true
  );
  assert.equal(
    canShowEffectUnlockModal({
      pendingCount: 0,
      isFocusTimerRunning: false,
      isDeferredByOtherModal: false,
      isBreakAlarmRinging: false,
    }),
    false
  );
  assert.equal(
    canShowEffectUnlockModal({
      pendingCount: 1,
      isFocusTimerRunning: true,
      isDeferredByOtherModal: false,
      isBreakAlarmRinging: false,
    }),
    false
  );
  assert.equal(
    canShowEffectUnlockModal({
      pendingCount: 1,
      isFocusTimerRunning: false,
      isDeferredByOtherModal: true,
      isBreakAlarmRinging: false,
    }),
    false
  );
  assert.equal(
    canShowEffectUnlockModal({
      pendingCount: 1,
      isFocusTimerRunning: false,
      isDeferredByOtherModal: false,
      isBreakAlarmRinging: true,
    }),
    false
  );

  // Deep-link hrefs
  assert.equal(getEffectsTabHref("profile"), "/profile?effects=profile");
  assert.equal(getEffectsTabHref("nameplate"), "/profile?effects=nameplates");
});

test("Focus Score caps early switch penalty at MAX_EARLY_SWITCH_PENALTY_POINTS (35)", () => {
  const res = computeSessionFocusScore({
    durationSeconds: 90 * 60,
    blockDurationsSeconds: [90 * 60],
    earlySwitches: 15,
  });
  assert.equal(MAX_EARLY_SWITCH_PENALTY_POINTS, 35);
  assert.equal(res.penaltyPoints, 35);
  assert.equal(res.score, 65);
});

test("evaluateWeeklyDuel computes hours and focus score head-to-head leaders", () => {
  const ref = new Date(2026, 11, 23, 14, 0, 0); // Wednesday Dec 23, 2026
  const { weekStartKey } = getCurrentWeekBounds(ref);
  const inWeekIso = new Date(2026, 11, 22, 10, 0, 0).toISOString();
  const lastWeekIso = new Date(2026, 11, 10, 10, 0, 0).toISOString();

  const hoursDuel = evaluateWeeklyDuel(
    {
      id: "d1",
      opponentId: "u2",
      metric: "hours",
      weekStartKey,
      createdAt: inWeekIso,
    },
    [
      { duration: 7200, created_at: inWeekIso },
      { duration: 36000, created_at: lastWeekIso }, // ignored (last week)
    ],
    [{ duration: 3600, created_at: inWeekIso }],
    ref
  );
  assert.equal(hoursDuel.leader, "self");
  assert.equal(hoursDuel.mySeconds, 7200);
  assert.equal(hoursDuel.opponentSeconds, 3600);
  assert.equal(hoursDuel.marginLabel, "Leading by 1h");

  const focusDuel = evaluateWeeklyDuel(
    {
      id: "d2",
      opponentId: "u2",
      metric: "focus_score",
      weekStartKey,
      createdAt: inWeekIso,
    },
    [{ duration: 15 * 60, created_at: inWeekIso }],
    [{ duration: 90 * 60, created_at: inWeekIso }],
    ref
  );
  assert.equal(focusDuel.leader, "opponent");
  assert.ok(focusDuel.opponentAvgFocusScore > focusDuel.myAvgFocusScore);
});

test("soundscapes include synthesized lofi pad mode and midnight-desk preset", () => {
  const lofiOpt = SOUNDSCAPE_OPTIONS.find((opt) => opt.id === "lofi");
  assert.ok(lofiOpt);
  assert.equal(lofiOpt.label, "Lo-Fi Pad");

  const midnightPreset = SOUNDSCAPE_PRESETS.find((p) => p.id === "midnight-desk");
  assert.ok(midnightPreset);
  assert.ok(midnightPreset.mix.lofi >= 0.5);
});

test("findNextNameplateUnlock returns the lowest-tier locked nameplate", () => {
  const first = findNextNameplateUnlock([
    { id: "iron_day_6h", title: "Iron Day", unlocked: false, progressText: "2/6h" },
    { id: "marathon_3h", title: "Marathon", unlocked: false, progressText: "1/3h" },
  ]);
  assert.ok(first);
  assert.equal(first.id, "slate_mist");
  assert.equal(first.tier, 1);

  const second = findNextNameplateUnlock([
    { id: "iron_day_6h", title: "Iron Day", unlocked: true, progressText: "6/6h" },
    { id: "marathon_3h", title: "Marathon", unlocked: false, progressText: "1/3h" },
  ]);
  assert.ok(second);
  assert.equal(second.id, "abyssal_tide");
  assert.equal(second.tier, 2);

  const none = findNextNameplateUnlock([
    { id: "iron_day_6h", title: "Iron Day", unlocked: true, progressText: "6/6h" },
  ]);
  assert.equal(none, null);
});

test("archiveExpiredDuelsPure settles last week duel into rivalry record and rolls weekStartKey forward", () => {
  const now = new Date(2026, 11, 23, 12, 0, 0); // Wed Dec 23 -> weekStart 2026-12-21
  const currentWeek = getCurrentWeekBounds(now).weekStartKey;
  const lastWeekRef = new Date(2026, 11, 16, 12, 0, 0);
  const lastWeekKey = getCurrentWeekBounds(lastWeekRef).weekStartKey;
  const lastWeekSessionIso = lastWeekRef.toISOString();

  const res = archiveExpiredDuelsPure(
    [
      {
        id: "d-old",
        opponentId: "u2",
        metric: "hours",
        weekStartKey: lastWeekKey,
        createdAt: lastWeekSessionIso,
      },
    ],
    {},
    {
      me: [{ duration: 7200, created_at: lastWeekSessionIso }],
      u2: [{ duration: 3600, created_at: lastWeekSessionIso }],
    },
    "me",
    now
  );

  assert.equal(res.archivedCount, 1);
  assert.equal(res.duels[0].weekStartKey, currentWeek);
  assert.deepEqual(res.records.u2, {
    wins: 1,
    losses: 0,
    ties: 0,
    lastWeekKey,
  });
});

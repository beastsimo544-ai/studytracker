export const FREE_MAX_PLANNED_EXAMS = 1;

export type DailyGoalMode = "manual" | "exam_plan";

export type ExamPlannerPrefs = {
  bufferDays: number;
  studyDaysPerWeek: 5 | 6 | 7;
};

export const DEFAULT_EXAM_PLANNER_PREFS: ExamPlannerPrefs = {
  bufferDays: 0,
  studyDaysPerWeek: 7,
};

export type ExamPlanInput = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

export type ExamDailyPlanItem = {
  exam: ExamPlanInput;
  daysLeft: number;
  effectiveStudyDays: number;
  targetHours: number;
  loggedTotalHours: number;
  loggedTodaySeconds: number;
  hoursRemainingNow: number;
  todayTargetMinutes: number;
  todayProgressPercent: number;
  isDoneToday: boolean;
  isGoalMet: boolean;
  includedInPlan: boolean;
  lockedByFreePlan: boolean;
};

export function loadDailyGoalMode(userId: string): DailyGoalMode {
  if (typeof window === "undefined" || !userId) return "manual";
  try {
    const raw = localStorage.getItem(`studyDailyGoalMode_${userId}`);
    return raw === "exam_plan" ? "exam_plan" : "manual";
  } catch {
    return "manual";
  }
}

export function saveDailyGoalMode(userId: string, mode: DailyGoalMode): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(`studyDailyGoalMode_${userId}`, mode);
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExamPlannerPrefs(userId: string): ExamPlannerPrefs {
  if (typeof window === "undefined" || !userId) {
    return { ...DEFAULT_EXAM_PLANNER_PREFS };
  }
  try {
    const raw = localStorage.getItem(`studyExamPlannerPrefs_${userId}`);
    if (!raw) return { ...DEFAULT_EXAM_PLANNER_PREFS };
    const parsed = JSON.parse(raw) as Partial<ExamPlannerPrefs>;
    const bufferDays =
      typeof parsed.bufferDays === "number" && Number.isFinite(parsed.bufferDays)
        ? Math.max(0, Math.min(3, Math.round(parsed.bufferDays)))
        : 0;
    const studyDaysPerWeek =
      parsed.studyDaysPerWeek === 5 ||
      parsed.studyDaysPerWeek === 6 ||
      parsed.studyDaysPerWeek === 7
        ? parsed.studyDaysPerWeek
        : 7;
    return { bufferDays, studyDaysPerWeek };
  } catch {
    return { ...DEFAULT_EXAM_PLANNER_PREFS };
  }
}

export function saveExamPlannerPrefs(
  userId: string,
  prefs: ExamPlannerPrefs
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(
      `studyExamPlannerPrefs_${userId}`,
      JSON.stringify(prefs)
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function computeExamDailyPlan({
  exams,
  subjectTotals,
  todaySubjectTotals,
  isPro,
  prefs,
  getDaysRemaining,
}: {
  exams: ExamPlanInput[];
  subjectTotals: Record<string, number>;
  todaySubjectTotals: Record<string, number>;
  isPro: boolean;
  prefs: ExamPlannerPrefs;
  getDaysRemaining: (examDate: string) => number;
}): {
  items: ExamDailyPlanItem[];
  includedItems: ExamDailyPlanItem[];
  lockedItems: ExamDailyPlanItem[];
  byExamId: Record<number, ExamDailyPlanItem>;
  totalTodayTargetMinutes: number;
  totalTodayLoggedForPlanSeconds: number;
  activePlannedCount: number;
} {
  const effectiveBufferDays = isPro
    ? Math.max(0, Math.min(3, prefs.bufferDays))
    : 0;
  const effectiveStudyDaysPerWeek = isPro ? prefs.studyDaysPerWeek : 7;

  const upcomingWithTargets = exams
    .map((exam) => ({
      exam,
      daysLeft: getDaysRemaining(exam.exam_date),
      targetHours:
        typeof exam.target_hours === "number" && exam.target_hours > 0
          ? exam.target_hours
          : 0,
    }))
    .filter((entry) => entry.daysLeft >= 0 && entry.targetHours > 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const items: ExamDailyPlanItem[] = upcomingWithTargets.map((entry, index) => {
    const { exam, daysLeft, targetHours } = entry;
    const rawDays = daysLeft === 0 ? 1 : daysLeft;
    const daysAfterBuffer = Math.max(1, rawDays - effectiveBufferDays);
    const effectiveStudyDays = Math.max(
      1,
      Math.round(daysAfterBuffer * (effectiveStudyDaysPerWeek / 7))
    );

    const loggedTotalSeconds = exam.subject
      ? subjectTotals[exam.subject] || 0
      : 0;
    const loggedTodaySeconds = exam.subject
      ? todaySubjectTotals[exam.subject] || 0
      : 0;

    const loggedTotalHours = loggedTotalSeconds / 3600;
    const loggedBeforeTodayHours = Math.max(
      0,
      (loggedTotalSeconds - loggedTodaySeconds) / 3600
    );
    const remainingAtStartOfTodayHours = Math.max(
      0,
      targetHours - loggedBeforeTodayHours
    );

    const rawTodayMins =
      remainingAtStartOfTodayHours <= 0.01
        ? 0
        : (remainingAtStartOfTodayHours / effectiveStudyDays) * 60;

    const todayTargetMinutes =
      rawTodayMins <= 0
        ? 0
        : Math.min(
            Math.ceil(remainingAtStartOfTodayHours * 60),
            Math.max(10, Math.round(rawTodayMins / 5) * 5)
          );

    const hoursRemainingNow = Math.max(0, targetHours - loggedTotalHours);
    const isGoalMet = hoursRemainingNow <= 0.05;
    const isDoneToday =
      isGoalMet ||
      todayTargetMinutes === 0 ||
      loggedTodaySeconds >= todayTargetMinutes * 60;
    const todayProgressPercent =
      todayTargetMinutes > 0
        ? Math.min(
            100,
            Math.round((loggedTodaySeconds / (todayTargetMinutes * 60)) * 100)
          )
        : 100;

    const includedInPlan = isPro || index < FREE_MAX_PLANNED_EXAMS;

    return {
      exam,
      daysLeft,
      effectiveStudyDays,
      targetHours,
      loggedTotalHours,
      loggedTodaySeconds,
      hoursRemainingNow,
      todayTargetMinutes,
      todayProgressPercent,
      isDoneToday,
      isGoalMet,
      includedInPlan,
      lockedByFreePlan: !includedInPlan,
    };
  });

  const includedItems = items.filter((item) => item.includedInPlan);
  const lockedItems = items.filter((item) => item.lockedByFreePlan);
  const byExamId: Record<number, ExamDailyPlanItem> = {};
  for (const item of items) {
    byExamId[item.exam.id] = item;
  }

  const totalTodayTargetMinutes = Math.min(
    1440,
    includedItems.reduce((sum, item) => sum + item.todayTargetMinutes, 0)
  );
  const totalTodayLoggedForPlanSeconds = includedItems.reduce(
    (sum, item) => sum + item.loggedTodaySeconds,
    0
  );

  return {
    items,
    includedItems,
    lockedItems,
    byExamId,
    totalTodayTargetMinutes,
    totalTodayLoggedForPlanSeconds,
    activePlannedCount: upcomingWithTargets.length,
  };
}
